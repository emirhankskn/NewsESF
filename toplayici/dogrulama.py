"""Doğrulama (teyit) yazıları toplayıcısı.

teyit.org, Malumatfuruş ve Doğruluk Payı'nın yeni yazılarını bulur, her yazının hükmünü yazı sayfasından
sitenin kendi etiketiyle okur ve site/veri/teyit.json dosyasına yazar. Etiket okunamazsa hüküm boş kalır;
yazıdan hüküm çıkarılmaz. Yazılar arsiv.py ile kalıcı arşivin teyit/ klasörüne de eklenir; haberlerle
eşleştirme analiz/teyit.py'dedir.

İstekler kendini tanıtan kimlikle yapılır. Bir site yazı sayfasını reddederse (403 vb.) başka kimlik
denenmez, o sitenin sayfaları bir gün boyunca istenmez; beslemede görülen yazılar hükümsüz listelenir.
Yazılar seyrek yayımlandığı için listeler birkaç saatte bir okunur (SIKLIK).

topla.py bunu arşivden önce çağırır; elle: python toplayici/dogrulama.py

site/veri/teyit.json: {"surum":1,"uretim",kaynaklar:{id:{ad,site}},
  durum:{id:{zaman,basarili,listelenen,okunan,bekleyen,red?,hata?}},
  yazilar:[{id,kaynak,link,baslik,iddia,tarih,guncel,ilk,hukum,sonuc,bekliyor?}]}
  sonuc: "yanlis" | "dogru" | "diger" | "" (etiket yok); bekliyor: yazı sayfası henüz okunamadı
"""

import calendar
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from xml.etree import ElementTree

import feedparser
import requests
from bs4 import BeautifulSoup

from topla import (OKUYUCU, OTURUM, SAAT_PAYI, TEYIT_DOSYASI, haber_kimligi, iso, iso_oku, log,
                   onceki_ek_veriyi_yukle, ozet_hazirla, sadelestir, temiz_metin)

SAKLAMA = timedelta(days=45)  # Canlı dosyada tutulan yazılar (kalıcısı arşivde)
LISTE = timedelta(days=30)    # Sitemap'ten yalnızca bu kadar yeni yazılar alınır
SAYFA_SINIRI = 8              # Site başına bir çalışmada açılacak en fazla yazı sayfası
SIKLIK = timedelta(hours=3)   # Okunmayı bekleyen yazısı olmayan sitenin listeleri bundan sık okunmaz
BUTCE = 30                    # Bir sitenin yazı sayfalarına ayrılan süre (saniye); kalanı sonraki çalışmaya
RED_KODLARI = {401, 403, 429, 451}
RED_BEKLEME = timedelta(hours=24)  # Reddeden sitenin yazı sayfaları bu süre boyunca istenmez
YOK_KODLARI = {404, 410}      # Yazı kaldırılmış: bir daha denenmez

KAYNAKLAR = {
    "teyit": {"ad": "teyit.org", "site": "https://teyit.org", "besleme": ["https://teyit.org/feed"],
              "desen": r"teyit\.org/analiz/"},
    "malumatfurus": {"ad": "Malumatfuruş", "site": "https://www.malumatfurus.org",
                     "besleme": ["https://www.malumatfurus.org/feed/", "https://www.malumatfurus.org/feed/?paged=2"],
                     "desen": r"malumatfurus\.org/"},
    "dogrulukpayi": {"ad": "Doğruluk Payı", "site": "https://www.dogrulukpayi.com",
                     "sitemap": ["https://www.dogrulukpayi.com/sitemaps/verification.xml"],
                     "desen": r"dogrulukpayi\.com/dogruluk-kontrolu/"},
}

# Büyük harf ve Türkçe karaktersiz yazılan etiketlerin (ör. "YANLIS") okunur biçimi
ETIKET_YAZIMI = {"yanlis": "Yanlış", "dogru": "Doğru", "karma": "Karma", "karisik": "Karışık", "belirsiz": "Belirsiz",
                 "kismen yanlis": "Kısmen yanlış", "kismen dogru": "Kısmen doğru"}


# ---------------------------------------------------------------- listeler

def indir(url):
    """Kendini tanıtan kimlikle indirir; site bu kimliği reddederse başka kimlik denenmez."""
    yanit = OTURUM.get(url, headers={"User-Agent": OKUYUCU, "Accept": "text/html,application/xml,application/rss+xml"},
                       timeout=20)
    yanit.raise_for_status()
    return yanit


def besleme_oku(url):
    besleme = feedparser.parse(indir(url).content)
    if not besleme.entries:
        raise ValueError("RSS boş ya da okunamadı")
    for e in besleme.entries:
        link, baslik = e.get("link"), temiz_metin(e.get("title"))
        if link and baslik:
            zaman = e.get("published_parsed") or e.get("updated_parsed")
            yield {"link": link, "baslik": baslik, "ozet": ozet_hazirla(e.get("summary"), baslik),
                   "tarih": datetime.fromtimestamp(calendar.timegm(zaman), timezone.utc) if zaman else None}


def listele(ayar, simdi):
    """Sitenin yeni yazı adayları: ({kimlik: {link, baslik, tarih, guncel, ozet}}, okunan adres, hatalar)."""
    adaylar, okunan, hatalar = {}, 0, []
    desen = re.compile(ayar["desen"])

    def ekle(link, **alanlar):
        if desen.search(link):
            adaylar.setdefault(haber_kimligi(link), {"link": link, **alanlar})

    for url in ayar.get("besleme", []):
        try:
            for ham in besleme_oku(url):
                tarih = iso(min(ham["tarih"], simdi)) if ham["tarih"] else None
                ekle(ham["link"], baslik=ham["baslik"], ozet=ham["ozet"], tarih=tarih, guncel=tarih)
            okunan += 1
        except Exception as hata:  # noqa: BLE001 - bir listenin hatası diğerlerini durdurmasın
            hatalar.append(f"{url}: {hata}")

    for url in ayar.get("sitemap", []):
        try:
            kok = ElementTree.fromstring(indir(url).content.strip())
            for oge in kok.iterfind("{*}url"):
                guncel = iso_oku(oge.findtext("{*}lastmod", "").strip())
                if guncel and guncel >= simdi - LISTE:
                    ekle(oge.findtext("{*}loc", "").strip(), baslik="", ozet="", tarih=None,
                         guncel=iso(min(guncel, simdi)))
            okunan += 1
        except Exception as hata:  # noqa: BLE001
            hatalar.append(f"{url}: {hata}")
    return adaylar, okunan, hatalar


# ---------------------------------------------------------------- yazı sayfası

class Reddedildi(Exception):
    """Site yazı sayfasını vermeyi reddetti."""


def iddia_incelemesi(soup):
    """Sayfadaki ilk ClaimReview (schema.org) nesnesi ya da None."""
    for betik in soup.find_all("script", type="application/ld+json"):
        try:
            yigin = [json.loads(betik.string or "", strict=False)]
        except ValueError:
            continue
        while yigin:
            nesne = yigin.pop()
            if isinstance(nesne, list):
                yigin += nesne
            elif isinstance(nesne, dict):
                if "ClaimReview" in str(nesne.get("@type")):
                    return nesne
                yigin += nesne.values()
    return None


def meta(soup, ad):
    etiket = soup.find("meta", attrs={"property": ad}) or soup.find("meta", attrs={"name": ad})
    return etiket.get("content", "").strip() if etiket else ""


def derecelendirme(inceleme):
    derece = (inceleme or {}).get("reviewRating")
    return temiz_metin(str(derece.get("alternateName") or "")) if isinstance(derece, dict) else ""


def ortak_kelime_var(a, b):
    """İki metinde aynı kökten (ilk 5 harf) en az bir uzun kelime geçiyor mu?"""
    kokler = [{s[:5] for s in sadelestir(m).split() if len(s) >= 4} - {"iddia", "video", "fotog", "gorun", "payla"}
              for m in (a, b)]
    return bool(kokler[0] & kokler[1])


def teyit_oku(soup, aday):
    hukum = meta(soup, "twitter:data1") if "sonu" in sadelestir(meta(soup, "twitter:label1")) else ""
    return {"hukum": hukum or derecelendirme(iddia_incelemesi(soup)),
            "iddia": meta(soup, "description") or aday["ozet"]}


def malumatfurus_oku(soup, aday):
    inceleme = iddia_incelemesi(soup)
    iddia = temiz_metin((inceleme or {}).get("claimReviewed", ""))
    # Bazı yazılarda başka bir yazıdan kopyalanmış inceleme kaydı duruyor; başlıkla ilgisi yoksa kullanılmaz.
    if not iddia or not ortak_kelime_var(iddia, aday["baslik"]):
        return {"hukum": "", "iddia": ""}
    return {"hukum": derecelendirme(inceleme), "iddia": iddia}


def dogrulukpayi_oku(soup, aday):
    inceleme = iddia_incelemesi(soup)
    icerik = {}
    betik = soup.find("script", id="__NEXT_DATA__")
    if betik:
        try:
            icerik = json.loads(betik.string)["props"]["pageProps"]["content"]
        except (ValueError, KeyError, TypeError):
            pass
    hukum = derecelendirme(inceleme)
    if not hukum:
        for blok in (icerik.get("contentBlocks") or {}).get("blocks", []):
            if blok.get("type") == "verificationCheck":
                bulunan = re.match(r"İddia\s+(.+)$", temiz_metin(blok["data"].get("title", "")))
                hukum = bulunan[1] if bulunan else ""
    yayin = iso_oku(icerik.get("published") or (inceleme or {}).get("datePublished"))
    return {"hukum": hukum,
            "iddia": temiz_metin(icerik.get("result") or (inceleme or {}).get("claimReviewed", "")),
            "baslik": temiz_metin(icerik.get("title") or meta(soup, "og:title").rsplit(" | ", 1)[0]),
            **({"tarih": iso(yayin)} if yayin else {})}


OKUYUCULAR = {"teyit": teyit_oku, "malumatfurus": malumatfurus_oku, "dogrulukpayi": dogrulukpayi_oku}


def etiket_alanlari(hukum):
    """Sitenin etiketi ve kaba sınıfı. Beklenmedik uzunlukta bir metin etiket sayılmaz."""
    sade = sadelestir(hukum)
    if not sade or len(hukum) > 40:
        return {"hukum": "", "sonuc": ""}
    if hukum.isupper() or hukum.islower():
        hukum = ETIKET_YAZIMI.get(sade, hukum.capitalize())
    return {"hukum": hukum, "sonuc": sade if sade in ("yanlis", "dogru") else "diger"}


def taslak(kaynak, kimlik, aday, ilk, simdi):
    """Listeden bilinenlerle hükümsüz kayıt."""
    return {"id": kimlik, "kaynak": kaynak, "link": aday["link"], "baslik": aday["baslik"],
            "iddia": aday.get("ozet", "")[:400], "tarih": aday["tarih"] or aday["guncel"] or ilk or iso(simdi),
            "guncel": aday["guncel"], "ilk": ilk or iso(simdi), "hukum": "", "sonuc": ""}


def yazi_oku(kaynak, kimlik, aday, ilk, simdi):
    """Yazı sayfasından tamamlanmış kayıt. Geçici hatada None (sonraki çalışmada yeniden denenir)."""
    kayit = taslak(kaynak, kimlik, aday, ilk, simdi)
    try:
        soup = BeautifulSoup(indir(aday["link"]).content, "html.parser")
        okunan = OKUYUCULAR[kaynak](soup, aday)
    except requests.HTTPError as hata:
        kod = hata.response.status_code
        if kod in RED_KODLARI:
            raise Reddedildi(kod) from hata
        if kod not in YOK_KODLARI:
            log(f"✗ {aday['link']}: HTTP {kod}")
            return None
    except Exception as hata:  # noqa: BLE001
        log(f"✗ {aday['link']}: {hata}")
        return None
    else:
        kayit.update(okunan, **etiket_alanlari(okunan["hukum"]))
        kayit["iddia"] = kayit["iddia"][:400]
    return kayit if kayit["baslik"] else None


def siteyi_topla(kaynak, yazilar, onceki_durum, simdi):
    """Bir doğrulama sitesinin okunmamış yazılarını okur: ({kimlik: kayıt}, durum).

    Okuma zamanı gelmediyse istek yapılmaz ve önceki durum aynen (aynı nesne olarak) döner."""
    son = iso_oku(onceki_durum.get("zaman"))
    yetisecek = onceki_durum.get("bekleyen") and not onceki_durum.get("red")
    if son and son > simdi - SIKLIK and onceki_durum.get("basarili") and not yetisecek:
        return {}, onceki_durum
    basla = time.monotonic()
    adaylar, okunan_liste, hatalar = listele(KAYNAKLAR[kaynak], simdi)
    bekleyen = {k: y for k, y in yazilar.items() if y["kaynak"] == kaynak and y.get("bekliyor")}
    for kimlik, y in bekleyen.items():  # Listeden düşmüş olsa da sayfası okunmayı bekleyen yazılar
        adaylar.setdefault(kimlik, {"link": y["link"], "baslik": y["baslik"], "ozet": y["iddia"],
                                    "tarih": y["tarih"], "guncel": y["guncel"]})
    okunacak = sorted(((k, a) for k, a in adaylar.items() if k not in yazilar or k in bekleyen),
                      key=lambda c: c[1]["guncel"] or "", reverse=True)
    # Listede başlığı olan yazı sayfası okunmadan da kaydedilir; hüküm sonradan eklenir.
    kayitlar = {k: {**taslak(kaynak, k, a, None, simdi), "bekliyor": True}
                for k, a in okunacak if k not in yazilar and a["baslik"]}

    red = onceki_durum.get("red")
    if red and iso_oku(red) <= simdi - RED_BEKLEME:
        red = None
    tamamlanan = 0
    for kimlik, aday in [] if red else okunacak[:SAYFA_SINIRI]:  # Siteyi yormamak için sırayla
        if time.monotonic() - basla > BUTCE:
            break
        try:
            kayit = yazi_oku(kaynak, kimlik, aday, yazilar.get(kimlik, {}).get("ilk"), simdi)
        except Reddedildi as hata:
            red = iso(simdi)
            hatalar.append(f"yazı sayfası reddedildi (HTTP {hata})")
            break
        if kayit:
            kayitlar[kimlik] = kayit
            tamamlanan += 1
    durum = {"zaman": iso(simdi), "basarili": okunan_liste > 0, "listelenen": len(adaylar), "okunan": tamamlanan,
             "bekleyen": len(okunacak) - tamamlanan, **({"red": red} if red else {}),
             **({"hata": " | ".join(hatalar)[:300]} if hatalar else {})}
    return kayitlar, durum


def yaz(icerik):
    os.makedirs(os.path.dirname(TEYIT_DOSYASI), exist_ok=True)
    with open(TEYIT_DOSYASI + ".gecici", "w", encoding="utf-8") as dosya:
        json.dump(icerik, dosya, ensure_ascii=False, separators=(",", ":"))
    os.replace(TEYIT_DOSYASI + ".gecici", TEYIT_DOSYASI)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    simdi = datetime.now(timezone.utc)
    onceki = onceki_ek_veriyi_yukle(TEYIT_DOSYASI)
    if onceki:  # Süre dolup işlem kesilirse yayında önceki veri kalsın
        yaz(onceki)
    yazilar = {y["id"]: y for y in onceki.get("yazilar", [])}
    onceki_durum = onceki.get("durum", {})

    with ThreadPoolExecutor(len(KAYNAKLAR)) as havuz:
        sonuclar = list(havuz.map(lambda k: siteyi_topla(k, yazilar, onceki_durum.get(k, {}), simdi), KAYNAKLAR))
    durum = {}
    for kaynak, (kayitlar, site_durumu) in zip(KAYNAKLAR, sonuclar):
        durum[kaynak] = site_durumu
        yazilar.update(kayitlar)
        if site_durumu is onceki_durum.get(kaynak):
            log(f"– {KAYNAKLAR[kaynak]['ad']}: son okuma yakın zamanda yapıldı, istek gönderilmedi.")
            continue
        log(f"{'✓' if site_durumu['basarili'] else '✗'} {KAYNAKLAR[kaynak]['ad']}: {site_durumu['okunan']} yazı okundu"
            f" ({site_durumu['bekleyen']} bekliyor)" + (f" — {site_durumu['hata']}" if site_durumu.get("hata") else ""))

    sinir, ust = iso(simdi - SAKLAMA), iso(simdi + SAAT_PAYI)
    kalanlar = sorted((y for y in yazilar.values() if sinir <= max(y["tarih"], y["guncel"] or "") and y["tarih"] <= ust),
                      key=lambda y: (y["tarih"], y["id"]), reverse=True)
    yaz({"surum": 1, "uretim": iso(simdi),
         "kaynaklar": {k: {"ad": a["ad"], "site": a["site"]} for k, a in KAYNAKLAR.items()},
         "durum": durum, "yazilar": kalanlar})
    log(f"Doğrulama yazıları: {len(kalanlar)} ({sum(bool(y['hukum']) for y in kalanlar)} tanesinde hüküm etiketi var).")
    if not any(d["basarili"] for d in durum.values()):
        sys.exit("Hiçbir doğrulama sitesi okunamadı; önceki yazılar korundu.")


if __name__ == "__main__":
    main()
