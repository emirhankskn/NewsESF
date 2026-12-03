"""Gündem takibi: konu sözlüğüne göre gün x kaynak x konu sayımı, öne çıkan ve düşük payda kalan konular.

Ham sayı yerine pay kullanılır (kaynağın o günkü haberlerinin ne kadarı konuya giriyor). Grup payı, kaynak
paylarının düz ortalamasıdır; çok haber yayımlayan kaynak ortalamayı tek başına belirlemez. Bir haber birden
çok konuya girebilir ya da hiçbirine girmeyebilir.
"""

import os
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from math import sqrt
from statistics import mean, stdev

from analiz import ortak
from topla import TURKIYE, iso

SOZLUK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sozlukler", "konular.json")

GUN = 30              # Grafiklerdeki takvim günü (bugün dahil, Türkiye saati)
SECILEBILIR = 7       # Öne çıkan / düşük kalan listesi üretilen son gün sayısı
TABAN_GUN = 14        # Karşılaştırma tabanı: önceki 14 takvim günü
EN_AZ_TABAN = 5       # Tabanda verisi olması gereken en az gün
EN_AZ_HABER = 15      # Kaynağın payı, o gün en az bu kadar haberi varsa hesaba girer
EN_AZ_KAYNAK = 3      # Grup payı için gereken en az kaynak
OZET_KELIME = 40      # Özetin yalnızca ilk bu kadar kelimesine bakılır
OZET_ESIK = 2         # Başlıkta yoksa özette en az bu kadar ayrı yerde eşleşmeli

# Öne çıktı
Z_ESIK = 2.0
EN_AZ_KONU = 5        # Konuda o gün en az haber
SAPMA_TABANI = 0.005  # Durgun konularda z şişmesin: standart sapma en az 0,5 puan sayılır

# Düşük payda kalan ("gömülen")
DUSUK_EN_AZ_HABER = 30   # Değerlendirilen kaynağın o günkü haberi
DUSUK_EN_AZ_DIGER = 5    # Karşılaştırılan diğer kaynak
DUSUK_GENEL_PAY = 0.05   # Konu diğer kaynaklarda en az bu paydaysa "yüksek"
DUSUK_ORAN = 0.5         # Kaynağın payı diğerlerinin en çok yarısı
DUSUK_Z = -2.0           # Ve binom yaklaşımıyla en az 2 standart hata altında

# Listeleri sonradan genişletilen kaynaklar (önce yalnızca dünya bölümleri okunuyordu): bu günden öncesi
# diğer günlerle karşılaştırılamadığı için sayılmaz.
KIRILMA = {"trthaber": "2026-12-03", "hurriyet": "2026-12-03", "cnnturk": "2026-12-03"}

GRUPLAR = [
    ("tr-genel", "Türkçe genel yayınlar", lambda k: k["dil"] == "tr" and k["kapsam"] == "genel"),
    ("en", "İngilizce yayınlar", lambda k: k["dil"] == "en"),
]
DUSUK_GRUP = "tr-genel"  # Kapsamları benzeşmeyen kaynaklarda "düşük kaldı" karşılaştırması anlamlı değil


# ---------------------------------------------------------------- eşleşme (kurallar site/uygulama.js ile aynı)

def sadelestir(metin):
    metin = (metin or "").replace("İ", "i").replace("I", "ı").lower().replace("ı", "i")
    metin = re.sub("[̀-ͯ]", "", unicodedata.normalize("NFKD", metin))
    return re.sub("[^a-z0-9]+", " ", metin).strip()


def kelime_derle(ham):
    """Sözlük kelimesi -> (sadeleşmiş biçim, tam eşleşme mi). Boşsa None."""
    metin = ham.strip()
    tirnak = re.match("^[\"“”'‘’](.+)[\"“”'‘’]$", metin)
    if tirnak:
        metin = tirnak[1]
    sade = sadelestir(metin)
    if not sade:
        return None
    kisaltma = (len(sade) <= 3 and " " not in sade and any(c.isupper() for c in metin)
                and metin == metin.replace("i", "İ").upper())
    return sade, bool(tirnak) or kisaltma


class Arama:
    """Bir dilin bütün konu kelimelerini metinde tek geçişte arar. Kelimeler kelime başından eşleşir."""

    def __init__(self, konular, dil):
        self.tam, self.onek, self.coklu = defaultdict(set), defaultdict(set), defaultdict(list)
        for no, konu in enumerate(konular):
            for sade, tam in filter(None, map(kelime_derle, konu.get(dil, []))):
                sozler = sade.split()
                if len(sozler) > 1:  # İlk kelime aynen, sonrası metinde o yerden itibaren aranır
                    self.coklu[sozler[0]].append((f" {sade} " if tam else f" {sade}", no))
                else:
                    (self.tam if tam else self.onek)[sade].add(no)
        self.boylar = sorted({len(s) for s in self.onek})
        # "cikar" ifadeleri konuya göre, hangi dilde olursa olsun silinir.
        self.cikar = [[f" {s}" for s in map(sadelestir, konu.get("cikar", [])) if s] for konu in konular]
        self._soz = {}

    def _tek(self, soz):
        konular = self._soz.get(soz)
        if konular is None:
            bulunan = set(self.tam.get(soz, ()))
            for boy in self.boylar:
                if boy > len(soz):
                    break
                bulunan |= self.onek.get(soz[:boy], set())
            konular = self._soz[soz] = tuple(bulunan)
        return konular

    def bul(self, metin):
        """{konu sırası: eşleşmelerin başladığı yerler}; metin sadelestir() çıktısı, iki yanında boşlukla."""
        bulunan = defaultdict(set)
        yer = 0
        for soz in metin.split():
            for no in self._tek(soz):
                bulunan[no].add(yer)
            for aranan, no in self.coklu.get(soz, ()):
                if metin.startswith(aranan, yer):
                    bulunan[no].add(yer)
            yer += len(soz) + 1
        return bulunan

    def konular(self, baslik, ozet):
        """Haberin konuları: {konu sırası: başlıkta mı geçiyor}."""
        metinler = [f" {sadelestir(baslik)} ", f" {sadelestir(' '.join((ozet or '').split()[:OZET_KELIME]))} "]
        eslesme = [self.bul(m) for m in metinler]
        sonuc = {}
        for no in eslesme[0].keys() | eslesme[1].keys():
            yerler = []
            for metin, bulunan in zip(metinler, eslesme):
                temiz = metin
                for ifade in self.cikar[no]:
                    if ifade in temiz:
                        temiz = temiz.replace(ifade, " ")
                if temiz != metin:
                    bulunan = self.bul(f" {' '.join(temiz.split())} ")
                yerler.append(len(bulunan.get(no, ())))
            if yerler[0] or yerler[1] >= OZET_ESIK:
                sonuc[no] = bool(yerler[0])
        return sonuc


# ---------------------------------------------------------------- sayım ve karşılaştırma

class Sayim:
    def __init__(self, konu_sayisi):
        self.konu_sayisi = konu_sayisi
        self.haber = Counter()                  # (kaynak, gün) -> haber
        self.konu = defaultdict(Counter)        # (kaynak, gün) -> {konu sırası: haber}

    def pay(self, kaynak, gun, no):
        return self.konu[kaynak, gun][no] / self.haber[kaynak, gun]

    def yeterli(self, kaynaklar, gun, en_az=EN_AZ_HABER):
        return [k for k in kaynaklar if self.haber[k, gun] >= en_az]

    def grup(self, kaynaklar, gun, en_az_kaynak=EN_AZ_KAYNAK):
        """Yeterli haberi olan kaynakların ortalama payları; kaynak azsa None."""
        uygun = self.yeterli(kaynaklar, gun)
        if len(uygun) < en_az_kaynak:
            return None
        return [mean(self.pay(k, gun, no) for k in uygun) for no in range(self.konu_sayisi)]


def onceki_gunler(gun):
    return [str(date.fromisoformat(gun) - timedelta(days=geri)) for geri in range(TABAN_GUN, 0, -1)]


def one_cikanlar(sayim, kaynaklar, gun):
    """Konunun grup payı önceki günlere göre belirgin yüksek mi?

    Kaynak bileşimi değişince pay kaymasın diye yalnızca hem o gün hem tabanın en az EN_AZ_TABAN gününde
    yeterli haberi olan kaynaklar sayılır.
    """
    onceki = onceki_gunler(gun)
    panel = [k for k in sayim.yeterli(kaynaklar, gun)
             if sum(sayim.haber[k, g] >= EN_AZ_HABER for g in onceki) >= EN_AZ_TABAN]
    en_az = max(EN_AZ_KAYNAK, (len(panel) + 1) // 2)  # Taban gününde panelin en az yarısı bulunmalı
    taban = [p for p in (sayim.grup(panel, g, en_az) for g in onceki) if p]
    sonuc = {"kaynak": len(panel), "haber": sum(sayim.haber[k, gun] for k in panel), "taban_gun": len(taban),
             "panel": panel, "liste": None}
    bugun = sayim.grup(panel, gun)
    if bugun is None or len(taban) < EN_AZ_TABAN:
        return sonuc
    sonuc["liste"] = []
    for no, pay in enumerate(bugun):
        gecmis = [p[no] for p in taban]
        ortalama = mean(gecmis)
        z = (pay - ortalama) / max(stdev(gecmis), SAPMA_TABANI)
        adet = sum(sayim.konu[k, gun][no] for k in panel)
        if z >= Z_ESIK and adet >= EN_AZ_KONU:
            sonuc["liste"].append({"konu": no, "pay": round(pay, 4), "ortalama": round(ortalama, 4),
                                   "z": round(z, 1), "haber": adet})
    sonuc["liste"].sort(key=lambda o: -o["z"])
    return sonuc


def dusuk_kalanlar(sayim, kaynaklar, gun):
    """Diğer kaynaklarda yüksek paydaki bir konunun payı belirgin düşük kalan kaynaklar."""
    sonuc = []
    onceki = onceki_gunler(gun)
    for kaynak in sayim.yeterli(kaynaklar, gun, DUSUK_EN_AZ_HABER):
        digerleri = [k for k in sayim.yeterli(kaynaklar, gun) if k != kaynak]
        if len(digerleri) < DUSUK_EN_AZ_DIGER:
            continue
        n = sayim.haber[kaynak, gun]
        gecmis = [g for g in onceki if sayim.haber[kaynak, g] >= EN_AZ_HABER]
        for no, genel in enumerate(sayim.grup(digerleri, gun)):
            pay = sayim.pay(kaynak, gun, no)
            if genel < DUSUK_GENEL_PAY or pay > genel * DUSUK_ORAN:
                continue
            z = (pay - genel) / sqrt(genel * (1 - genel) / n)
            if z > DUSUK_Z:
                continue
            olagan = mean(sayim.pay(kaynak, g, no) for g in gecmis) if len(gecmis) >= EN_AZ_TABAN else None
            sonuc.append({"konu": no, "kaynak": kaynak, "pay": round(pay, 4), "genel": round(genel, 4),
                          "olagan": None if olagan is None else round(olagan, 4), "z": round(z, 1),
                          "adet": sayim.konu[kaynak, gun][no], "haber": n})
    return sorted(sonuc, key=lambda d: d["z"])


def ornekler(adaylar, panel, en_fazla=3):
    """Elle bakmak için konudan örnek haberler: başlıkta geçenler ve yeniler önce, her kaynaktan bir tane."""
    secilen, kullanilan = [], set()
    for _, _, h in sorted(adaylar, key=lambda a: (a[0], a[1]), reverse=True):
        if h["kaynak"] in panel and h["kaynak"] not in kullanilan:
            kullanilan.add(h["kaynak"])
            secilen.append({"kaynak": h["kaynak"], "baslik": h["baslik"], "link": h["link"]})
            if len(secilen) == en_fazla:
                break
    return secilen


def uret(veri):
    konular = ortak.json_oku(SOZLUK)["konular"]
    aramalar = {dil: Arama(konular, dil) for dil in ("tr", "en")}
    bugun = ortak.tr_gun(veri.simdi)
    gunler = [str(date.fromisoformat(bugun) - timedelta(days=geri)) for geri in range(GUN - 1, -1, -1)]
    secilebilir = gunler[-SECILEBILIR:]

    ilk_gorulme = veri.arsiv_ozeti()["kaynak_ilk"]
    # Kaynağın sayıldığı ilk gün: arşive girmeden önceki günlerden yalnızca listede kalan eski haberler vardır.
    baslangic = {k: max(ilk_gorulme.get(k, "9999"), KIRILMA.get(k, "")) for k in veri.kaynaklar}

    sayim = Sayim(len(konular))
    adaylar = defaultdict(list)  # (gün, konu) -> [(başlıkta mı, tarih, haber)]
    haberler, eslesen = [], 0
    for h in veri.haberler(GUN + 1):
        bilgi = veri.kaynaklar.get(h["kaynak"])
        gun = ortak.tr_gun(h["tarih"])
        if not bilgi or not gunler[0] <= gun <= bugun or gun < baslangic[h["kaynak"]]:
            continue
        haberler.append(h)
        bulunan = aramalar["en" if bilgi["dil"] == "en" else "tr"].konular(h["baslik"], h.get("ozet"))
        eslesen += bool(bulunan)
        sayim.haber[h["kaynak"], gun] += 1
        for no, baslikta in bulunan.items():
            sayim.konu[h["kaynak"], gun][no] += 1
            if gun in secilebilir:
                adaylar[gun, no].append((baslikta, h["tarih"], h))

    verili = {gun for _, gun in sayim.haber}
    gruplar = {kimlik: [k for k, b in veri.kaynaklar.items() if uyar(b)] for kimlik, _, uyar in GRUPLAR}

    grup_cikti = []
    for kimlik, ad, _ in GRUPLAR:
        paylar = [sayim.grup(gruplar[kimlik], g) for g in gunler]
        uygunlar = [sayim.yeterli(gruplar[kimlik], g) for g in gunler]
        grup_cikti.append({
            "id": kimlik, "ad": ad, "kaynaklar": gruplar[kimlik],
            "pay": [p and [round(x, 4) for x in p] for p in paylar],
            "kaynak": [len(u) for u in uygunlar],
            "haber": [sum(sayim.haber[k, g] for k in u) for g, u in zip(gunler, uygunlar)],
        })

    gunluk = []
    for gun in secilebilir:
        if gun not in verili:
            continue
        sonuclar = {}
        for kimlik, _, _ in GRUPLAR:
            sonuc = one_cikanlar(sayim, gruplar[kimlik], gun)
            panel = set(sonuc.pop("panel"))
            for o in sonuc["liste"] or []:
                o["ornekler"] = ornekler(adaylar[gun, o["konu"]], panel)
            sonuclar[kimlik] = sonuc
        gunluk.append({
            "gun": gun, "tamam": gun < bugun, "gruplar": sonuclar,
            "dusuk": dusuk_kalanlar(sayim, gruplar[DUSUK_GRUP], gun),
            "dusuk_degerlendirilen": len(sayim.yeterli(gruplar[DUSUK_GRUP], gun, DUSUK_EN_AZ_HABER)),
        })

    kaynaklar = []
    for kimlik, bilgi in veri.kaynaklar.items():
        adet = [sayim.haber[kimlik, g] or None for g in gunler]
        if not any(adet):
            continue
        kaynaklar.append({
            "id": kimlik, **{a: bilgi[a] for a in ("ad", "sahiplik", "kapsam", "dil")},
            "baslangic": baslangic[kimlik], "kirilma": KIRILMA.get(kimlik),
            "haber": adet,
            "konu": [[sayim.konu[kimlik, g][no] for no in range(len(konular))] if n else None
                     for g, n in zip(gunler, adet)],
        })

    return {
        "pencere": {**veri.pencere(GUN, haberler),
                    "baslangic": iso(datetime.fromisoformat(gunler[0]).replace(tzinfo=TURKIYE))},
        "ayar": {
            "taban_gun": TABAN_GUN, "en_az_taban": EN_AZ_TABAN, "en_az_haber": EN_AZ_HABER,
            "ozet_kelime": OZET_KELIME, "z_esik": Z_ESIK, "en_az_konu": EN_AZ_KONU,
            "dusuk_en_az_haber": DUSUK_EN_AZ_HABER, "dusuk_genel_pay": DUSUK_GENEL_PAY, "dusuk_oran": DUSUK_ORAN,
        },
        "konular": [{a: k[a] for a in ("id", "ad", "cap")} for k in konular],
        "eslesen": eslesen,
        "gunler": gunler,
        "gruplar": grup_cikti,
        "gunluk": gunluk,
        "kaynaklar": kaynaklar,
    }
