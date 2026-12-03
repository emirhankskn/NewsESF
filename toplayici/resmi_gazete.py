"""Resmî Gazete toplayıcısı.

resmigazete.gov.tr'nin günlük içindekiler sayfasını okur, maddeleri sitenin kendi alt başlığına göre türlere
ayırır (ilan bölümü hariç) ve site/veri/resmigazete.json dosyasına yazar. Web sayfası (.htm) olan maddelerin
kurumu ve metninin başı da alınır; haber eşleştirmesinde (analiz/resmigazete.py) başlıkta yazmayan konu için
kullanılır. PDF maddelerin yalnızca başlığı vardır. Sayılar arsiv.py ile kalıcı arşivin resmigazete/ klasörüne
de eklenir.

İstekler kendini tanıtan kimlikle ve sırayla yapılır; site reddederse başka kimlik denenmez, bir gün beklenir.
Bir çalışmada en fazla SAYI_SINIRI eksik gün ve METIN_SINIRI madde sayfası okunur; kalanı sonraki çalışmalara
kalır. Eksik bir şey yoksa içindekiler SIKLIK'ta bir (mükerrer sayı var mı diye) okunur.

topla.py bunu arşivden önce çağırır; elle: python toplayici/resmi_gazete.py

site/veri/resmigazete.json: {"surum":1,"uretim",
  durum:{zaman,basarili,okunan,bekleyen,red?,hata?},
  sayilar:[{id("YYYY-MM-DD", mükerrerde "YYYY-MM-DDMn"),tarih,sayi,mukerrer,adres,okundu,
    maddeler:[{id,bolum,alt,tur,baslik,link,kurum?,metin?}]} ya da {id,tarih,yok:true,okundu}]}
  metin alanı olmayan .htm maddenin sayfası henüz okunmamıştır.
"""

import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

from topla import (OKUYUCU, OTURUM, RESMIGAZETE_DOSYASI, TURKIYE, haber_kimligi, iso, iso_oku, log,
                   onceki_ek_veriyi_yukle, sadelestir, temiz_metin)

ADRES = "https://www.resmigazete.gov.tr/"
GERIYE_GUN = 14                 # Eksikse geriye doğru tamamlanan gün sayısı
SAKLAMA_GUN = 45                # Canlı dosyada tutulan sayılar (kalıcısı arşivde)
SAYI_SINIRI = 4                 # Bir çalışmada okunacak en fazla eksik gün
METIN_SINIRI = 15               # Bir çalışmada açılacak en fazla madde sayfası
METIN_UZUNLUK = 700             # Madde metninden saklanan karakter sayısı
SIKLIK = timedelta(hours=3)     # Eksik yokken içindekiler bundan sık okunmaz
KESINLESME = timedelta(days=2)  # Bundan eski bir günün sayfası başka günü gösteriyorsa o gün sayı yok sayılır
BUTCE = 30                      # İstek başlatmaya ayrılan süre (saniye)
ZAMAN_ASIMI = 15
RED_KODLARI = {401, 403, 429, 451}
RED_BEKLEME = timedelta(hours=24)
AYLAR = ("ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik")

# Sitenin alt başlığı (sadeleştirilmiş) -> tür; ilk uyan geçerlidir.
TURLER = (
    (r"anayasa mahkemesi|yargitay (daire|karar)|danistay|uyusmazlik mahkemesi|sayistay", "yargi"),
    (r"kararname", "kararname"),
    (r"atama|secme karar|gorevden al|gorevlendirme", "atama"),
    (r"andlasma|anlasma", "andlasma"),
    (r"^cumhurbaskani? karar|^cumhurbaskanligi karar", "karar"),
    (r"^kanun", "kanun"),
    (r"turkiye buyuk millet meclisi|^tbmm", "tbmm"),
    (r"genelge", "genelge"),
    (r"yonetmeli", "yonetmelik"),
    (r"teblig", "teblig"),
    (r"kurul", "kurul"),
)


class Reddedildi(Exception):
    """Site isteği reddetti."""


def indir(url, yonlendir=True):
    """Kendini tanıtan kimlikle indirir."""
    yanit = OTURUM.get(url, headers={"User-Agent": OKUYUCU, "Accept": "text/html"}, timeout=ZAMAN_ASIMI,
                       allow_redirects=yonlendir)
    if yanit.status_code in RED_KODLARI:
        raise Reddedildi(yanit.status_code)
    yanit.raise_for_status()
    return yanit


def tur_bul(alt, bolum=""):
    sade = sadelestir(alt)
    if "yargi bolumu" in sadelestir(bolum):
        return "yargi"
    return next((tur for desen, tur in TURLER if re.search(desen, sade)), "diger")


def gazete_basligi(metin):
    """"03 Aralık 2026 Tarihli ve 33449 Sayılı Resmî Gazete" -> ("2026-12-03", 33449) ya da (None, None)."""
    bulunan = re.search(r"\b(\d{1,2}) ([a-z]+) (\d{4}) tarihli ve (\d+) sayili", sadelestir(metin))
    if not bulunan or bulunan[2] not in AYLAR:
        return None, None
    return f"{bulunan[3]}-{AYLAR.index(bulunan[2]) + 1:02d}-{int(bulunan[1]):02d}", int(bulunan[4])


def icindekiler_oku(icerik, adres=ADRES):
    """İçindekiler sayfası: (tarih, sayı numarası, maddeler, son mükerrer (tarih, no) ya da None)."""
    soup = BeautifulSoup(icerik, "html.parser")
    baslik = soup.find(id="spanGazeteTarih")
    tarih, sayi = gazete_basligi(baslik.get_text(" ") if baslik else soup.get_text(" "))
    muk = soup.find("a", href=re.compile(r"mukerrer=\d"), title=re.compile("Son"))
    muk = muk and re.search(r"tarih=(\d{4}-\d{2}-\d{2}).*mukerrer=(\d+)", muk["href"])
    govde = soup.find(id="html-content")
    if govde is None:
        raise ValueError("İçindekiler bölümü (html-content) bulunamadı; sayfa yapısı değişmiş olabilir")
    maddeler, bolum, alt = [], "", ""
    for oge in govde.find_all(True):
        siniflar = oge.get("class") or []
        if "html-title" in siniflar:
            bolum, alt = temiz_metin(oge.get_text(" ")), ""
        elif "html-subtitle" in siniflar:
            alt = temiz_metin(oge.get_text(" "))
        elif "fihrist-item" in siniflar and not sadelestir(bolum).startswith("ilan"):
            a = oge.find("a", href=True)
            if not a:
                continue
            link = urljoin(adres, a["href"])
            ad = re.sub(r"^[\s–—-]+", "", temiz_metin(a.get_text(" ")))
            if ad and "/ilanlar/" not in link:
                maddeler.append({"id": haber_kimligi(link), "bolum": bolum, "alt": alt, "tur": tur_bul(alt, bolum),
                                 "baslik": ad, "link": link})
    return tarih, sayi, maddeler, (muk[1], int(muk[2])) if muk else None


def madde_metni(icerik):
    """Madde sayfasından (kurum, metnin başı)."""
    soup = BeautifulSoup(icerik, "html.parser")
    for etiket in soup(["script", "style", "title"]):
        etiket.decompose()
    # Word çıktısı sayfalarda kelimeler birkaç etikete bölünebildiği için paragraf içi ayraçsız birleştirilir.
    paragraflar = [temiz_metin(p.get_text("")) for p in soup.find_all("p")]
    metin = " ".join(p for p in paragraflar if p) or temiz_metin(soup.get_text(" "))
    metin = re.sub(r"\s+", " ", metin)
    bas = re.search(r"Sayı\s*:\s*\d+\s*", metin[:300])
    if bas:
        metin = metin[bas.end():]
    kurum = re.search(r"^(?:[A-ZÇĞİÖŞÜ ]+\s)?([A-ZÇĞİÖŞÜ][^:]{3,160}?)[’']?n?[dt][ae]n\s*:\s*", metin[:300])
    if kurum:
        metin = metin[kurum.end():]
    return (kurum[1].rstrip(" ’'") if kurum else ""), metin[:METIN_UZUNLUK].strip()


def sayi_kaydi(kimlik, tarih, sayi, mukerrer, adres, maddeler, simdi):
    return {"id": kimlik, "tarih": tarih, "sayi": sayi, "mukerrer": mukerrer, "adres": adres, "okundu": iso(simdi),
            "maddeler": maddeler}


def gun_oku(gun, simdi):
    """Bir günün sayısı: (kayıt ya da None, son mükerrer). None: sayı henüz yayımlanmamış."""
    adres = ADRES + datetime.strptime(gun, "%Y-%m-%d").strftime("%d.%m.%Y")
    tarih, sayi, maddeler, muk = icindekiler_oku(indir(adres).content, adres)
    if tarih == gun:
        return sayi_kaydi(gun, gun, sayi, 0, adres, maddeler, simdi), muk
    if tarih is None:
        raise ValueError(f"{gun} sayfasında gazete tarihi okunamadı")
    # Olmayan bir gün istenince site güncel sayıyı veriyor.
    bugun = simdi.astimezone(TURKIYE).date()
    if bugun - datetime.strptime(gun, "%Y-%m-%d").date() >= KESINLESME:
        return {"id": gun, "tarih": gun, "yok": True, "okundu": iso(simdi)}, muk
    return None, muk


def mukerrer_oku(gun, no, simdi):
    adres = f"{ADRES}fihrist?tarih={gun}&mukerrer={no}"
    yanit = indir(adres, yonlendir=False)
    if yanit.status_code != 200:
        return None
    _, sayi, maddeler, _ = icindekiler_oku(yanit.content, adres)
    ek = f"{gun.replace('-', '')}M{no}"
    maddeler = [m for m in maddeler if ek in m["link"]]
    return sayi_kaydi(f"{gun}M{no}", gun, sayi, no, adres, maddeler, simdi) if maddeler else None


def eksik_metinler(sayilar):
    """Sayfası okunmayı bekleyen .htm maddeler, yeni sayıdan eskiye."""
    return [m for s in sorted(sayilar.values(), key=lambda s: s["id"], reverse=True) for m in s.get("maddeler", ())
            if m["link"].lower().endswith((".htm", ".html")) and "metin" not in m]


def topla(sayilar, onceki_durum, simdi, kaydet=lambda: None):
    """sayilar ({id: kayıt}) yerinde tamamlanır; dönüş: durum. Zamanı gelmediyse önceki durum aynen döner."""
    bugun = simdi.astimezone(TURKIYE).date()
    gunler = [str(bugun - timedelta(days=i)) for i in range(GERIYE_GUN)]
    eksik = [g for g in gunler if g not in sayilar]
    red = onceki_durum.get("red")
    if red and iso_oku(red) > simdi - RED_BEKLEME:
        return onceki_durum
    son = iso_oku(onceki_durum.get("zaman"))
    if son and son > simdi - SIKLIK and onceki_durum.get("basarili") and not eksik and not eksik_metinler(sayilar):
        return onceki_durum

    basla = time.monotonic()
    okunan, hatalar, red, muk = 0, [], None, None

    def sure_var():
        return time.monotonic() - basla < BUTCE

    try:
        # Eksik gün yoksa da bugünün sayfası okunur: son mükerrer bağlantısı oradadır.
        for gun in eksik[:SAYI_SINIRI] or gunler[:1]:
            if not sure_var():
                break
            try:
                kayit, bulunan = gun_oku(gun, simdi)
            except (requests.RequestException, ValueError) as hata:
                hatalar.append(f"{gun}: {hata}")
                if isinstance(hata, (requests.ConnectionError, requests.Timeout)):
                    break  # Siteye ulaşılamıyorsa diğer günler de denenmez
                continue
            okunan += 1
            muk = bulunan or muk
            if kayit and gun not in sayilar:
                sayilar[gun] = kayit
                kaydet()
        if muk and muk[0] in gunler:
            for no in range(1, muk[1] + 1):
                if f"{muk[0]}M{no}" not in sayilar and sure_var():
                    kayit = mukerrer_oku(muk[0], no, simdi)
                    if kayit:
                        sayilar[kayit["id"]] = kayit
                        kaydet()
        for madde in eksik_metinler(sayilar)[:METIN_SINIRI]:
            if not sure_var():
                break
            try:
                madde["kurum"], madde["metin"] = madde_metni(indir(madde["link"]).content)
            except requests.HTTPError as hata:
                if hata.response.status_code in (404, 410):
                    madde["metin"] = ""  # Bir daha denenmez
                hatalar.append(f"{madde['link']}: {hata}")
            except requests.RequestException as hata:
                hatalar.append(f"{madde['link']}: {hata}")
                break
    except Reddedildi as hata:
        red = iso(simdi)
        hatalar.append(f"site isteği reddetti (HTTP {hata})")
    except requests.RequestException as hata:
        hatalar.append(str(hata))

    bekleyen = len([g for g in gunler if g not in sayilar]) + len(eksik_metinler(sayilar))
    return {"zaman": iso(simdi), "basarili": okunan > 0, "okunan": okunan, "bekleyen": bekleyen,
            **({"red": red} if red else {}), **({"hata": " | ".join(hatalar)[:400]} if hatalar else {})}


def yaz(icerik):
    os.makedirs(os.path.dirname(RESMIGAZETE_DOSYASI), exist_ok=True)
    with open(RESMIGAZETE_DOSYASI + ".gecici", "w", encoding="utf-8") as dosya:
        json.dump(icerik, dosya, ensure_ascii=False, separators=(",", ":"))
    os.replace(RESMIGAZETE_DOSYASI + ".gecici", RESMIGAZETE_DOSYASI)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    simdi = datetime.now(timezone.utc)
    onceki = onceki_ek_veriyi_yukle(RESMIGAZETE_DOSYASI)
    sayilar = {s["id"]: s for s in onceki.get("sayilar", [])}
    durum = onceki.get("durum", {})
    sinir = str(simdi.astimezone(TURKIYE).date() - timedelta(days=SAKLAMA_GUN))

    def kaydet(yeni_durum=durum):
        yaz({"surum": 1, "uretim": iso(simdi), "durum": yeni_durum,
             "sayilar": sorted((s for s in sayilar.values() if s["tarih"] >= sinir), key=lambda s: s["id"],
                               reverse=True)})

    if onceki:  # Süre dolup işlem kesilirse yayında önceki veri kalsın
        kaydet()
    yeni = topla(sayilar, durum, simdi, kaydet)
    kaydet(yeni)
    maddeler = sum(len(s.get("maddeler", ())) for s in sayilar.values())
    if yeni is durum:
        log(f"– Resmî Gazete: son okuma yakın zamanda yapıldı, istek gönderilmedi ({maddeler} madde).")
        return
    log(f"{'✓' if yeni['basarili'] else '✗'} Resmî Gazete: {yeni['okunan']} sayfa okundu, {maddeler} madde"
        f" ({yeni['bekleyen']} gün/metin bekliyor)" + (f" — {yeni['hata']}" if yeni.get("hata") else ""))
    if not yeni["basarili"]:  # "::warning::" Actions özetinde görünür
        sys.exit("::warning::Resmî Gazete okunamadı; önceki veri korundu.")


if __name__ == "__main__":
    main()
