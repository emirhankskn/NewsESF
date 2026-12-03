"""İlk kim verdi ve ajans bağımlılığı.

Hız: bir olayda her kaynağın ilk haberinin yayın saati, olayın bilinen ilk haberinden kaç dakika sonra?
Saat kaynağın kendi beyanıdır; güvenilemeyen saatler (toplama anı, topluca verilen ya da yalnız günü belli
saat) kullanılmaz. Olaylar kapsama analizindeki gibi canlı verinin gruplarıdır (yeniden gruplanmaz).

Ajans: aynı olayda ±12 saat içindeki bir AA haberinin başlık + özetine karakter 5-gramlarıyla çok benzeyen
haberler sayılır. Benzerlik metnin kimden kime geçtiğini göstermez (ikisi de aynı basın açıklamasından
yazılmış olabilir).
"""

import json
import os
import re
import statistics
from collections import Counter, defaultdict
from datetime import timedelta

from analiz import ortak
from analiz.gundem import Arama, sadelestir
from analiz.kapsama import BASLANGIC, Okuma, Sozluk, canli_haberler
from gruplama import duz
from topla import KOK, iso, iso_oku

FILTRELER = os.path.join(KOK, "site", "filtreler.js")  # Ana sayfanın kategorileri

GUN = 6                  # Olayın ilk haberi en çok bu kadar gün önce (kapsama analiziyle aynı)
EN_AZ_KAYNAK = 3         # Yayın saati bilinen en az kaynak
BEKLEME_SAAT = 6         # Medyanlara, ilk haberinin üzerinden en az bu kadar geçen olaylar girer
GECIKME_SINIRI_SAAT = 24  # Bundan geç gelen haber sonraki gelişme sayılır, medyana girmez
EN_AZ_ORNEK = 5          # Bundan az olayda medyan yazılmaz
AZ_VERI = 20             # Bundan az olaya dayanan medyan "az veri" diye işaretlenir
TOPLU_ADET = 5           # Bir kaynakta aynı saniyeyi taşıyan bu kadar haber: saat topluca verilmiştir
GECE_YARISI = {"tr": "21:00:00", "en": "00:00:00"}  # Yalnız günü belli haberin saati (UTC)
# CNN Türk beslemesi Türkiye saatini "GMT" diye yazıyor; toplayıcı bu andan beri düzeltiyor
# (topla.tr_saatini_duzelt). Daha önce ilk kez görülen haberlerinin saati güvenilir değil.
CNNTURK_SINIRI = "2026-12-03T12:11:00Z"
MATRIS = {"tr": (120, 60), "en": (40, 20)}  # Listelenen olaylar: en çok kaynakta yer alanlar ve en yeniler

# Ajans bağımlılığı
AJANS = "aa"
AJANS_PENCERE_SAAT = 12
GRAM = 5
AJANS_ESIK = 0.40        # Başlık + özet 5-gram Jaccard; elle okunan örneklerle seçildi (metodoloji.html#hiz)
AJANS_EN_AZ_HABER = 30   # Bundan az habere dayanan oran yazılmaz
AJANS_AZ_VERI = 100      # Bundan az habere dayanan oran "az veri" diye işaretlenir
ORNEK = 4                # Kaynak başına gösterilen örnek çift
PARCA = re.compile(r"[^\W_]+")


# ---------------------------------------------------------------- kategoriler (site/filtreler.js)

def filtre_kategorileri(yol=FILTRELER):
    """Ana sayfanın varsayılan kategorileri: [{"id", "ad", "kelimeler"}]. Dosya JavaScript olduğu için desenle okunur."""
    with open(yol, encoding="utf-8") as dosya:
        metin = re.sub(r"(?m)^\s*//.*$", "", dosya.read())
    bulunan = re.findall(r'\bid:\s*"([^"]+)",\s*ad:\s*"([^"]+)",[^{}]*?\bkelimeler:\s*\[(.*?)\]', metin, re.S)
    if not bulunan:
        raise ValueError(f"{yol} içinde kategori bulunamadı")
    return [{"id": kimlik, "ad": ad, "kelimeler": json.loads(f"[{ic.strip().rstrip(',')}]")}
            for kimlik, ad, ic in bulunan]


class Kategoriler:
    """Olayın kategorileri: haberlerinin en az yarısının başlığında ya da özetinde kelimesi geçenler."""

    def __init__(self, liste=None):
        liste = liste or filtre_kategorileri()
        self.liste = [{"id": k["id"], "ad": k["ad"]} for k in liste] + [{"id": "diger", "ad": "Diğer"}]
        # Listeler Türkçe ve İngilizce kelimeleri birlikte tutar; eşleşme kuralları ana sayfayla aynıdır.
        self.arama = Arama([{"tr": k["kelimeler"]} for k in liste], "tr")

    def olayin(self, uyeler):
        sayim = Counter()
        for h in uyeler:
            sayim.update(set(self.arama.bul(f" {sadelestir(h['baslik'])} "))
                         | set(self.arama.bul(f" {sadelestir(h.get('ozet'))} ")))
        return [self.liste[no]["id"] for no in sorted(sayim) if sayim[no] * 2 >= len(uyeler)] or ["diger"]


# ---------------------------------------------------------------- yayın saati

def toplu_saatler(haberler):
    """(kaynak, saat) çiftleri: çok sayıda habere aynı anda verilmiş, tek tek yayın anını göstermeyen saatler."""
    sayim = Counter((h["kaynak"], h["tarih"]) for h in haberler if h["tarih_kaynagi"] != "toplama")
    return {anahtar for anahtar, adet in sayim.items() if adet >= TOPLU_ADET}


def saat_sorunu(h, dil, toplu):
    """Haberin yayın saati kullanılamıyorsa nedeninin kodu, kullanılabiliyorsa None.

    t: yayın saati yok (toplama anı), c: CNN Türk'ün düzeltme öncesi saati, y: yalnız günü belli, p: toplu saat.
    """
    if h.get("tarih_kaynagi") == "toplama":
        return "t"
    if h["kaynak"] == "cnnturk" and h.get("ilk", "") < CNNTURK_SINIRI:
        return "c"
    if h["tarih"][11:19] == GECE_YARISI.get(dil, GECE_YARISI["en"]):
        return "y"
    if (h["kaynak"], h["tarih"]) in toplu:
        return "p"
    return None


def kaynak_saati(haberleri, dil, toplu):
    """Kaynağın bir olaydaki ilk haberi: (haber, None) ya da saati bilinemiyorsa (haber, sorun kodu).

    haberleri eskiden yeniye sıralıdır. Saati güvenilmez bir haber, güvenilir ilk haberden önce görünüyorsa
    kaynağın olayı ilk ne zaman verdiği bilinemez. CNN Türk'ün eski saatleri ileri kaydığı için her durumda öyle.
    """
    sorunlar = [(h, saat_sorunu(h, dil, toplu)) for h in haberleri]
    ilk = next((h for h, s in sorunlar if s is None), None)
    for h, s in sorunlar:
        if s and (ilk is None or h["tarih"] < ilk["tarih"] or s == "c"):
            return h, s
    return ilk, None


# ---------------------------------------------------------------- olaylar ve gecikmeler

class Olay:
    def __init__(self, kimlik, dil, uyeler, toplu, okuma):
        self.kimlik, self.dil, self.uyeler = kimlik, dil, uyeler
        gruplar = defaultdict(list)
        for h in uyeler:
            gruplar[h["kaynak"]].append(h)
        secilen = {k: kaynak_saati(liste, dil, toplu) for k, liste in gruplar.items()}
        zamanlar = {k: iso_oku(h["tarih"]) for k, (h, sorun) in secilen.items() if not sorun}
        self.bilinen = len(zamanlar)
        self.ilk = min(zamanlar.values(), default=None)
        self.satirlar = {}  # kaynak -> (haber, gecikme dk ya da None, durum kodu; "" medyana girer)
        for kaynak, (haber, sorun) in secilen.items():
            if sorun:
                self.satirlar[kaynak] = (haber, None, sorun)
                continue
            zaman = zamanlar[kaynak]
            kod = ""
            if zaman - self.ilk > timedelta(hours=GECIKME_SINIRI_SAAT):
                kod = "s"
            elif any(bas < zaman and bit > self.ilk for bas, bit in okuma.bosluk.get(kaynak, ())) and zaman > self.ilk:
                kod = "g"  # Aradaki okuma boşluğunda daha erken bir haberi kaçmış olabilir
            self.satirlar[kaynak] = (haber, round((zaman - self.ilk).total_seconds() / 60), kod)

    def baslik(self):
        return min((h for h, dk, _ in self.satirlar.values() if dk is not None), key=lambda h: (h["tarih"], h["id"]))["baslik"]


def olaylari_bul(haberler, kaynaklar, okuma, sinir):
    """(yayın saati bilinen en az 3 kaynaklı olaylar, spor/magazin vb. sayısı, saati yetmeyen sayısı)"""
    haric_sozlugu = Sozluk()
    toplu = toplu_saatler(haberler)
    gruplar = defaultdict(list)
    for h in haberler:
        if h.get("tur") != "kose" and kaynaklar[h["kaynak"]]["kapsam"] != "analiz":
            gruplar[h["grup"]].append(h)
    olaylar, haric, yetersiz = [], 0, 0
    for kimlik, uyeler in gruplar.items():
        if len({h["kaynak"] for h in uyeler}) < EN_AZ_KAYNAK:
            continue
        uyeler.sort(key=lambda h: (h["tarih"], h["id"]))
        dil = kaynaklar[uyeler[0]["kaynak"]]["dil"]
        if dil not in MATRIS or iso_oku(uyeler[0]["tarih"]) < sinir:
            continue
        if haric_sozlugu.haric_mi(uyeler, dil):
            haric += 1
            continue
        olay = Olay(kimlik, dil, uyeler, toplu, okuma)
        if olay.bilinen < EN_AZ_KAYNAK:
            yetersiz += 1
            continue
        olaylar.append(olay)
    return sorted(olaylar, key=lambda o: (o.ilk, o.kimlik)), haric, yetersiz


def gecikme_ozeti(gecikmeler):
    """[olay sayısı, medyan dk, ilk olduğu olay sayısı, alt çeyrek, üst çeyrek]"""
    ceyrek = statistics.quantiles(gecikmeler, n=4, method="inclusive") if len(gecikmeler) > 1 else gecikmeler * 3
    return [len(gecikmeler), round(statistics.median(gecikmeler)), sum(d == 0 for d in gecikmeler),
            round(ceyrek[0]), round(ceyrek[2])]


def gecikmeleri_topla(olaylar):
    """{kaynak: {kategori ya da "tum": gecikme_ozeti}}"""
    ham = defaultdict(lambda: defaultdict(list))
    for olay in olaylar:
        for kaynak, (_, dakika, kod) in olay.satirlar.items():
            if kod == "":
                for kategori in ["tum", *olay.kategoriler]:
                    ham[kaynak][kategori].append(dakika)
    return {k: {kat: gecikme_ozeti(liste) for kat, liste in alt.items()} for k, alt in ham.items()}


def listelenecek(olaylar):
    secilen = {}
    for dil, (genis, yeni) in MATRIS.items():
        dilde = [o for o in olaylar if o.dil == dil]
        for olay in (sorted(dilde, key=lambda o: (o.bilinen, o.ilk), reverse=True)[:genis]
                     + sorted(dilde, key=lambda o: o.ilk, reverse=True)[:yeni]):
            secilen[olay.kimlik] = olay
    return sorted(secilen.values(), key=lambda o: (o.bilinen, o.ilk, o.kimlik), reverse=True)


def olay_ciktisi(olay, olgun, yakinlar):
    satirlar = sorted(olay.satirlar.items(), key=lambda c: (c[1][1] is None, c[1][1] or 0, c[0]))
    return {"id": olay.kimlik, "dil": olay.dil, "zaman": iso(olay.ilk), "baslik": olay.baslik(),
            "kat": olay.kategoriler, "kaynak": olay.bilinen, "olgun": olgun,
            # [kaynak, gecikme dk, durum kodu, başlık, bağlantı, AA metnine çok yakın mı]
            "satirlar": [[k, dakika, kod, h["baslik"], h["link"], int(h["id"] in yakinlar)]
                         for k, (h, dakika, kod) in satirlar]}


# ---------------------------------------------------------------- ajans bağımlılığı

def metin_gramlari(h):
    """Başlık + özetin karakter 5-gramları (küçük harf, Türkçe harfler sadeleştirilmiş, noktalamasız)."""
    metin = " ".join(duz(k) for k in PARCA.findall(f"{h['baslik']} {h.get('ozet', '')}"))
    return frozenset(metin[i:i + GRAM] for i in range(len(metin) - GRAM + 1))


def jaccard(a, b):
    ortak_adet = len(a & b)
    return ortak_adet / (len(a) + len(b) - ortak_adet) if ortak_adet else 0.0


def ajans_haberleri(haberler):
    """{grup: [(zaman, gramlar, haber)]}"""
    sonuc = defaultdict(list)
    for h in haberler:
        if h["kaynak"] == AJANS and h.get("ozet") and h["tarih_kaynagi"] != "toplama":
            sonuc[h["grup"]].append((iso_oku(h["tarih"]), metin_gramlari(h), h))
    return sonuc


def en_yakin_ajans(h, ajans):
    """Aynı olayda ±12 saat içindeki en benzer AA haberi: (benzerlik, zaman, haber); yoksa None."""
    zaman, pencere = iso_oku(h["tarih"]), timedelta(hours=AJANS_PENCERE_SAAT)
    adaylar = [(z, g, a) for z, g, a in ajans.get(h["grup"], ()) if abs(zaman - z) <= pencere]
    if not adaylar:
        return None
    gramlar = metin_gramlari(h)
    return max(((jaccard(gramlar, g), z, a) for z, g, a in adaylar), key=lambda c: (c[0], c[2]["id"]))


def ajans_bagimliligi(haberler, kaynaklar, sinir):
    """(kaynak başına sayılar, AA metnine çok yakın haberlerin kimlikleri)"""
    ajans = ajans_haberleri(haberler)
    toplu = toplu_saatler(haberler)
    sayim, ciftler, yakinlar = defaultdict(Counter), defaultdict(list), set()
    for h in haberler:
        bilgi = kaynaklar[h["kaynak"]]
        if (h["kaynak"] == AJANS or bilgi["dil"] != "tr" or bilgi["kapsam"] == "analiz" or h.get("tur") == "kose"
                or h["tarih_kaynagi"] == "toplama" or h["tarih"] < iso(sinir)):
            continue
        s = sayim[h["kaynak"]]
        if not h.get("ozet"):  # Yalnız başlıkla karşılaştırma aynı eşiğe uymaz
            s["ozetsiz"] += 1
            continue
        s["haber"] += 1
        en = en_yakin_ajans(h, ajans)
        if not en:
            continue
        s["ortak"] += 1
        benzerlik, zaman, aa = en
        if benzerlik < AJANS_ESIK:
            continue
        s["yakin"] += 1
        yakinlar.add(h["id"])
        dakika = None
        if not (saat_sorunu(h, "tr", toplu) or saat_sorunu(aa, "tr", toplu)):
            dakika = round((iso_oku(h["tarih"]) - zaman).total_seconds() / 60)
        ciftler[h["kaynak"]].append((h, aa, benzerlik, dakika))

    satirlar = []
    for kimlik, bilgi in kaynaklar.items():
        s = sayim.get(kimlik)
        if not s:
            continue
        liste = sorted(ciftler[kimlik], key=lambda c: (c[0]["tarih"], c[0]["id"]), reverse=True)
        ornek = liste[:ORNEK - 1]
        if len(liste) >= ORNEK:  # Eşiğe en yakın örnek de gösterilir: sınırdaki eşleşme neye benziyor
            ornek.append(min(liste[ORNEK - 1:], key=lambda c: c[2]))
        farklar = [d for *_, d in liste if d is not None]
        satirlar.append({
            "id": kimlik, "ad": bilgi["ad"], "sahiplik": bilgi["sahiplik"], "kapsam": bilgi["kapsam"],
            "haber": s["haber"], "ortak": s["ortak"], "yakin": s["yakin"], "ozetsiz": s["ozetsiz"],
            "saatli": len(farklar), "aa_once": sum(d > 0 for d in farklar),
            "medyan_dk": round(statistics.median(farklar)) if farklar else None,
            # [başlık, bağlantı, AA başlığı, AA bağlantısı, benzerlik, AA'dan sonra geçen dk]
            "ornek": [[h["baslik"], h["link"], a["baslik"], a["link"], round(b, 2), d] for h, a, b, d in ornek],
        })
    return satirlar, yakinlar


# ---------------------------------------------------------------- sonuç

def uret(veri):
    kaynaklar = veri.kaynaklar
    okuma = Okuma(veri.calismalar(GUN + 2))
    sinir = max(veri.baslangic(GUN), iso_oku(BASLANGIC))
    haberler = canli_haberler(veri)

    olaylar, haric, yetersiz = olaylari_bul(haberler, kaynaklar, okuma, sinir) if okuma.son else ([], 0, 0)
    kategoriler = Kategoriler()
    for olay in olaylar:
        olay.kategoriler = kategoriler.olayin(olay.uyeler)
    olgun = {o.kimlik for o in olaylar if o.ilk + timedelta(hours=BEKLEME_SAAT) <= okuma.son}
    gecikmeler = gecikmeleri_topla([o for o in olaylar if o.kimlik in olgun])
    dislanan = Counter(kod for o in olaylar for _, _, kod in o.satirlar.values() if kod)

    ajans, yakinlar = ajans_bagimliligi(haberler, kaynaklar, sinir)
    sayilan = [h for h in haberler if h["tarih"] >= iso(sinir)]
    return {
        "pencere": {**veri.pencere(GUN, sayilan), "baslangic": iso(sinir)},
        "ayar": {
            "gun": GUN, "en_az_kaynak": EN_AZ_KAYNAK, "bekleme_saat": BEKLEME_SAAT,
            "gecikme_siniri_saat": GECIKME_SINIRI_SAAT, "en_az_ornek": EN_AZ_ORNEK, "az_veri": AZ_VERI,
        },
        "olay": {"toplam": len(olaylar), "olgun": len(olgun), "haric": haric, "yetersiz": yetersiz,
                 "dil": dict(Counter(o.dil for o in olaylar))},
        "dislanan": dict(dislanan),  # (olay, kaynak) sayısı, durum koduna göre
        "kategoriler": kategoriler.liste,
        "kaynaklar": [
            {"id": k, **{a: b[a] for a in ("ad", "sahiplik", "kapsam", "dil")}, "gecikme": gecikmeler.get(k, {})}
            for k, b in kaynaklar.items() if b["aktif"] and b["kapsam"] != "analiz" and b["dil"] in MATRIS
        ],
        "olaylar": [olay_ciktisi(o, o.kimlik in olgun, yakinlar) for o in listelenecek(olaylar)],
        "ajans": {
            "ayar": {"esik": AJANS_ESIK, "pencere_saat": AJANS_PENCERE_SAAT, "gram": GRAM,
                     "en_az_haber": AJANS_EN_AZ_HABER, "az_veri": AJANS_AZ_VERI},
            "aa_haber": sum(h["kaynak"] == AJANS for h in sayilan),
            "aa_bosluk_dk": round(sum((bit - max(bas, sinir)).total_seconds() / 60
                                      for bas, bit in okuma.bosluk.get(AJANS, ()) if bit > sinir)),
            "kaynaklar": ajans,
        },
    }
