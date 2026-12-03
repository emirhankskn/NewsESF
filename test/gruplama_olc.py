"""Gruplama ölçümü: eski ve yeni algoritmayı etiketli çiftlerle karşılaştırır.

  git fetch origin arsiv
  python test/gruplama_olc.py                    # veriyi origin/arsiv dalından okur
  python test/gruplama_olc.py --arsiv KLASOR     # arsiv dalının bir kopyasından okur
  python test/gruplama_olc.py --hatalar          # yeni yöntemin yanlış bildiği sınama çiftlerini de yazar

Her yöntem iki yedeğin (arsiv: baslangic/) tamamında ayrı ayrı çalıştırılır; bir çift, iki haber
aynı gruba düştüyse "aynı" tahmin edilmiş sayılır. Eşik ve ağırlıklar yalnızca AYAR yedeğinin
çiftleriyle seçildi; SINAMA yedeğinin çiftleri yalnızca raporlama içindir.

Zincirleme hatası: "farklı" etiketli olduğu halde aynı gruba düşen ve yöntemin ikisini tek başına
karşılaştırınca birleştirmeyeceği, yani yalnızca aradaki başka haberler yüzünden birleşen çift.
"""

import argparse
import json
import os
import subprocess
import sys
import time
from collections import Counter

BURASI = os.path.dirname(os.path.abspath(__file__))
KOK = os.path.dirname(BURASI)
sys.path[:0] = [os.path.join(KOK, "toplayici"), BURASI]

import eski_gruplama  # noqa: E402
import gruplama  # noqa: E402

CIFT_DOSYASI = os.path.join(BURASI, "gruplama_ciftleri.jsonl")
AYAR_YEDEGI, SINAMA_YEDEGI = "2026-11-02", "2026-12-03"
# Görev tanımındaki iki örnek: aynı olay (İmamoğlu) ve ayrılması gereken iki soruşturma
ORNEK_AYNI = ("3fa927c374c4", "b492eb0ccd3e")
ORNEK_AYRI = ("Nevzat Aydın", "Sarıgül")


def yedek_oku(arsiv, ad):
    yol = f"baslangic/yedek-{ad}.json"
    if arsiv:
        with open(os.path.join(arsiv, yol), encoding="utf-8") as dosya:
            return json.load(dosya)["haberler"]
    sonuc = subprocess.run(["git", "-C", KOK, "show", f"origin/arsiv:{yol}"], capture_output=True)
    if sonuc.returncode:
        sys.exit("Arşiv okunamadı; önce: git fetch origin arsiv\n" + sonuc.stderr.decode(errors="replace"))
    return json.loads(sonuc.stdout)["haberler"]


def eski_cift_olcer(haberler):
    kokler = {h["id"]: eski_gruplama.kelime_kokleri(h["baslik"]) for h in haberler}
    benzer_mi = eski_gruplama.benzerlik_olcer(list(kokler.values()))
    return lambda a, b: benzer_mi(kokler[a], kokler[b])


YONTEMLER = {
    "eski": (eski_gruplama.grupla, eski_cift_olcer),
    "yeni": (gruplama.grupla, gruplama.cift_olcer),
}


def skor(ciftler, tahmin, dogrudan):
    s = Counter()
    for c in ciftler:
        a, b = c["a"]["id"], c["b"]["id"]
        p = tahmin[a] == tahmin[b]
        s["tp" if p and c["ayni"] else "fp" if p else "fn" if c["ayni"] else "tn"] += 1
        if p and not c["ayni"] and not dogrudan(a, b):
            s["zincir"] += 1
    kesinlik = s["tp"] / (s["tp"] + s["fp"] or 1)
    duyarlilik = s["tp"] / (s["tp"] + s["fn"] or 1)
    f1 = 2 * kesinlik * duyarlilik / (kesinlik + duyarlilik or 1)
    return kesinlik, duyarlilik, f1, s


def main():
    # Eski algoritma küme sırasına bağlı: sonuçları kelime karma tohumuyla biraz oynuyor. Sabitlenir.
    if os.environ.get("PYTHONHASHSEED") != "0":
        sys.exit(subprocess.run([sys.executable, *sys.argv], env={**os.environ, "PYTHONHASHSEED": "0"}).returncode)
    sys.stdout.reconfigure(encoding="utf-8")
    ayristirici = argparse.ArgumentParser(description="Gruplama ölçümü")
    ayristirici.add_argument("--arsiv", help="arsiv dalının kopyası (verilmezse origin/arsiv)")
    ayristirici.add_argument("--hatalar", action="store_true", help="yeni yöntemin sınama hatalarını yaz")
    secenek = ayristirici.parse_args()

    with open(CIFT_DOSYASI, encoding="utf-8") as dosya:
        ciftler = [k for k in map(json.loads, dosya) if "ayni" in k]
    yedekler = {ad: yedek_oku(secenek.arsiv, ad) for ad in (AYAR_YEDEGI, SINAMA_YEDEGI)}
    kumeler = {"ayar": [c for c in ciftler if c["yedek"] == AYAR_YEDEGI],
               "sınama": [c for c in ciftler if c["yedek"] == SINAMA_YEDEGI]}
    kumeler["sınama (rastgele)"] = [c for c in kumeler["sınama"] if c["tur"] == "ornek"]
    kumeler["sınama (zor)"] = [c for c in kumeler["sınama"] if c["tur"] == "zor"]
    kumeler["tümü"] = ciftler

    print(f"{len(ciftler)} çift, {sum(c['ayni'] for c in ciftler)} tanesi aynı olay\n")
    print("| Yöntem | Küme | Çift (aynı) | Kesinlik | Duyarlılık | F1 | Yanlış birleştirme | Kaçırma | Zincirleme |")
    print("|---|---|---|---|---|---|---|---|---|")
    ozet = []
    for yontem, (grupla, cift_olcer) in YONTEMLER.items():
        tahmin, dogrudan = {}, {}
        for ad, haberler in yedekler.items():
            kopya = [dict(h) for h in haberler]
            baslangic = time.perf_counter()
            grupla(kopya)
            sure = time.perf_counter() - baslangic
            tahmin[ad] = {h["id"]: h["grup"] for h in kopya}
            dogrudan[ad] = cift_olcer(haberler)
            buyukluk = Counter(tahmin[ad].values())
            basliklar = {}
            for h in kopya:
                basliklar.setdefault(h["grup"], []).append(h["baslik"])
            karisan = sum(all(any(k in b for b in grup) for k in ORNEK_AYRI) for grup in basliklar.values())
            ozet.append((yontem, ad, len(haberler), len(buyukluk), sum(n > 1 for n in buyukluk.values()),
                         max(buyukluk.values()), sure, karisan))
        for kume_adi, secili in kumeler.items():
            toplam, parcalar = Counter(), []
            for ad in yedekler:
                alt = [c for c in secili if c["yedek"] == ad]
                parcalar.append(skor(alt, tahmin[ad], dogrudan[ad])[3])
            for p in parcalar:
                toplam.update(p)
            kesinlik = toplam["tp"] / (toplam["tp"] + toplam["fp"] or 1)
            duyarlilik = toplam["tp"] / (toplam["tp"] + toplam["fn"] or 1)
            f1 = 2 * kesinlik * duyarlilik / (kesinlik + duyarlilik or 1)
            print(f"| {yontem} | {kume_adi} | {len(secili)} ({sum(c['ayni'] for c in secili)}) | {kesinlik:.3f} "
                  f"| {duyarlilik:.3f} | **{f1:.3f}** | {toplam['fp']} | {toplam['fn']} | {toplam['zincir']} |")
        a, b = ORNEK_AYNI
        ozet.append((yontem, "ornek", tahmin[SINAMA_YEDEGI][a] == tahmin[SINAMA_YEDEGI][b]))
        if yontem == "yeni" and secenek.hatalar:
            hatalar = [c for c in kumeler["sınama"]
                       if (tahmin[SINAMA_YEDEGI][c["a"]["id"]] == tahmin[SINAMA_YEDEGI][c["b"]["id"]]) != c["ayni"]]
            for c in hatalar:
                print("KAÇIRMA" if c["ayni"] else "YANLIŞ", "|", c["a"]["baslik"][:90], "||", c["b"]["baslik"][:90])

    print("\n| Yöntem | Yedek | Haber | Grup | Çok haberli grup | En büyük grup | Süre (sn) | "
          f"“{ORNEK_AYRI[0]}” + “{ORNEK_AYRI[1]}” karışan grup |")
    print("|---|---|---|---|---|---|---|---|")
    for s in ozet:
        if s[1] != "ornek":
            print("| {} | {} | {} | {} | {} | {} | {:.1f} | {} |".format(*s))
    print()
    for s in ozet:
        if s[1] == "ornek":
            print(f"{s[0]}: İmamoğlu ikinci diploma örneği {'aynı grupta' if s[2] else 'AYRI gruplarda'}")


if __name__ == "__main__":
    main()
