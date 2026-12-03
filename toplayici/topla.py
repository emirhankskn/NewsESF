"""NewsESF haber toplayıcı.

kaynaklar.json'daki RSS beslemelerini, news sitemap'lerini ve sayfaları okur,
yeni haberleri önceki verilerle birleştirir, başlık değişikliklerini yakalar, aynı
olayı anlatan haberleri gruplar ve site/veri/ altına haberler.json, saglik.json ve
degisiklik.json dosyalarını yazar. GitHub Actions bunu her 30 dakikada bir
çalıştırır; elle çalıştırmak için: python toplayici/topla.py
GitHub Actions'ta bu dosyalar yazıldıktan sonra kalıcı arşiv de (arsiv.py) güncellenir.
"""

import calendar
import hashlib
import html
import json
import math
import os
import re
import subprocess
import sys
import time
import unicodedata
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit
from xml.etree import ElementTree

import feedparser
import requests
from bs4 import BeautifulSoup

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KAYNAK_DOSYASI = os.path.join(KOK, "kaynaklar.json")
CIKTI_DOSYASI = os.path.join(KOK, "site", "veri", "haberler.json")
SAGLIK_DOSYASI = os.path.join(KOK, "site", "veri", "saglik.json")
DEGISIKLIK_DOSYASI = os.path.join(KOK, "site", "veri", "degisiklik.json")

# Bir önceki çalışmanın verisi. GitHub Actions'ta yayındaki sitenin adresi verilir,
# böylece geçmiş haberler repo'ya commit edilmeden korunur.
ONCEKI_VERI_URL = os.environ.get("ONCEKI_VERI_URL")

TURKIYE = timezone(timedelta(hours=3))
OZET_UZUNLUK = 280
SAYFA_BASINA_LINK = 40
DETAY_SINIRI = 60  # Kaynak başına, bir çalışmada açılacak en fazla haber sayfası
GORSEL_SINIRI = 50  # Kaynak başına, bir çalışmada kapak fotoğrafı aranacak en fazla haber
EN_FAZLA_HABER = 30000  # Güvenlik tavanı; 7 günlük beklenen veri ~23 bin haber (Aralık 2026)
SAGLIK_GUN = 7  # saglik.json'da tutulan çalışma geçmişi
DEGISIKLIK_GUN = 7  # degisiklik.json'da tutulan başlık değişiklikleri (kalıcısı arşivde)
ONCEKI_BASLIK_SINIRI = 10  # Haberde tutulan eski başlık sayısı (ilk başlık her zaman kalır)
SAAT_PAYI = timedelta(minutes=10)  # Bundan daha ileri bir yayın tarihi yanlıştır (saat dilimi hatası vb.)
KALICI_HATALAR = {403, 404, 410}  # Haber sayfası bunlardan birini verirse bir daha denenmez
# Aynı anda okunan kaynak sayısı. Her kaynak kendi içinde 6 bağlantı daha açabildiği için
# hepsini birden başlatmak bazı sitelerin bağlantıyı kesmesine yol açıyor.
ESZAMANLI_KAYNAK = 10

TARAYICI = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
OKUYUCU = "NewsESF/1.0 (RSS okuyucu)"

OTURUM = requests.Session()
OTURUM.headers.update({"User-Agent": TARAYICI, "Accept-Language": "tr-TR,tr;q=0.9"})

TAKIP_PARAMETRELERI = re.compile(r"^(utm_|fbclid|gclid|ref$|ref_|from$|cmpid|ito$)", re.I)


def log(mesaj):
    print(mesaj, flush=True)


def getir(url, rss=False):
    """Adresi indirir; hata alırsa diğer tarayıcı kimliğiyle bir kez daha dener.

    Bazı siteler (ör. Euronews) tarayıcı kimliğiyle gelen RSS isteklerini reddediyor,
    bazıları da tanımadıkları kimlikleri; bu yüzden iki kimlik sırayla denenir.
    """
    kimlikler = (OKUYUCU, TARAYICI) if rss else (TARAYICI, OKUYUCU)
    tur = "application/rss+xml" if rss else "text/html"
    for deneme, kimlik in enumerate(kimlikler):
        son_deneme = deneme == len(kimlikler) - 1
        try:
            yanit = OTURUM.get(url, headers={"User-Agent": kimlik, "Accept": tur}, timeout=25)
        except requests.RequestException:
            if son_deneme:
                raise
            time.sleep(3)  # Kopan bağlantılar (SSL EOF vb.) çoğunlukla birkaç saniye sonra düzeliyor
            continue
        if yanit.ok or son_deneme:
            yanit.raise_for_status()
            return yanit


def sayfa_icerigi(yanit):
    """Sayfanın BeautifulSoup'a verilecek içeriği.

    Content-Type karakter kümesini yazmıyorsa requests Latin-1 varsayar ve Türkçe harfler bozulur
    (ör. Yeni Şafak); o durumda ham baytlar verilir, kümeyi sayfanın meta etiketinden BeautifulSoup okur.
    """
    return yanit.text if "charset" in yanit.headers.get("content-type", "").lower() else yanit.content


# ---------------------------------------------------------------- metin işleme

def sadelestir(metin):
    """Karşılaştırma için metni küçük harfe çevirir, Türkçe karakterleri sadeleştirir.

    site/uygulama.js içindeki sadelestir() ile aynı sonucu vermelidir.
    """
    metin = (metin or "").replace("İ", "i").replace("I", "ı").lower().replace("ı", "i")
    metin = unicodedata.normalize("NFKD", metin)
    metin = "".join(c for c in metin if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", metin).strip()


def temiz_metin(metin):
    if not metin:
        return ""
    if "<" in metin:
        metin = BeautifulSoup(metin, "html.parser").get_text(" ")
    metin = html.unescape(html.unescape(metin))
    return re.sub(r"\s+", " ", metin).strip()


def ozet_hazirla(ham, baslik):
    ozet = re.sub(r"^\d{2}\.\d{2}\.\d{4} - ", "", temiz_metin(ham))  # Diken sayfa açıklamasının başına tarih koyuyor
    tekrar = ozet.rfind(baslik)
    if len(baslik) >= 25 and tekrar > 0 and len(ozet) - tekrar - len(baslik) <= 40:
        ozet = ozet[:tekrar].rstrip()  # Medyascope özetin sonuna başlığı ve site adını ekliyor
    if not ozet or sadelestir(ozet).startswith(sadelestir(baslik)):
        return ""
    if len(ozet) > OZET_UZUNLUK:
        ozet = ozet[:OZET_UZUNLUK].rsplit(" ", 1)[0].rstrip(",;:.-") + "…"
    return ozet


def url_normallestir(url):
    parca = urlsplit(url.strip())
    sorgu = [(k, v) for k, v in parse_qsl(parca.query, keep_blank_values=True)
             if not TAKIP_PARAMETRELERI.match(k)]
    host = parca.netloc.lower().removeprefix("www.")
    yol = parca.path.rstrip("/") or "/"
    return urlunsplit(("https", host, yol, urlencode(sorgu), ""))


def haber_kimligi(url):
    return hashlib.sha1(url_normallestir(url).encode()).hexdigest()[:12]


def iso(zaman):
    return zaman.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def iso_oku(metin):
    try:
        zaman = datetime.fromisoformat(metin.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None
    return zaman if zaman.tzinfo else zaman.replace(tzinfo=TURKIYE)


def gecerli_tarih(tarih, simdi):
    return tarih is not None and tarih <= simdi + SAAT_PAYI


def tarih_alanlari(tarih, kaynagi, simdi):
    """Haberin "tarih" ve "tarih_kaynagi" alanları. Geçerli tarih yoksa toplama zamanı yazılır."""
    if not gecerli_tarih(tarih, simdi):
        return {"tarih": iso(simdi), "tarih_kaynagi": "toplama"}
    return {"tarih": iso(min(tarih, simdi)), "tarih_kaynagi": kaynagi}


# ---------------------------------------------------------------- okuyucular

def rss_oku(url):
    besleme = feedparser.parse(getir(url, rss=True).content)
    if not besleme.entries:
        hata = getattr(besleme, "bozo_exception", None)
        raise ValueError(f"RSS boş ya da okunamadı{f': {hata}' if hata else ''}")
    for e in besleme.entries:
        link, baslik = e.get("link"), temiz_metin(e.get("title"))
        if not link or not baslik:
            continue
        zaman = e.get("published_parsed") or e.get("updated_parsed")
        yield {
            "link": link,
            "baslik": baslik,
            "ozet": ozet_hazirla(e.get("summary") or e.get("description"), baslik),
            "tarih": datetime.fromtimestamp(calendar.timegm(zaman), timezone.utc) if zaman else None,
            "yazar": temiz_metin(e.get("author")),
            "gorsel": rss_gorseli(e),
        }


def sitemap_oku(url):
    """Google News sitemap'ini okur (genelde son 48 saatin bütün haberleri).

    Sitemap'te özet yoktur; ilk kez görülen haberlerin özeti haber sayfasından tamamlanır.
    """
    kok = ElementTree.fromstring(getir(url, rss=True).content.strip())
    haberler = []
    for oge in kok.iterfind("{*}url"):
        link = oge.findtext("{*}loc", "").strip()
        baslik = temiz_metin(oge.findtext("{*}news/{*}title"))
        if not link or not baslik:
            continue
        yayin = oge.findtext("{*}news/{*}publication_date", "").strip()
        gorsel = oge.findtext("{*}image/{*}loc", "").strip()
        haberler.append({
            "link": link,
            "baslik": baslik,
            "tarih": iso_oku(yayin) if len(yayin) > 10 else None,  # Yalnızca gün yazıyorsa saat bilinmiyor
            "gorsel": gorsel_iyilestir(gorsel) if gorsel.startswith("http") else "",
        })
    if not haberler:
        raise ValueError("Sitemap'te haber (news:title) bulunamadı")
    return haberler


def rss_gorseli(e):
    """RSS öğesindeki fotoğrafı bulur (media:content, media:thumbnail, enclosure ya da özetteki <img>)."""
    # The Guardian gibi kaynaklar aynı fotoğrafı birkaç boyutta veriyor; en büyüğü seçilsin.
    medyalar = sorted(e.get("media_content", []),
                      key=lambda m: -int(m["width"]) if str(m.get("width", "")).isdigit() else 0)
    adaylar = [m.get("url") for m in medyalar
               if m.get("medium", "image") == "image" and "video" not in m.get("type", "")]
    adaylar += [m.get("url") for m in e.get("media_thumbnail", [])]
    adaylar += [b.get("href") for b in e.get("enclosures", []) + e.get("links", [])
                if b.get("type", "").startswith("image")]
    img = re.search(r'<img[^>]+src=["\']([^"\']+)', e.get("summary") or "")
    if img:
        adaylar.append(html.unescape(img.group(1)))
    return next((gorsel_iyilestir(a) for a in adaylar if a and a.startswith("http")), "")


# Bazı kaynaklar RSS'te çok küçük ya da çok büyük fotoğraf veriyor; adresteki boyutu kart için uygun hale getir.
GORSEL_BOYUTLARI = [
    (re.compile(r"(ichef\.bbci\.co\.uk/ace/(?:ws|standard)/)\d+/"), r"\g<1>480/"),
    (re.compile(r"(im\.haberturk\.com/.+/jpg/)\d+x\d+$"), r"\g<1>640x360"),
    (re.compile(r"(img\.ekonomim\.com/rcman/)Cw\d+h\d+"), r"\g<1>Cw480h270"),
]


def gorsel_iyilestir(url):
    for desen, yeni in GORSEL_BOYUTLARI:
        url = desen.sub(yeni, url)
    return url


def kapak_gorseli_oku(link):
    """Haber sayfasından og:image adresini okur; etiket bulununca indirmeyi keser."""
    with OTURUM.get(link, headers={"User-Agent": TARAYICI, "Accept": "text/html"}, timeout=20, stream=True) as yanit:
        yanit.raise_for_status()
        parca = b""
        for blok in yanit.iter_content(16384):
            parca += blok
            # AA gibi bazı siteler meta etiketlerini sayfanın derinlerine koyuyor, </head>'e güvenilmez.
            konum = parca.find(b"og:image")
            if (konum != -1 and parca.find(b">", konum) != -1) or len(parca) > 600_000:
                break
    soup = BeautifulSoup(parca.decode(yanit.encoding or "utf-8", errors="ignore"), "html.parser")
    for ad in ("og:image", "twitter:image"):
        etiket = soup.find("meta", attrs={"property": ad}) or soup.find("meta", attrs={"name": ad})
        if etiket and etiket.get("content", "").strip():
            return gorsel_iyilestir(urljoin(link, etiket["content"].strip()))
    return ""


def sayfa_oku(sayfa):
    """Bir haber listesi sayfasından link deseniyle eşleşen haberleri toplar."""
    yanit = getir(sayfa["url"])
    soup = BeautifulSoup(sayfa_icerigi(yanit), "html.parser")
    desen = re.compile(sayfa["link_deseni"])
    bulunan = {}
    for a in soup.find_all("a", href=True):
        link = urljoin(yanit.url, a["href"]).split("#")[0]
        if not desen.search(link):
            continue
        baslik = temiz_metin(a.get("title") or a.get_text(" "))
        baslik = re.sub(r"^\d{1,2}:\d{2}\s*", "", baslik)  # T24 başlıkların önüne saat koyuyor
        if link not in bulunan:
            if len(bulunan) >= sayfa.get("en_fazla", SAYFA_BASINA_LINK):
                continue
            bulunan[link] = baslik
        elif len(baslik) > len(bulunan[link]):
            bulunan[link] = baslik
    return [{"link": link, "baslik": baslik} for link, baslik in bulunan.items()]


def detay_oku(link):
    """Haber sayfasının meta etiketlerinden başlık, özet, tarih ve yazarı okur."""
    soup = BeautifulSoup(sayfa_icerigi(getir(link)), "html.parser")

    def meta(*adlar):
        for ad in adlar:
            for nitelik in ("property", "name", "itemprop"):
                etiket = soup.find("meta", attrs={nitelik: ad})
                if etiket and etiket.get("content", "").strip():
                    return etiket["content"].strip()
        return ""

    yazar = meta("author", "article:author")
    if not yazar:
        for betik in soup.find_all("script", type="application/ld+json"):
            bulunan = re.search(r'"author"\s*:\s*(?:\[\s*)?\{[^}]*?"name"\s*:\s*"([^"]+)"', betik.string or "")
            if bulunan:
                yazar = bulunan.group(1)
                break
    yazar = "" if yazar.startswith("http") else ad_duzelt(temiz_metin(yazar))

    # "Yazar | Başlık | Site" gibi başlıklardan yazar ve site adını ayıkla.
    baslik = temiz_metin(meta("og:title", "twitter:title") or (soup.title.string if soup.title else ""))
    parcalar = [p for p in re.split(r"\s+[|–]\s+", baslik) if ad_duzelt(p) != yazar]
    if len(parcalar) > 1 and len(parcalar[-1]) <= 25:
        parcalar.pop()
    gorsel = meta("og:image", "twitter:image")
    return {
        "baslik": " | ".join(parcalar),
        "ozet_ham": meta("og:description", "description"),
        "tarih": iso_oku(meta("article:published_time", "datePublished", "pubdate")),
        "yazar": yazar,
        "gorsel": gorsel_iyilestir(urljoin(link, gorsel)) if gorsel else "",
    }


def ad_duzelt(ad):
    """'Mete BELOVACIKLI' -> 'Mete Belovacıklı' (Türkçe büyük/küçük harf kurallarıyla)."""
    def kelime(k):
        if len(k) < 2 or not k.isupper():
            return k
        kucuk = k.replace("I", "ı").replace("İ", "i").lower()
        return kucuk[0].replace("i", "İ").upper() + kucuk[1:]
    return " ".join(kelime(k) for k in ad.split())


# ---------------------------------------------------------------- toplama

def bosluk_dakikasi(listeler, onceki_okuma):
    """Arada haber kaçmış olabilecek en uzun süre (dakika); belirti yoksa 0.

    Bir listedeki (besleme, sitemap ya da sayfa) en eski haber bile önceki başarılı
    okumadan yeniyse, aradaki bazı haberler listeden düşmüş olabilir.
    """
    en_uzun = timedelta(0)
    for tarihler in listeler:
        # Bazı beslemelerde aylar öncesinden kalma sabit haberler var; bunlar sayılmaz.
        # Geriye üçten az haber kalıyorsa liste zaten seyrek güncelleniyordur.
        yakin = [t for t in tarihler if t >= onceki_okuma - timedelta(days=7)]
        if not yakin or (len(yakin) < len(tarihler) and len(yakin) < 3):
            continue
        en_uzun = max(en_uzun, min(yakin) - onceki_okuma)
    return int(en_uzun.total_seconds() // 60)


def kaynagi_topla(kaynak, onceki, onceki_durum, simdi, saklama_siniri):
    """Bir kaynağın tüm beslemelerini, sitemap'lerini ve sayfalarını okur.

    Dönüş: ({kimlik: haber}, durum, {liste: {kimlik: [başlık]}})
    """
    kose = re.compile(kaynak["kose_deseni"]) if kaynak.get("kose_deseni") else None
    haric = re.compile(kaynak["haric_deseni"]) if kaynak.get("haric_deseni") else None
    haberler, hatalar, okunan_adres = {}, [], 0
    gorulen = set()  # Bu çalışmada listelerde görülen haberler
    besleme_tarihleri, sitemap_tarihleri, sayfa_listeleri = [], [], []  # Boşluk tespiti için
    liste_basliklari = {}  # Başlık değişikliği için, her besleme ve sitemap ayrı

    def kabul(link):
        return link.startswith("http") and not (haric and haric.search(link))

    # Sayfa kazımadaki bağlantı metni, haberin sayfadaki yerine göre değiştiğinden başlık karşılaştırmasına girmez.
    def basliklari_not_et(url, hamlar):
        liste = liste_basliklari.setdefault(hashlib.sha1(url.encode()).hexdigest()[:6], {})
        for ham in hamlar:
            if kabul(ham["link"]):
                liste.setdefault(haber_kimligi(ham["link"]), []).append(ham["baslik"])

    def ekle(ham, detay_gerekli=False):
        link = ham["link"]
        if not kabul(link):
            return
        kimlik = haber_kimligi(link)
        gorulen.add(kimlik)
        zaman = tarih_alanlari(ham.get("tarih"), "besleme", simdi)
        if kimlik in haberler:
            # Aynı haber başka bir adreste tarihli olabilir.
            if haberler[kimlik]["tarih_kaynagi"] == "toplama" and zaman["tarih_kaynagi"] != "toplama":
                haberler[kimlik].update(zaman)
            return
        eski = onceki.get(kimlik, {})
        if zaman["tarih_kaynagi"] == "toplama" and eski:
            zaman = {"tarih": eski["tarih"], "tarih_kaynagi": eski["tarih_kaynagi"]}
        # Daha önce aranmış fotoğraf ("" = bulunamadı) taşınır; haber sayfası her çalışmada yeniden açılmaz.
        gorsel = ham.get("gorsel") or eski.get("gorsel")
        haberler[kimlik] = {
            "id": kimlik,
            "kaynak": kaynak["id"],
            "baslik": ham["baslik"],
            "ozet": ham.get("ozet", ""),
            "link": link,
            **zaman,
            "tur": "kose" if kose and kose.search(link) else "haber",
            **({"yazar": ham["yazar"]} if ham.get("yazar") else {}),
            **({"gorsel": gorsel} if gorsel is not None else {}),
            **({"eksik": True} if detay_gerekli else {}),
        }

    for url in kaynak.get("rss", []):
        try:
            hamlar = list(rss_oku(url))
            basliklari_not_et(url, hamlar)
            for ham in hamlar:
                ekle(ham)
            besleme_tarihleri.append([h["tarih"] for h in hamlar if gecerli_tarih(h["tarih"], simdi)])
            okunan_adres += 1
        except Exception as hata:  # noqa: BLE001 - bir beslemenin hatası diğerlerini durdurmasın
            hatalar.append(f"{url}: {hata}")

    for url in kaynak.get("sitemap", []):
        try:
            hamlar = sitemap_oku(url)
            basliklari_not_et(url, hamlar)
            for ham in hamlar:
                if ham["tarih"] and ham["tarih"] < saklama_siniri:
                    continue  # Saklanmayacak haberin sayfasını boşuna açma
                kimlik = haber_kimligi(ham["link"])
                eski = onceki.get(kimlik)
                ekle(ham, detay_gerekli=not eski or eski.get("eksik", False))
                if not eski and kimlik in haberler and not haberler[kimlik]["ozet"]:
                    haberler[kimlik]["eksik"] = True  # RSS'ten özetsiz gelmiş (ör. Diken)
            sitemap_tarihleri += [h["tarih"] for h in hamlar if gecerli_tarih(h["tarih"], simdi)]
            okunan_adres += 1
        except Exception as hata:  # noqa: BLE001
            hatalar.append(f"{url}: {hata}")

    for sayfa in kaynak.get("sayfalar", []):
        try:
            hamlar = [h for h in sayfa_oku(sayfa) if kabul(h["link"])]
            for ham in hamlar:
                kimlik = haber_kimligi(ham["link"])
                gorulen.add(kimlik)
                eski = onceki.get(kimlik)
                if eski and not eski.get("eksik"):
                    continue
                ekle(ham, detay_gerekli=True)
            sayfa_listeleri.append([haber_kimligi(h["link"]) for h in hamlar])
            okunan_adres += 1
        except Exception as hata:  # noqa: BLE001
            hatalar.append(f"{sayfa['url']}: {hata}")

    # Sitemap ve sayfalardan gelen haberlerin özetini ve tarihini haber sayfasından tamamla.
    # Önceki çalışmalarda tamamlanamayanlar da burada tekrar denenir.
    eksikler = [h for h in haberler.values() if h.get("eksik")]
    eksikler += [h for h in onceki.values()
                 if h["kaynak"] == kaynak["id"] and h.get("eksik") and h["id"] not in haberler]
    eksikler = eksikler[:DETAY_SINIRI]

    def tamamla(haber):
        try:
            return haber, detay_oku(haber["link"]), False
        except requests.HTTPError as hata:
            return haber, None, hata.response.status_code in KALICI_HATALAR
        except Exception:  # noqa: BLE001
            return haber, None, False

    with ThreadPoolExecutor(6) as havuz:
        for haber, detay, vazgec in havuz.map(tamamla, eksikler):
            if not detay and not vazgec:
                continue
            haber = haberler.setdefault(haber["id"], dict(haber))
            haber.pop("eksik", None)
            if vazgec:  # Sayfa kapalı: özet boş kalır, bir daha denenmez
                haber.setdefault("gorsel", "")
                continue
            haber["baslik"] = haber["baslik"] or detay["baslik"]
            haber["ozet"] = ozet_hazirla(detay["ozet_ham"], haber["baslik"])
            if haber["tarih_kaynagi"] == "toplama" and gecerli_tarih(detay["tarih"], simdi):
                haber.update(tarih_alanlari(detay["tarih"], "sayfa", simdi))
            if detay["yazar"]:
                haber["yazar"] = detay["yazar"]
            haber["gorsel"] = detay["gorsel"] or haber.get("gorsel", "")

    # RSS'i fotoğraf vermeyen kaynaklar (AA, DW, Euronews) için kapak fotoğrafını haber sayfasından al.
    # "gorsel" alanı hiç yoksa henüz denenmemiştir; "" ise denenmiş ve bulunamamıştır.
    sinir = iso(simdi - timedelta(days=2))
    gorselsizler = [h for h in haberler.values() if "gorsel" not in h and not h.get("eksik")]
    gorselsizler += [h for h in onceki.values()
                     if h["kaynak"] == kaynak["id"] and "gorsel" not in h and h["id"] not in haberler
                     and not h.get("eksik") and h["tarih"] >= sinir]
    gorselsizler = sorted(gorselsizler, key=lambda h: h["tarih"], reverse=True)[:GORSEL_SINIRI]

    def gorsel_bul(haber):
        try:
            return haber, kapak_gorseli_oku(haber["link"])
        except requests.HTTPError as hata:
            return haber, "" if hata.response.status_code in KALICI_HATALAR else None
        except Exception:  # noqa: BLE001
            return haber, None

    with ThreadPoolExecutor(6) as havuz:
        for haber, gorsel in havuz.map(gorsel_bul, gorselsizler):
            if gorsel is not None:
                haberler.setdefault(haber["id"], dict(haber))["gorsel"] = gorsel

    for kimlik in [k for k, h in haberler.items() if not h["baslik"]]:
        del haberler[kimlik]

    def sayfa_tarihleri(kimlikler):
        """Sayfada listelenen haberlerin yayın tarihleri; tamamlanmamış haber varsa sayfa değerlendirilmez."""
        kayitlar = [haberler.get(k) or onceki.get(k) for k in kimlikler]
        if any(h is None or h.get("eksik") for h in kayitlar):
            return []
        return [iso_oku(h["tarih"]) for h in kayitlar if h["tarih_kaynagi"] != "toplama"]

    basarili = okunan_adres > 0
    onceki_okuma = onceki_durum.get("son_basarili") or (onceki_durum.get("zaman") if onceki_durum.get("basarili") else None)
    bosluk = 0
    if basarili and onceki_okuma:
        # News sitemap son iki günün tamamını verdiği için okunabildiyse kısa beslemelere bakmak gerekmez.
        listeler = [sitemap_tarihleri] if sitemap_tarihleri else \
            besleme_tarihleri + [sayfa_tarihleri(s) for s in sayfa_listeleri]
        bosluk = bosluk_dakikasi(listeler, iso_oku(onceki_okuma))
    son_basarili = iso(simdi) if basarili else onceki_okuma

    toplam_adres = sum(len(kaynak.get(alan, [])) for alan in ("rss", "sitemap", "sayfalar"))
    durum = {
        "ad": kaynak["ad"],
        "basarili": basarili,
        "adet": len(gorulen),
        "okunan": f"{okunan_adres}/{toplam_adres}",
        "zaman": iso(simdi),
        **({"son_basarili": son_basarili} if son_basarili else {}),
        **({"bosluk_dk": bosluk} if bosluk else {}),
        **({"hata": " | ".join(hatalar)[:500]} if hatalar else {}),
    }
    return haberler, durum, liste_basliklari


# ---------------------------------------------------------------- başlık değişikliği

def baslik_izi(baslik):
    """Başlığın kısa parmak izi. Noktalama ve boşluk farkı sayılmaz; harfler ve büyük/küçük harf sayılır."""
    govde = "".join(c for c in unicodedata.normalize("NFC", baslik) if unicodedata.category(c)[0] not in "PZC")
    return hashlib.sha1(govde.encode()).hexdigest()[:8]


def basliklari_guncelle(haberler, liste_basliklari, izler, simdi):
    """Başlığı değişen haberleri günceller ve değişiklik kayıtlarını döndürür.

    Aynı haber farklı beslemelerde farklı başlıkla durabildiği için her başlık yalnızca aynı
    listenin önceki okumasıyla karşılaştırılır. Bunun için "izler" ({kimlik: {liste: parmak izi}})
    yerinde güncellenir. Bir listede ilk kez görülen başlık değişiklik sayılmaz.
    """
    degisenler = {}
    for liste, basliklar in liste_basliklari:
        for kimlik, adaylar in basliklar.items():
            haber = haberler.get(kimlik)
            if haber is None:
                continue
            kayit = izler.setdefault(kimlik, {})
            yeni_izler = [baslik_izi(b) for b in adaylar]
            onceki_iz = kayit.get(liste)
            if onceki_iz in yeni_izler:
                continue
            kayit[liste] = yeni_izler[0]
            # Bir çalışmada haber başına tek değişiklik; başka liste yeni başlığı zaten bildirdiyse sayılmaz.
            if onceki_iz is None or kimlik in degisenler or yeni_izler[0] == baslik_izi(haber["baslik"]):
                continue
            degisenler[kimlik] = {"tur": "baslik", "id": kimlik, "kaynak": haber["kaynak"],
                                  "eski": haber["baslik"], "yeni": adaylar[0], "zaman": iso(simdi)}
            eskiler = haber.get("onceki_basliklar", [])
            if haber["baslik"] not in eskiler:
                eskiler = eskiler + [haber["baslik"]]
            haber["onceki_basliklar"] = eskiler[:1] + eskiler[1:][1 - ONCEKI_BASLIK_SINIRI:]
            haber["baslik"] = adaylar[0]
    return list(degisenler.values())


# ---------------------------------------------------------------- gruplama

DURAK_KELIMELER = set(sadelestir(
    "ve ile bir bu şu o da de ki mi mı mu mü için gibi ne nasıl neden niye daha en çok "
    "olarak olan oldu olduğu son dakika işte sonra önce kadar ya veya ama ancak her tüm "
    "yeni ilk iki üç yıl gün açıkladı açıklama dedi var yok sözleri hakkında "
    # İngilizce kaynaklar için
    "the a an and or but of in on at to for from by with as are was were be been has have "
    "had will would could should may might it its this that these those after before over "
    "into about amid against says said say new how why what who when where than not no more "
    "his her their they he she we you i up out"
).split())


def kelime_kokleri(baslik):
    """Başlığı karşılaştırılabilir kelime köklerine ayırır (ilk 5 harf kaba bir köktür)."""
    return {k[:5] for k in sadelestir(baslik).split() if len(k) > 1 and k not in DURAK_KELIMELER}


def benzerlik_olcer(tum_kokler):
    """Kelimeleri ne kadar nadir olduklarına göre ağırlıklandıran bir benzerlik testi döndürür.

    "operasyon", "belediye" gibi her gün geçen kelimeler az, "Bakırköy" gibi
    nadir kelimeler çok sayılır.
    """
    sayac = Counter(k for kokler in tum_kokler for k in kokler)
    n = len(tum_kokler) + 1
    agirlik = {k: math.log(n / adet) for k, adet in sayac.items()}

    def benzer_mi(a, b):
        ortak = a & b
        if len(ortak) < 2:
            return False
        w_ortak = sum(agirlik[k] for k in ortak)
        jaccard = w_ortak / sum(agirlik[k] for k in a | b)
        if jaccard < 0.6:
            # İki başlığın da ortak kelimelerden daha ayırt edici, eşleşmeyen bir
            # kelimesi varsa (ör. "Bakırköy" / "Merkezefendi") farklı olaylardır.
            en_ayirt_edici = max(agirlik[k] for k in ortak)
            if (any(agirlik[k] > en_ayirt_edici for k in a - b)
                    and any(agirlik[k] > en_ayirt_edici for k in b - a)):
                return False
        if jaccard >= 0.35:
            return True
        kucuk = min(sum(agirlik[k] for k in a), sum(agirlik[k] for k in b))
        return len(ortak) >= 3 and w_ortak / kucuk >= 0.65

    return benzer_mi


def grupla(haberler):
    """Aynı olayı anlatan haberlere ortak bir 'grup' kimliği verir."""
    sirali = sorted(haberler, key=lambda h: h["tarih"])
    tum_kokler = [kelime_kokleri(h["baslik"]) for h in sirali]
    benzer_mi = benzerlik_olcer(tum_kokler)
    gruplar = []  # [{"id", "uyeler": [kökler], "son": datetime}]
    dizin = {}    # kök -> grup sıra numaraları
    pencere = timedelta(hours=36)

    for haber, kokler in zip(sirali, tum_kokler):
        zaman = iso_oku(haber["tarih"])
        adaylar = Counter(g for k in kokler for g in dizin.get(k, ()))
        secilen = None
        for sira, ortak in adaylar.most_common():
            if ortak < 2:
                break
            grup = gruplar[sira]
            if zaman - grup["son"] <= pencere and any(benzer_mi(kokler, u) for u in grup["uyeler"]):
                secilen = sira
                break
        if secilen is None:
            secilen = len(gruplar)
            gruplar.append({"id": haber["id"], "uyeler": [], "son": zaman})
        grup = gruplar[secilen]
        grup["uyeler"].append(kokler)
        grup["son"] = max(grup["son"], zaman)
        for k in kokler:
            dizin.setdefault(k, set()).add(secilen)
        haber["grup"] = grup["id"]


# ---------------------------------------------------------------- ana akış

def arsivle():
    """İş akışında kalıcı arşivi günceller (arsiv.py). Arşivdeki bir hata sitenin yayınlanmasını durdurmaz."""
    komut = [sys.executable, os.path.join(KOK, "toplayici", "arsiv.py"), os.path.join(KOK, "arsiv"), "--gonder"]
    try:
        tamam = subprocess.run(komut, timeout=150, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"}).returncode == 0
    except subprocess.TimeoutExpired:
        tamam = False
    if not tamam:  # "::error::" Actions özetinde görünür
        log("::error::Haberler arşive eklenemedi (ayrıntı yukarıda). Eksikler, canlı veride durdukları sürece "
            "sonraki başarılı çalışmada tamamlanır.")


def onceki_veriyi_yukle():
    if ONCEKI_VERI_URL:
        try:
            yanit = OTURUM.get(ONCEKI_VERI_URL, params={"t": int(datetime.now().timestamp())}, timeout=30)
        except requests.RequestException as hata:
            sys.exit(f"Önceki veri indirilemedi, geçmiş silinmesin diye durduruluyor: {hata}")
        if yanit.status_code == 404:
            log("Yayında önceki veri yok, sıfırdan başlanıyor.")
            return {}
        if not yanit.ok:
            sys.exit(f"Önceki veri indirilemedi (HTTP {yanit.status_code}), durduruluyor.")
        return yanit.json()
    if os.path.exists(CIKTI_DOSYASI):
        with open(CIKTI_DOSYASI, encoding="utf-8") as dosya:
            return json.load(dosya)
    return {}


def eski_tarih_kaynagi(haber, kaynak):
    """"tarih_kaynagi" alanından önce toplanmış haberler için tahmin."""
    if haber["tarih"] == haber.get("ilk"):  # Tarihi olmayan habere toplama zamanı yazılıyordu
        return "toplama"
    return "sayfa" if kaynak.get("sayfalar") else "besleme"


def onceki_ek_veriyi_yukle(yol):
    """saglik.json ya da degisiklik.json'un önceki hali. Ana veriyle aynı yerden okunur; okunamazsa toplama durmaz."""
    ad = os.path.basename(yol)
    try:
        if ONCEKI_VERI_URL:
            try:
                return getir(f"{urljoin(ONCEKI_VERI_URL, ad)}?t={int(time.time())}").json()
            except requests.HTTPError as hata:
                if hata.response.status_code == 404:
                    return {}
                raise
        if os.path.exists(yol):
            with open(yol, encoding="utf-8") as dosya:
                return json.load(dosya)
    except (requests.RequestException, ValueError) as hata:
        log(f"✗ Önceki {ad} okunamadı, yeniden başlanıyor: {hata}")
    return {}


def saglik_yaz(simdi, sure, yeni, toplam, durum):
    """Son 7 günün çalışmalarını site/veri/saglik.json dosyasına yazar (en yeni çalışma sonda)."""
    alanlar = ("basarili", "adet", "okunan", "bosluk_dk", "hata")
    calisma = {
        "zaman": iso(simdi),
        "sure": round(sure, 1),  # saniye
        "yeni": yeni,
        "toplam": toplam,
        "kaynaklar": {kimlik: {a: d[a][:200] if a == "hata" else d[a] for a in alanlar if a in d}
                      for kimlik, d in durum.items()},
    }
    sinir = iso(simdi - timedelta(days=SAGLIK_GUN))
    onceki = onceki_ek_veriyi_yukle(SAGLIK_DOSYASI).get("calismalar", [])
    calismalar = [c for c in onceki if c["zaman"] >= sinir] + [calisma]
    with open(SAGLIK_DOSYASI, "w", encoding="utf-8") as dosya:
        json.dump({"surum": 1, "uretim": iso(simdi), "calismalar": calismalar}, dosya,
                  ensure_ascii=False, separators=(",", ":"))


def degisiklik_yaz(simdi, onceki, yeniler, izler):
    """Son 7 günün başlık değişikliklerini ve liste izlerini site/veri/degisiklik.json dosyasına yazar."""
    sinir = iso(simdi - timedelta(days=DEGISIKLIK_GUN))
    degisiklikler = [d for d in onceki.get("degisiklikler", []) if d["zaman"] >= sinir] + yeniler
    with open(DEGISIKLIK_DOSYASI, "w", encoding="utf-8") as dosya:
        json.dump({"surum": 1, "uretim": iso(simdi), "degisiklikler": degisiklikler, "izler": izler}, dosya,
                  ensure_ascii=False, separators=(",", ":"))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    baslangic = time.monotonic()
    with open(KAYNAK_DOSYASI, encoding="utf-8") as dosya:
        ayar = json.load(dosya)
    simdi = datetime.now(timezone.utc)
    kaynaklar = [k for k in ayar["kaynaklar"] if k.get("aktif", True)]
    aktif_idler = {k["id"] for k in kaynaklar}

    onceki = onceki_veriyi_yukle()
    haberler = {h["id"]: h for h in onceki.get("haberler", []) if h["kaynak"] in aktif_idler}
    log(f"Önceki veri: {len(haberler)} haber")
    kaynak_ayari = {k["id"]: k for k in kaynaklar}
    for h in haberler.values():
        h.setdefault("tarih_kaynagi", eski_tarih_kaynagi(h, kaynak_ayari[h["kaynak"]]))
    onceki_durum = onceki.get("durum", {})
    saklama_siniri = simdi - timedelta(days=ayar.get("saklama_gun", 7))

    with ThreadPoolExecutor(min(len(kaynaklar), ESZAMANLI_KAYNAK)) as havuz:
        sonuclar = list(havuz.map(
            lambda k: kaynagi_topla(k, haberler, onceki_durum.get(k["id"], {}), simdi, saklama_siniri), kaynaklar))

    durum, liste_basliklari = {}, []
    for kaynak, (gelenler, kaynak_durumu, listeler) in zip(kaynaklar, sonuclar):
        durum[kaynak["id"]] = kaynak_durumu
        liste_basliklari += listeler.items()
        isaret = "✓" if kaynak_durumu["basarili"] else "✗"
        log(f"{isaret} {kaynak['ad']}: {kaynak_durumu['adet']} haber ({kaynak_durumu['okunan']} adres)"
            + (f" — boşluk {kaynak_durumu['bosluk_dk']} dk" if kaynak_durumu.get("bosluk_dk") else "")
            + (f" — {kaynak_durumu['hata']}" if kaynak_durumu.get("hata") else ""))
        for kimlik, gelen in gelenler.items():
            eski = haberler.get(kimlik)
            if eski is None:
                gelen["ilk"] = iso(simdi)
                haberler[kimlik] = gelen
            elif eski.get("eksik") and not gelen.get("eksik"):
                eski.update({k: v for k, v in gelen.items() if k not in ("eksik", "baslik")})
                eski.pop("eksik", None)
            else:
                if (eski["tarih_kaynagi"] == "toplama" and gelen["tarih_kaynagi"] != "toplama"
                        and gelen["tarih"] <= eski.get("ilk", "")):  # Yayın tarihi sonradan öğrenildi
                    eski.update(tarih=gelen["tarih"], tarih_kaynagi=gelen["tarih_kaynagi"])
                if not eski.get("ozet") and gelen.get("ozet"):
                    eski["ozet"] = gelen["ozet"]
                if "gorsel" in gelen and not eski.get("gorsel"):
                    eski["gorsel"] = gelen["gorsel"]

    if not any(d["basarili"] for d in durum.values()):
        sys.exit("Hiçbir kaynak okunamadı; mevcut veri korunuyor.")

    onceki_degisiklik = onceki_ek_veriyi_yukle(DEGISIKLIK_DOSYASI)
    izler = onceki_degisiklik.get("izler", {})
    degisiklikler = basliklari_guncelle(haberler, liste_basliklari, izler, simdi)

    sinir = iso(saklama_siniri)
    kalanlar = sorted((h for h in haberler.values() if h["tarih"] >= sinir),
                      key=lambda h: h["tarih"], reverse=True)[:EN_FAZLA_HABER]
    grupla(kalanlar)

    cikti = {
        "surum": 1,
        "guncelleme": iso(simdi),
        # "dil" yalnızca Türkçe olmayan kaynaklarda yazılır; site bu kaynakların haberlerine çeviri düğmesi koyar.
        "kaynaklar": {k["id"]: {"ad": k["ad"], "site": k.get("site", ""), **({"dil": k["dil"]} if k.get("dil", "tr") != "tr" else {})}
                      for k in kaynaklar},
        "durum": durum,
        "haberler": kalanlar,
    }
    os.makedirs(os.path.dirname(CIKTI_DOSYASI), exist_ok=True)
    with open(CIKTI_DOSYASI, "w", encoding="utf-8") as dosya:
        json.dump(cikti, dosya, ensure_ascii=False, separators=(",", ":"))
    # Site, büyük dosyayı indirmeden önce bu küçük dosyadan yeni veri olup olmadığına bakar.
    with open(os.path.join(os.path.dirname(CIKTI_DOSYASI), "son.json"), "w", encoding="utf-8") as dosya:
        json.dump({"guncelleme": cikti["guncelleme"], "adet": len(kalanlar)}, dosya)

    # Beslemelerde duran saklama süresinden eski haberler her çalışmada "ilk kez" görünür; onlar sayılmaz.
    yeni_sayisi = sum(h.get("ilk") == iso(simdi) for h in kalanlar)
    saglik_yaz(simdi, time.monotonic() - baslangic, yeni_sayisi, len(kalanlar), durum)
    degisiklik_yaz(simdi, onceki_degisiklik, degisiklikler,
                   {h["id"]: izler[h["id"]] for h in kalanlar if h["id"] in izler})

    grup_sayisi = len({h["grup"] for h in kalanlar})
    log(f"Bitti: {yeni_sayisi} yeni, {len(degisiklikler)} başlık değişikliği, "
        f"toplam {len(kalanlar)} haber, {grup_sayisi} olay.")
    if os.environ.get("GITHUB_ACTIONS") == "true":
        arsivle()


if __name__ == "__main__":
    main()
