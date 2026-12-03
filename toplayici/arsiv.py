"""NewsESF kalıcı arşivi.

topla.py'den sonra çalışır: site/veri/ altındaki dosyalarda olup arşivde henüz
bulunmayan haberleri, başlık değişikliklerini, çalışma sağlık kayıtlarını ve
doğrulama yazılarını arşiv klasörüne ("arsiv" dalının kopyası) ekler. Yalnızca ekleme yapar; tekrar çalıştırmak
aynı kaydı iki kez yazmaz, kaçan bir çalışmanın verisi de sonrakinde tamamlanır.

GitHub Actions'ta topla.py bu betiği --gonder ile kendisi çağırır: arsiv klasörü yoksa
"arsiv" dalı oraya açılır, eklenenler commit edilip push edilir.

  python toplayici/arsiv.py arsiv                                  # güncel veriyi ekle
  python toplayici/arsiv.py arsiv --gonder                         # ekle, commit ve push et
  python toplayici/arsiv.py arsiv --aktar arsiv/baslangic/*.json   # haberler.json yedeklerini içe aktar

Arşivdeki dosyalar (satır başına bir JSON kaydı, tarihler UTC):
  haberler/YYYY-MM-DD.jsonl    haberin ilk görüldüğü gün; ilk görülen başlıkla, grup kimliği olmadan
  degisiklik/YYYY-MM-DD.jsonl  başlık değişiklikleri
  saglik/YYYY-MM.jsonl         her çalışmanın kaynak durumları (saglik.json'daki "calismalar" öğeleri)
  teyit/YYYY-MM.jsonl          doğrulama yazıları (teyit.json'daki "yazilar" öğeleri), yayın ayına göre; hükmü
                               sonradan okunan ya da değişen yazı yeniden eklenir, aynı id'nin sonuncusu geçerlidir
  resmigazete/YYYY-MM.jsonl    Resmî Gazete sayıları (resmigazete.json'daki "sayilar" öğeleri), sayı ayına göre;
                               madde metinleri tamamlanınca (en geç iki gün sonra) yazılır, aynı id bir kez
"""

import argparse
import glob
import json
import os
import subprocess
import sys
import time
from collections import defaultdict
from datetime import timedelta

from topla import (CIKTI_DOSYASI, DEGISIKLIK_DOSYASI, KAYNAK_DOSYASI, KOK, RESMIGAZETE_DOSYASI, SAGLIK_DOSYASI,
                   TEYIT_DOSYASI, eski_tarih_kaynagi, iso_oku, log)

# Özeti ve tarihi henüz haber sayfasından tamamlanmamış ("eksik") haber, tamamlanması için bekletilir.
BEKLEME = timedelta(hours=24)  # İlk görülmesinden bu kadar sonra olduğu haliyle yazılır
ESKIME = timedelta(days=5)     # Yayın tarihi bundan eskiyse canlı veriden düşmeden yazılır
GONDERME_DENEMESI = 5
GIT_KIMLIGI = ("-c", "user.name=github-actions[bot]",
               "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com")


def json_oku(yol):
    with open(yol, encoding="utf-8") as dosya:
        return json.load(dosya)


def kayitlari_oku(klasor, alt):
    """Arşivin bir alt klasöründeki bütün kayıtlar (eskiden yeniye dosya sırasıyla)."""
    for yol in sorted(glob.glob(os.path.join(glob.escape(klasor), alt, "*.jsonl"))):
        with open(yol, encoding="utf-8") as dosya:
            for no, satir in enumerate(dosya, 1):
                try:
                    yield json.loads(satir)
                except ValueError:
                    log(f"✗ {yol} satır {no} okunamadı, atlanıyor.")


def kayitlari_ekle(klasor, alt, gruplar):
    """{dosya adı: [kayıt]} sözlüğündeki kayıtları ilgili dosyaların sonuna ekler; eklenen sayıyı döndürür."""
    for ad, kayitlar in gruplar.items():
        os.makedirs(os.path.join(klasor, alt), exist_ok=True)
        with open(os.path.join(klasor, alt, f"{ad}.jsonl"), "a", encoding="utf-8", newline="\n") as dosya:
            for kayit in kayitlar:
                dosya.write(json.dumps(kayit, ensure_ascii=False, separators=(",", ":")) + "\n")
    return sum(map(len, gruplar.values()))


def arsiv_kaydi(haber):
    """Canlı verideki haberin arşive yazılan hali: ilk görülen başlık; grup kimliği ve geçici alanlar yok."""
    kayit = {a: d for a, d in haber.items() if a not in ("grup", "eksik", "onceki_basliklar")}
    if haber.get("onceki_basliklar"):
        kayit["baslik"] = haber["onceki_basliklar"][0]  # Sonraki başlıklar degisiklik/ altında
    return kayit


def hazir_mi(haber, simdi):
    return (not haber.get("eksik")
            or iso_oku(haber["ilk"]) <= simdi - BEKLEME
            or iso_oku(haber["tarih"]) <= simdi - ESKIME)


def haberleri_ekle(klasor, haberler):
    """Arşivde kimliği bulunmayan haberleri ilk görüldükleri günün dosyasına ekler."""
    var_olan = {k["id"] for k in kayitlari_oku(klasor, "haberler")}
    gunler = defaultdict(list)
    for haber in sorted(haberler, key=lambda h: (h["ilk"], h["tarih"])):
        if haber["id"] not in var_olan:
            var_olan.add(haber["id"])
            gunler[haber["ilk"][:10]].append(arsiv_kaydi(haber))
    return kayitlari_ekle(klasor, "haberler", gunler)


def degisiklikleri_ekle(klasor, degisiklikler):
    yazilmis, son = set(), {}
    for d in sorted(kayitlari_oku(klasor, "degisiklik"), key=lambda d: d["zaman"]):
        yazilmis.add((d["id"], d["zaman"]))
        son[d["id"]] = (d["eski"], d["yeni"])
    gunler = defaultdict(list)
    for d in sorted(degisiklikler, key=lambda d: d["zaman"]):
        # Yayın adımı başarısız olursa aynı değişiklik sonraki çalışmada yeni bir zamanla yeniden bulunur.
        if (d["id"], d["zaman"]) in yazilmis or son.get(d["id"]) == (d["eski"], d["yeni"]):
            continue
        yazilmis.add((d["id"], d["zaman"]))
        son[d["id"]] = (d["eski"], d["yeni"])
        gunler[d["zaman"][:10]].append(d)
    return kayitlari_ekle(klasor, "degisiklik", gunler)


def sagligi_ekle(klasor, calismalar):
    yazilmis = {c["zaman"] for c in kayitlari_oku(klasor, "saglik")}
    aylar = defaultdict(list)
    for c in calismalar:
        if c["zaman"] not in yazilmis:
            aylar[c["zaman"][:7]].append(c)
    return kayitlari_ekle(klasor, "saglik", aylar)


def teyitleri_ekle(klasor, yazilar):
    """Arşivde olmayan doğrulama yazılarını, ayrıca hükmü yeni öğrenilen ya da değişen yazıları ekler."""
    hukumler = {}
    for kayit in kayitlari_oku(klasor, "teyit"):
        hukumler[kayit["id"]] = kayit["hukum"]
    aylar = defaultdict(list)
    for y in sorted(yazilar, key=lambda y: (y["tarih"], y["id"])):
        if y["id"] not in hukumler or (y["hukum"] and y["hukum"] != hukumler[y["id"]]):
            aylar[y["tarih"][:7]].append({a: d for a, d in y.items() if a != "bekliyor"})
    return kayitlari_ekle(klasor, "teyit", aylar)


def resmi_gazeteyi_ekle(klasor, sayilar, simdi):
    """Arşivde olmayan Resmî Gazete sayılarını ekler. Madde metni bekleyen yeni sayı sonraki çalışmaya kalır."""
    yazilmis = {k["id"] for k in kayitlari_oku(klasor, "resmigazete")}
    aylar = defaultdict(list)
    for s in sorted(sayilar, key=lambda s: s["id"]):
        if s["id"] in yazilmis or s.get("yok"):
            continue
        bekliyor = any(m["link"].lower().endswith((".htm", ".html")) and "metin" not in m for m in s["maddeler"])
        if not bekliyor or iso_oku(s["okundu"]) <= simdi - BEKLEME * 2:
            aylar[s["tarih"][:7]].append(s)
    return kayitlari_ekle(klasor, "resmigazete", aylar)


def guncel_veriyi_ekle(klasor):
    veri = json_oku(CIKTI_DOSYASI)
    simdi = iso_oku(veri["guncelleme"])
    hazirlar = [h for h in veri["haberler"] if hazir_mi(h, simdi)]
    haber = haberleri_ekle(klasor, hazirlar)
    degisiklik = degisiklikleri_ekle(klasor, json_oku(DEGISIKLIK_DOSYASI)["degisiklikler"])
    calisma = sagligi_ekle(klasor, json_oku(SAGLIK_DOSYASI)["calismalar"])
    # Doğrulama yazıları o çalışmada toplanamadıysa dosya yoktur; haber arşivi bundan etkilenmez.
    teyit = teyitleri_ekle(klasor, json_oku(TEYIT_DOSYASI)["yazilar"]) if os.path.exists(TEYIT_DOSYASI) else 0
    gazete = (resmi_gazeteyi_ekle(klasor, json_oku(RESMIGAZETE_DOSYASI)["sayilar"], simdi)
              if os.path.exists(RESMIGAZETE_DOSYASI) else 0)
    log(f"Arşive eklendi: {haber} haber, {degisiklik} başlık değişikliği, {calisma} çalışma kaydı,"
        f" {teyit} doğrulama yazısı, {gazete} Resmî Gazete sayısı"
        f" ({len(veri['haberler']) - len(hazirlar)} haber özetinin tamamlanmasını bekliyor).")


def yedekleri_aktar(klasor, yollar):
    """haberler.json biçimindeki yedekleri eskiden yeniye arşive aktarır."""
    kaynaklar = {k["id"]: k for k in json_oku(KAYNAK_DOSYASI)["kaynaklar"]}
    for yol, veri in sorted(((y, json_oku(y)) for y in yollar), key=lambda c: c[1]["guncelleme"]):
        for h in veri["haberler"]:
            h.setdefault("tarih_kaynagi", eski_tarih_kaynagi(h, kaynaklar.get(h["kaynak"], {})))
        log(f"{yol}: {len(veri['haberler'])} haberden {haberleri_ekle(klasor, veri['haberler'])} tanesi eklendi.")


# ---------------------------------------------------------------- git

def git(klasor, *komut, denetle=True):
    return subprocess.run(["git", "-C", klasor, *GIT_KIMLIGI, *komut], check=denetle).returncode


def dali_ac(klasor):
    """"arsiv" dalını ana kopyanın ek çalışma ağacı olarak açar; push için gereken kimlik bilgisi ana kopyadan gelir."""
    git(KOK, "fetch", "-q", "--depth=1", "origin", "arsiv")
    git(KOK, "worktree", "add", "-q", "--detach", os.path.abspath(klasor), "FETCH_HEAD")


def gonder(klasor):
    """Arşivdeki yeni kayıtları commit edip push eder; push reddedilirse rebase edip yeniden dener."""
    git(klasor, "add", "-A")
    if git(klasor, "diff", "--cached", "--quiet", denetle=False) == 0:
        return
    git(klasor, "commit", "-q", "-m", f"Arşiv: {json_oku(CIKTI_DOSYASI)['guncelleme']}")
    for deneme in range(1, GONDERME_DENEMESI + 1):
        if git(klasor, "push", "-q", "origin", "HEAD:arsiv", denetle=False) == 0:
            log("Arşiv gönderildi.")
            return
        time.sleep(deneme * 3)
        git(klasor, "fetch", "-q", "origin", "arsiv")
        git(klasor, "rebase", "-q", "FETCH_HEAD")
    sys.exit("Arşiv gönderilemedi.")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ayristirici = argparse.ArgumentParser(description="NewsESF kalıcı arşivi")
    ayristirici.add_argument("klasor", help="arsiv dalının kopyası")
    ayristirici.add_argument("--aktar", nargs="+", metavar="YEDEK", help="haberler.json biçimindeki yedekler")
    ayristirici.add_argument("--gonder", action="store_true", help="eklenenleri commit edip push et")
    secenek = ayristirici.parse_args()
    if not os.path.isdir(secenek.klasor):
        if not secenek.gonder:
            sys.exit(f"Arşiv klasörü bulunamadı: {secenek.klasor}")
        dali_ac(secenek.klasor)
    if secenek.aktar:
        yedekleri_aktar(secenek.klasor, secenek.aktar)
    else:
        guncel_veriyi_ekle(secenek.klasor)
    if secenek.gonder:
        gonder(secenek.klasor)


if __name__ == "__main__":
    main()
