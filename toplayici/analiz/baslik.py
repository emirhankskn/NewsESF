"""Başlık değişikliği: yayımlandıktan sonra başlığı değiştiği görülen haberler.

Kayıtlar toplayıcıdan gelir (topla.basliklari_guncelle; arşivde degisiklik/): bir besleme ya da sitemap'teki
başlık, aynı listenin önceki okumasından farklıysa yazılır; yalnızca noktalama ve boşluk farkı sayılmaz.
Burada her kayıt "bicim" (büyük/küçük harf, simge, "son dakika" etiketi) ya da "icerik" (kalan her şey)
diye ayrılır, kelime farkı çıkarılır ve kaynak başına sayılır.
"""

import difflib
import re
import statistics
import unicodedata
from collections import Counter, defaultdict

from analiz import ortak
from topla import KAYNAK_DOSYASI, iso, iso_oku

GUN = 14
# Kaynak listeleri bugünkü halini aldıktan sonraki ilk okuma. Orandaki haberler bundan sonra ilk görülenlerdir:
# öncesinde değişiklik izlenmiyordu, o okumada da listelerde bekleyen eski haberler topluca alındı.
BASLANGIC = "2026-12-03T02:55:00Z"
EN_AZ_HABER = 30   # Bundan az habere dayanan oran yazılmaz
AZ_VERI = 200      # Bundan az habere dayanan oran "az veri" diye işaretlenir
LISTE = {"icerik": 500, "bicim": 150}  # Sayfa küçük kalsın diye listelenen en yeni kayıt sayısı
YENIDEN_ESIK = 0.35  # Kelime benzerliği bunun altındaysa başlık büyük ölçüde yeniden yazılmıştır
SURELER = [(30, "30 dk’dan az"), (60, "30–60 dk"), (180, "1–3 saat"), (360, "3–6 saat"),
           (720, "6–12 saat"), (1440, "12–24 saat"), (None, "1 günden çok")]

ONEK = re.compile(r"^\W*(?:son dakika(?: haber(?:i|leri))?(?!\w)|breaking(?: news)?\s*[:|!–—-])")
SONEK = re.compile(r"[|–—-]\s*son dakika(?: haber(?:i|leri))?\W*$")
SAYI = re.compile(r"\d+(?:[.,]\d+)*")
CANLI_ADRES = re.compile(r"/(?:live|liveblog|canli)/|/live-|/canli-anlatim")
CANLI_BASLIK = re.compile(r"^canli(?: anlatim)?\s*[-–:|]|\blive:|[-–|]\s[^-–|]{0,40}\blive$|\bas it happened\b")


# ---------------------------------------------------------------- başlık karşılaştırma

def kucult(metin):
    """Büyük/küçük harf ve şapka farkı atılır. I, İ, ı, i bir sayılır: "NVIDIA" ile "Nvidia" aynı kelimedir."""
    metin = unicodedata.normalize("NFC", metin).replace("İ", "i").replace("I", "i").lower().replace("ı", "i")
    return metin.translate(str.maketrans("âîû", "aiu"))


def govde(baslik):
    """Küçük harfli, "son dakika" etiketi atılmış başlık."""
    return SONEK.sub("", ONEK.sub("", kucult(baslik)))


def harfler(metin):
    return "".join(c for c in metin if c.isalnum())


def bicimsel_mi(eski, yeni):
    return harfler(govde(eski)) == harfler(govde(yeni))


def kelimeler(baslik):
    return [k for k in (harfler(p) for p in govde(baslik).split()) if k]


def fark(eski, yeni, bicim):
    """Kelime düzeyinde fark: (eski parçalar, yeni parçalar). Parça düz metindir; değişen bölüm [metin] olur.

    Biçimsel değişiklikte kelimeler olduğu gibi, içerik değişikliğinde harf büyüklüğü ve noktalama
    atılarak karşılaştırılır (yalnız noktalaması değişen kelime boyanmaz).
    """
    a, b = eski.split(), yeni.split()
    anahtar = (lambda k: k) if bicim else (lambda k: harfler(kucult(k)) or k)
    esleme = difflib.SequenceMatcher(None, [anahtar(k) for k in a], [anahtar(k) for k in b], autojunk=False)
    eskiler, yeniler = [], []
    for islem, a1, a2, b1, b2 in esleme.get_opcodes():
        for parcalar, dilim in ((eskiler, a[a1:a2]), (yeniler, b[b1:b2])):
            if dilim:
                metin = " ".join(dilim)
                parcalar.append(metin if islem == "equal" else [metin])
    return eskiler, yeniler


def isaretler(eski, yeni, link, onceki_izler):
    """İçerik değişikliğine eklenen betimleyici işaretler."""
    sonuc = []
    sayilar = [Counter(s.replace(",", ".") for s in SAYI.findall(govde(b))) for b in (eski, yeni)]
    if sayilar[0] != sayilar[1]:
        sonuc.append("sayi")
    if difflib.SequenceMatcher(None, kelimeler(eski), kelimeler(yeni), autojunk=False).ratio() < YENIDEN_ESIK:
        sonuc.append("yeniden")
    if harfler(govde(yeni)) in onceki_izler:
        sonuc.append("donus")
    if CANLI_ADRES.search(link) or any(CANLI_BASLIK.search(kucult(b)) for b in (eski, yeni)):
        sonuc.append("canli")
    return sonuc


def gecen_dakika(haber, zaman):
    """Yayından (yayın zamanı bilinmiyorsa ilk görülmeden) değişikliğin fark edildiği ana kadar geçen süre."""
    if not haber:
        return None
    an = iso_oku(zaman)
    baslangiclar = [haber.get("ilk")] if haber.get("tarih_kaynagi") == "toplama" else [haber.get("tarih"), haber.get("ilk")]
    for baslangic in filter(None, baslangiclar):
        dakika = int((an - iso_oku(baslangic)).total_seconds() // 60)
        if dakika >= 0:
            return dakika
    return None


def kayitlari_isle(degisiklikler, haberler):
    """Eskiden yeniye değişiklik kayıtlarını sınıflandırır. Bütün geçmiş verilmelidir ("eski başlığa dönüş" için)."""
    toplam = Counter(d["id"] for d in degisiklikler)
    gecmis, sira, sonuc = defaultdict(set), Counter(), []
    for d in degisiklikler:
        haber = haberler.get(d["id"])
        link = haber["link"] if haber else ""
        bicim = bicimsel_mi(d["eski"], d["yeni"])
        eski, yeni = fark(d["eski"], d["yeni"], bicim)
        sira[d["id"]] += 1
        sonuc.append({
            "id": d["id"], "k": d["kaynak"], "z": d["zaman"], "dk": gecen_dakika(haber, d["zaman"]),
            "tur": "bicim" if bicim else "icerik", "e": eski, "y": yeni, "l": link,
            **({"f": f} if not bicim and (f := isaretler(d["eski"], d["yeni"], link, gecmis[d["id"]])) else {}),
            **({"sira": sira[d["id"]], "toplam": toplam[d["id"]]} if toplam[d["id"]] > 1 else {}),
        })
        gecmis[d["id"]] |= {harfler(govde(d["eski"])), harfler(govde(d["yeni"]))}
    return sonuc


# ---------------------------------------------------------------- özet

def medyan(degerler):
    degerler = [d for d in degerler if d is not None]
    return round(statistics.median(degerler)) if degerler else None


def sure_dagilimi(kayitlar):
    adet = Counter()
    for k in kayitlar:
        if k["dk"] is not None:
            adet[next(ad for ust, ad in SURELER if ust is None or k["dk"] < ust)] += 1
    return [{"ad": ad, "adet": adet[ad]} for _, ad in SURELER]


def kaynak_satirlari(kaynaklar, izlenen, kayitlar, orneklem):
    """orneklem: oranın paydasındaki haberler ({kimlik: kaynak})."""
    haber = Counter(orneklem.values())
    degisen = Counter(orneklem[i] for i in {k["id"] for k in kayitlar if k["tur"] == "icerik"} if i in orneklem)
    satirlar = []
    for kimlik, bilgi in kaynaklar.items():
        bunun = [k for k in kayitlar if k["k"] == kimlik]
        if not (bunun or haber[kimlik]):
            continue
        izlenir = kimlik in izlenen
        satirlar.append({
            "id": kimlik, "ad": bilgi["ad"], "sahiplik": bilgi["sahiplik"], "izlenir": izlenir,
            "haber": haber[kimlik],
            "icerik": sum(k["tur"] == "icerik" for k in bunun),
            "bicim": sum(k["tur"] == "bicim" for k in bunun),
            "degisen": degisen[kimlik],
            "oran": round(degisen[kimlik] / haber[kimlik], 4) if izlenir and haber[kimlik] >= EN_AZ_HABER else None,
            "medyan_dk": medyan(k["dk"] for k in bunun if k["tur"] == "icerik"),
        })
    return satirlar


def uret(veri):
    sinir = max(BASLANGIC, iso(veri.baslangic(GUN)))
    # Başlığı değişen haber, penceredeki ilk değişiklikten en çok bir haftalık canlı veri kadar önce yayımlanmıştır.
    haberler = {h["id"]: h for h in veri.haberler(GUN + 8)}
    # Sayfa kazınan kaynaklarda (yalnızca "sayfalar") başlık değişikliği izlenmez.
    izlenen = {k["id"] for k in ortak.json_oku(KAYNAK_DOSYASI)["kaynaklar"] if k.get("rss") or k.get("sitemap")}
    kayitlar = [k for k in kayitlari_isle(veri.degisiklikler(), haberler)
                if k["z"] >= iso(veri.baslangic(GUN)) and k["k"] in veri.kaynaklar]
    orneklem = {i: h["kaynak"] for i, h in haberler.items()
                if h["ilk"] >= sinir and h["kaynak"] in veri.kaynaklar and h["kaynak"] in izlenen}

    icerik = [k for k in kayitlar if k["tur"] == "icerik"]
    degisen = {k["id"] for k in icerik}
    liste = []
    for tur, en_cok in LISTE.items():
        liste += [k for k in kayitlar if k["tur"] == tur][-en_cok:]
    return {
        "pencere": {"gun": GUN, "baslangic": sinir, "bitis": iso(veri.simdi), "haber": len(orneklem)},
        "ayar": {"en_az_haber": EN_AZ_HABER, "az_veri": AZ_VERI},
        "ozet": {
            "icerik": len(icerik), "bicim": len(kayitlar) - len(icerik), "haber": len(degisen),
            "orneklem_degisen": len(degisen & orneklem.keys()), "medyan_dk": medyan(k["dk"] for k in icerik),
            **{ad: sum(ad in k.get("f", ()) for k in icerik) for ad in ("sayi", "yeniden", "donus", "canli")},
        },
        "izlenmeyen": [b["ad"] for i, b in veri.kaynaklar.items() if b["aktif"] and i not in izlenen],
        "sureler": sure_dagilimi(icerik),
        "kaynaklar": kaynak_satirlari(veri.kaynaklar, izlenen, kayitlar, orneklem),
        "degisiklikler": sorted(liste, key=lambda k: (k["z"], k["id"]), reverse=True),
    }
