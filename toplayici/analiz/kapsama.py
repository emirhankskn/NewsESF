"""Kapsama boşluğu: en az 3 kaynağın verdiği olaylar hangi kaynakların taranan listelerinde bulunamadı?

Olaylar canlı verinin gruplarıdır (ana sayfadaki "N kaynakta" ile aynı; yeniden gruplanmaz). "Bulunamadı"
temkinli kullanılır: sağlık kayıtlarına göre kaynak o sırada okunamıyorsa hücre "bilinmiyor" olur, kaynakta
gruba girmemiş benzer bir başlık varsa "benzer başlık" olur. Oranlar, kaynağın kendisi dışında en az 3 kaynağın
verdiği olaylardan hesaplanır; böylece kaynağın kendi haberi olayın örneğe girip girmeyeceğini etkilemez.
"""

import math
import os
import re
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from datetime import timedelta
from urllib.parse import urlsplit

from analiz import ortak
from analiz.gundem import SOZLUK as KONU_SOZLUGU, Arama, sadelestir
from gruplama import AYAR as GRUPLAMA, DURAK, KELIME, Derlem, duz, ic_carpim
from topla import SAAT_PAYI, iso, iso_oku

SOZLUK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sozlukler", "kapsama.json")

GUN = 6                 # Olayın ilk haberi en çok bu kadar gün önce (canlı veri 7 gün tutar; sınırdakiler eksik kalır)
BASLANGIC = "2026-12-03T02:50:00Z"  # Kaynak listeleri bugünkü halini aldı; öncesi karşılaştırılamaz
EN_AZ_KAYNAK = 3        # Olayı veren (kapsamı uyan) kaynak
BEKLEME_SAAT = 6        # Kaynak, ilk haberden en az bu kadar sonra okunmadan "bulunamadı" denmez
BOSLUK_ONCE_SAAT = 2    # İlk haberden bu kadar önce ...
BOSLUK_SONRA_SAAT = 24  # ... ile bu kadar sonrası arasına düşen olası boşluk hücreyi "bilinmiyor" yapar

# Benzer başlık (gruba girmemiş olası eşleşme)
YAKIN_ESIK = 0.25       # Haberle olaydaki bir haber arasında gruplama benzerliği (cezasız)
YAKIN_ONCE_SAAT = 12    # Aranan zaman aralığı: ilk haberden bu kadar önce ...
YAKIN_SONRA_SAAT = 48   # ... bu kadar sonra
YAKIN_ADAY = 4          # Kaynak başına ayrıntılı karşılaştırılan en fazla haber
YAKIN_ON_ESIK = 0.08    # Olayın ortalamasına bundan az benzeyen haber ayrıntılı karşılaştırılmaz
YAKIN_UYE = 12          # Olaydan karşılaştırmaya giren en fazla haber

AZ_VERI = 20            # Bundan az olaya dayanan oran "az veri" diye işaretlenir
EN_AZ_ORNEK = 5         # Bundan azında oran yazılmaz
MATRIS = {"tr": (120, 80), "en": (40, 20)}  # Matriste: en çok kaynakta yer alan ve en yeni olay sayısı
ANAHTAR_SAYISI = 5      # Elle doğrulama aramasındaki kelime


# ---------------------------------------------------------------- olaylar

class Sozluk:
    """Olayın konu başlıkları ve analiz dışı bırakılacak olaylar."""

    def __init__(self):
        ayar = ortak.json_oku(SOZLUK)
        konular = ortak.json_oku(KONU_SOZLUGU)["konular"]
        self.kategoriler = [{"id": k["id"], "ad": k["ad"]} for k in ayar["kategoriler"]]
        self.kategoriler.append({"id": "diger", "ad": "Diğer"})
        sira = {k["id"]: no for no, k in enumerate(konular)}
        self.uyelik = [(k["id"], {sira[kimlik] for kimlik in k["konular"]}) for k in ayar["kategoriler"]]
        self.konu = {dil: Arama(konular, dil) for dil in ("tr", "en")}
        self.haric = {dil: Arama([ayar["haric"]], dil) for dil in ("tr", "en")}
        self.haric_adres = re.compile(ayar["haric_adres"])

    def haric_mi(self, uyeler, dil):
        """Haberlerin en az yarısı spor, magazin ya da arama kalıbı içerik mi?"""
        arama = self.haric["en" if dil == "en" else "tr"]
        adet = sum(bool(self.haric_adres.search(h["link"]) or arama.bul(f" {sadelestir(h['baslik'])} "))
                   for h in uyeler)
        return adet * 2 >= len(uyeler)

    def olay_kategorileri(self, uyeler, dil):
        """Haberlerin en az yarısında geçen konuların kategorileri."""
        arama = self.konu["en" if dil == "en" else "tr"]
        sayim = Counter()
        for h in uyeler:
            sayim.update(arama.konular(h["baslik"], h.get("ozet")).keys())
        konular = {no for no, adet in sayim.items() if adet * 2 >= len(uyeler)}
        return [kimlik for kimlik, alt in self.uyelik if alt & konular] or ["diger"]


def kapsamda(bilgi, dil, kategoriler):
    """Kaynağın bu olayı vermesi kapsamına göre beklenir mi?"""
    kapsam = bilgi["kapsam"]
    if kapsam == "genel":
        return True
    if kapsam == "dunya":  # İngilizce olaylar dünya haberidir; yalnız savunma sanayisi olanlar hariç
        return "dis" in kategoriler or (dil != "tr" and "savunma" not in kategoriler)
    return kapsam in ("ekonomi", "savunma") and kapsam in kategoriler  # "analiz" yayınları olay haberi için beklenmez


class Olay:
    def __init__(self, kimlik, uyeler, dil):
        self.kimlik, self.dil = kimlik, dil
        self.uyeler = sorted(uyeler, key=lambda h: (h["tarih"], h["id"]))
        self.ilk = iso_oku(self.uyeler[0]["tarih"])
        self.haber = {}  # kaynak -> ilk haberi
        for h in self.uyeler:
            self.haber.setdefault(h["kaynak"], h)
        self.kategoriler, self.kapsayan, self.yakin = [], set(), {}


def olaylari_bul(haberler, kaynaklar, sozluk, sinir):
    """(analize giren olaylar, dışarıda bırakılan spor/magazin vb. olay sayısı)"""
    gruplar = defaultdict(list)
    for h in haberler:
        gruplar[h["grup"]].append(h)
    olaylar, haric = [], 0
    for kimlik, uyeler in gruplar.items():
        if len({h["kaynak"] for h in uyeler if kaynaklar[h["kaynak"]]["kapsam"] != "analiz"}) < EN_AZ_KAYNAK:
            continue
        olay = Olay(kimlik, uyeler, kaynaklar[uyeler[0]["kaynak"]]["dil"])
        if olay.ilk < sinir:
            continue
        if sozluk.haric_mi(olay.uyeler, olay.dil):
            haric += 1
            continue
        olay.kategoriler = sozluk.olay_kategorileri(olay.uyeler, olay.dil)
        olay.kapsayan = {k for k in olay.haber if kapsamda(kaynaklar[k], olay.dil, olay.kategoriler)}
        if len(olay.kapsayan) >= EN_AZ_KAYNAK:
            olaylar.append(olay)
    return sorted(olaylar, key=lambda o: (o.ilk, o.kimlik)), haric


# ---------------------------------------------------------------- kaynak o sırada okunabiliyor muydu?

class Okuma:
    """Sağlık kayıtlarından her kaynağın başarılı okumaları ve olası boşlukları."""

    def __init__(self, calismalar):
        self.basarili, self.bosluk = defaultdict(list), defaultdict(list)
        for c in calismalar:  # Eskiden yeniye
            zaman = iso_oku(c["zaman"])
            for kaynak, durum in c["kaynaklar"].items():
                if not durum.get("basarili"):
                    continue
                if durum.get("bosluk_dk") and self.basarili[kaynak]:
                    once = self.basarili[kaynak][-1]
                    self.bosluk[kaynak].append((once, once + timedelta(minutes=durum["bosluk_dk"])))
                self.basarili[kaynak].append(zaman)
        self.son = iso_oku(calismalar[-1]["zaman"]) if calismalar else None

    def baslangic(self, kaynak):
        okumalar = self.basarili.get(kaynak)
        return max(okumalar[0], iso_oku(BASLANGIC)) if okumalar else None

    def engel(self, kaynak, ilk):
        """"Bulunamadı" demeye engel olan durumun kodu; engel yoksa None.

        n: kaynak o sırada henüz taranmıyordu, e: henüz erken, o: o zamandan beri okunamadı, g: olası boşluk.
        """
        basla = self.baslangic(kaynak)
        if basla is None:
            return "o"
        if ilk < basla:
            return "n"
        gerekli = ilk + timedelta(hours=BEKLEME_SAAT)
        if self.son < gerekli:
            return "e"
        if self.basarili[kaynak][-1] < gerekli:
            return "o"
        alt, ust = ilk - timedelta(hours=BOSLUK_ONCE_SAAT), ilk + timedelta(hours=BOSLUK_SONRA_SAAT)
        if any(bas < ust and bit > alt for bas, bit in self.bosluk.get(kaynak, ())):
            return "g"
        return None


# ---------------------------------------------------------------- gruba girmemiş benzer başlıklar

class Benzerler:
    """Bir dilin haberleri arasında, olaya benzeyen ama grubuna girmemiş olanları arar."""

    def __init__(self, haberler):
        self.derlem = Derlem(haberler, GRUPLAMA)
        sirali = sorted(zip(self.derlem.haberler, haberler), key=lambda c: (c[0].zaman, c[0].kimlik))
        self.ozellik = [o for o, _ in sirali]
        self.haber = [h for _, h in sirali]
        self.zaman = [o.zaman for o in self.ozellik]
        self.sira = {o.kimlik: no for no, o in enumerate(self.ozellik)}
        sik = max(60, len(haberler) // 25)  # Çok haberde geçen kök aday aramada kullanılmaz
        self.dizin = defaultdict(list)      # kök -> haber sıraları (zaman sırasıyla)
        for no, o in enumerate(self.ozellik):
            for kok in o.kokler:
                if self.derlem.kok_df[kok] <= sik:
                    self.dizin[kok].append(no)
        self._vektor = {}

    def vektor(self, no):
        v = self._vektor.get(no)
        if v is None:
            v = self._vektor[no] = self.derlem.vektorler(self.ozellik[no])
        return v

    def ara(self, olay, aranan):
        """{kaynak: olaya en çok benzeyen haberi}; yalnızca "aranan" kaynaklar ve eşiği geçenler."""
        if not aranan:
            return {}
        uyeler = [self.sira[h["id"]] for h in olay.uyeler]
        ilk = olay.ilk.timestamp()
        bas = bisect_left(self.zaman, ilk - YAKIN_ONCE_SAAT * 3600)
        son = bisect_right(self.zaman, ilk + YAKIN_SONRA_SAAT * 3600)
        puan, ortak_kok = defaultdict(float), Counter()
        for kok in sorted(set().union(*(self.ozellik[no].baslik_kokleri for no in uyeler))):
            liste = self.dizin.get(kok)
            if not liste:
                continue
            for no in liste[bisect_left(liste, bas):bisect_left(liste, son)]:
                if self.haber[no]["kaynak"] in aranan:
                    ortak_kok[no] += 1
                    puan[no] += self.derlem.kok_idf[kok]
        adaylar = defaultdict(list)
        for no, adet in ortak_kok.items():
            if adet >= 2:
                adaylar[self.haber[no]["kaynak"]].append(no)

        toplam = [{}, {}]  # Olaydaki haber vektörlerinin toplamı: başlık, başlık + özet
        for uye in uyeler:
            for hedef, v in zip(toplam, self.vektor(uye)):
                for gram, x in v.items():
                    hedef[gram] = hedef.get(gram, 0.0) + x
        adim = max(1, math.ceil(len(uyeler) / YAKIN_UYE))
        secili = [self.vektor(uye) for uye in uyeler[::adim]]
        pay = GRUPLAMA["baslik_payi"]

        def benzer(v, diger):
            return pay * ic_carpim(v[0], diger[0]) + (1 - pay) * ic_carpim(v[1], diger[1])

        sonuc = {}
        for kaynak, liste in adaylar.items():
            en_iyi = YAKIN_ESIK
            for no in sorted(liste, key=lambda no: (-puan[no], no))[:YAKIN_ADAY]:
                v = self.vektor(no)
                if benzer(v, toplam) / len(uyeler) < YAKIN_ON_ESIK:
                    continue
                deger = max(benzer(v, uye) for uye in secili)
                if deger >= en_iyi:
                    sonuc[kaynak], en_iyi = self.haber[no], deger
        return sonuc


# ---------------------------------------------------------------- elle doğrulama

def basligi_ve_anahtari(olay, kok_idf):
    """Olayı en iyi anlatan başlık ve arama motorunda aranacak kelimeler."""
    sayim, bicimler = Counter(), defaultdict(Counter)
    basliklar = []
    for h in olay.uyeler:
        kokler = {}
        for m in KELIME.finditer(h["baslik"]):
            sade = duz(m.group(1))
            if sade not in DURAK and len(sade) > 2 and not sade.isdigit():  # "30,08" parçalanır; sayı aranmaz
                kokler.setdefault(sade[:5], m.group(1))
        for kok, ham in kokler.items():
            sayim[kok] += 1
            bicimler[kok][ham] += 1
        basliklar.append((h["baslik"], kokler))
    n = len(olay.uyeler)
    sik = [k for k, adet in sayim.items() if adet >= max(2, math.ceil(n * 0.3))] or list(sayim)
    secilen = sorted(sik, key=lambda k: (-sayim[k] / n * kok_idf.get(k, 1.0), k))[:ANAHTAR_SAYISI]
    # Anahtar kelimelerin çoğunu içeren, tamamı büyük harf olmayan, kısa başlık
    baslik, kokler = max(basliklar, key=lambda b: (sum(k in b[1] for k in secilen), not b[0].isupper(), -len(b[0])))
    sira = list(kokler)
    secilen.sort(key=lambda k: sira.index(k) if k in kokler else len(sira))
    kelimeler = [kokler.get(k) or max(bicimler[k], key=lambda ham: (not ham.isupper(), bicimler[k][ham], ham))
                 for k in secilen]
    return baslik, " ".join(kelimeler)


def arama_alani(site):
    """"site:" aramasında kullanılacak adres. BBC ve DW'de dil bölümü yolun ilk parçasıdır."""
    parca = urlsplit(site)
    alan = parca.netloc.removeprefix("www.")
    bolum = parca.path.strip("/").split("/")[0]
    return f"{alan}/{bolum}" if bolum and alan in ("bbc.com", "dw.com") else alan


# ---------------------------------------------------------------- sonuç

def oranlari_say(olaylar, sutunlar, kaynaklar, okuma):
    """{kaynak: {kategori ya da "tum": [verdi, benzer başlık, bulunamadı, bilinmiyor]}}"""
    sonuc = defaultdict(lambda: defaultdict(lambda: [0, 0, 0, 0]))
    for olay in olaylar:
        for kaynak in sutunlar[olay.dil]:
            if (not kapsamda(kaynaklar[kaynak], olay.dil, olay.kategoriler)
                    or len(olay.kapsayan - {kaynak}) < EN_AZ_KAYNAK):
                continue
            if okuma.engel(kaynak, olay.ilk):
                yer = 3
            else:
                yer = 0 if kaynak in olay.haber else 1 if kaynak in olay.yakin else 2
            for kategori in ["tum", *olay.kategoriler]:
                sonuc[kaynak][kategori][yer] += 1
    return sonuc


def matris_olaylari(olaylar):
    """Her dilde en çok kaynakta yer alanlar ve en yeniler (sayfa küçük kalsın)."""
    secilen = {}
    for dil, (genis, yeni) in MATRIS.items():
        dilde = [o for o in olaylar if o.dil == dil]
        for olay in (sorted(dilde, key=lambda o: (len(o.kapsayan), o.ilk), reverse=True)[:genis]
                     + sorted(dilde, key=lambda o: o.ilk, reverse=True)[:yeni]):
            secilen[olay.kimlik] = olay
    return sorted(secilen.values(), key=lambda o: (len(o.kapsayan), o.ilk, o.kimlik), reverse=True)


def olay_ciktisi(olay, sutunlar, kaynaklar, okuma, kok_idf):
    durum, haber = [], {}
    for kaynak in sutunlar[olay.dil]:
        if kaynak in olay.haber:
            kod, h = "v", olay.haber[kaynak]
        elif not kapsamda(kaynaklar[kaynak], olay.dil, olay.kategoriler):
            kod, h = "k", None
        elif kaynak in olay.yakin:
            kod, h = "y", olay.yakin[kaynak]
        else:
            kod, h = okuma.engel(kaynak, olay.ilk) or "b", None
        durum.append(kod)
        if h:
            haber[kaynak] = [h["baslik"], h["link"]]
    baslik, anahtar = basligi_ve_anahtari(olay, kok_idf)
    return {"id": olay.kimlik, "dil": olay.dil, "zaman": iso(olay.ilk), "baslik": baslik, "anahtar": anahtar,
            "kat": olay.kategoriler, "kaynak": len(olay.kapsayan), "durum": "".join(durum), "haber": haber}


def canli_haberler(veri):
    """Grup kimliği yazılmış canlı haberler (topla.py her çalışmada gruplar); yoksa arşivden yeniden gruplanır."""
    haberler = veri.canli.get("haberler") or []
    if not haberler or "grup" not in haberler[0]:
        haberler = veri.gruplu(GUN + 1)
    ust = iso(veri.simdi + SAAT_PAYI)
    return [h for h in haberler if h["kaynak"] in veri.kaynaklar and h["tarih"] <= ust]


def uret(veri):
    kaynaklar = veri.kaynaklar
    sozluk = Sozluk()
    okuma = Okuma(veri.calismalar(GUN + 2))
    sinir = max(veri.baslangic(GUN), iso_oku(BASLANGIC))
    haberler = canli_haberler(veri)

    olaylar, haric = olaylari_bul(haberler, kaynaklar, sozluk, sinir) if okuma.son else ([], 0)
    sutunlar = {dil: [k for k, b in kaynaklar.items() if b["dil"] == dil and b["aktif"] and b["kapsam"] != "analiz"]
                for dil in MATRIS}
    olaylar = [o for o in olaylar if o.dil in sutunlar]

    kok_idf = {}
    for dil in sutunlar:
        dilde = [o for o in olaylar if o.dil == dil]
        if not dilde:
            continue
        alt = iso(dilde[0].ilk - timedelta(hours=YAKIN_ONCE_SAAT))
        benzerler = Benzerler([h for h in haberler if h["tarih"] >= alt and kaynaklar[h["kaynak"]]["dil"] == dil])
        kok_idf[dil] = benzerler.derlem.kok_idf
        for olay in dilde:
            olay.yakin = benzerler.ara(olay, {k for k in sutunlar[dil] if k not in olay.haber
                                              and kapsamda(kaynaklar[k], dil, olay.kategoriler)})

    oranlar = oranlari_say(olaylar, sutunlar, kaynaklar, okuma)
    olgun = [o for o in olaylar if o.ilk + timedelta(hours=BEKLEME_SAAT) <= okuma.son]
    sayilan = [h for h in haberler if iso_oku(h["tarih"]) >= sinir]
    hacim = Counter(h["kaynak"] for h in sayilan)  # Oranları okurken: az yayımlayan kaynak daha çok olayda bulunamaz

    return {
        "pencere": {**veri.pencere(GUN, sayilan), "baslangic": iso(sinir)},
        "ayar": {
            "gun": GUN, "en_az_kaynak": EN_AZ_KAYNAK, "bekleme_saat": BEKLEME_SAAT,
            "bosluk_once_saat": BOSLUK_ONCE_SAAT, "bosluk_sonra_saat": BOSLUK_SONRA_SAAT,
            "yakin_esik": YAKIN_ESIK, "az_veri": AZ_VERI, "en_az_ornek": EN_AZ_ORNEK,
        },
        "olay": {"toplam": len(olaylar), "olgun": len(olgun), "haric": haric,
                 "dil": dict(Counter(o.dil for o in olaylar))},
        "kategoriler": sozluk.kategoriler,
        "kaynaklar": [
            {"id": k, "ad": b["ad"], "alan": arama_alani(b["site"]),
             **{a: b[a] for a in ("sahiplik", "kapsam", "dil")},
             "haber": hacim[k], "oran": oranlar.get(k, {})}
            for k, b in kaynaklar.items() if k in sutunlar.get(b["dil"], ())
        ],
        "sutunlar": sutunlar,  # Olayların "durum" harfleri bu sıradadır
        "olaylar": [olay_ciktisi(o, sutunlar, kaynaklar, okuma, kok_idf[o.dil]) for o in matris_olaylari(olaylar)],
    }
