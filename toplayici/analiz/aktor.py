"""Aktör görünürlüğü: sözlükteki partiler ve siyasetçiler başlık ve özetlerde ne sıklıkla anılıyor?

Sayılan şey anılmadır; anmanın olumlu, olumsuz ya da kimin ağzından olduğu ölçülmez. Birim haberdir: bir aktör bir
haberde kaç kez geçerse geçsin bir sayılır; başlıkta geçiyorsa "başlıkta", yalnız özette geçiyorsa "yalnız özette".
Pay, kaynağın o aktörü anan haberlerinin bütün haberlerine oranıdır. Sözlük ve belirsiz adların kuralları
sozlukler/aktorler.json başında yazar.
"""

import os
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from itertools import combinations

from analiz import cerceve, ortak
from analiz.gundem import EN_AZ_HABER, GRUPLAR, KIRILMA, OZET_KELIME
from gruplama import KELIME
from topla import TURKIYE, iso

SOZLUK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sozlukler", "aktorler.json")

GUN = 30              # Grafiklerdeki takvim günü (bugün dahil, Türkiye saati)
DONEMLER = (7, 30)    # Birlikte anılma listelerinin dönemleri (gün)
CIFT_SAYISI = 30      # Dönem başına listelenen aktör çifti
CIFT_EN_AZ = 3        # Listeye giren çiftin en az ortak haberi
ORNEK = 3             # Çift başına örnek başlık
KATMANLAR = ("kesin", "soyad", "zayif", "baska")
CIFT_DILLERI = (("tr", "Türkçe yayınlar"), ("en", "İngilizce yayınlar"))


# ---------------------------------------------------------------- eşleşme

class Kelime(cerceve.Kelime):
    __slots__ = ("tum",)

    def __init__(self, m, dil):
        super().__init__(m, dil)
        self.tum = m.group(1).isupper()


class Kaliplar(cerceve.Kaliplar):
    """cerceve.Kaliplar'a ek: "^" ile başlayan kelime metinde bütünüyle büyük harf olmalı (^TİP, "tip" değil)."""

    @staticmethod
    def _soz(soz, dil):
        return (*cerceve.Kaliplar._soz(soz.lstrip("^"), dil), soz.startswith("^"))

    @staticmethod
    def _uyar(kelime, soz):
        return cerceve.Kaliplar._uyar(kelime, soz[:4]) and (not soz[4] or kelime.tum)


class Aktorler:
    """Bir dilin bütün aktör kalıplarını bir başlık ve özette arar."""

    def __init__(self, aktorler, dil):
        self.dil = dil
        self.anlam = defaultdict(list)    # kalıp -> [(aktör sırası, katman)]; aynı kalıp birden çok aktöre ait olabilir
        baglam = defaultdict(list)        # kalıp -> [aktör sırası]
        for i, aktor in enumerate(aktorler):
            listeler = aktor.get(dil, {})
            for katman in KATMANLAR:
                for kalip in listeler.get(katman, []):
                    self.anlam[kalip].append((i, katman))
            for kalip in listeler.get("baglam", []):
                baglam[kalip].append(i)
        for kalip in [*self.anlam, *baglam]:
            # Kesme işareti yalnızca kelime sonunda anlamlıdır; ortadaysa kalıp hiç eşleşmez.
            if any(set("'’") & set(soz.rstrip("*'")) for soz in kalip.split()):
                raise ValueError(f"aktorler.json: kalıpta kelime ortasında kesme işareti: {kalip}")
        # Aynı yere uyan iki kalıptan ilk eklenen seçilir: kesme işareti isteyen ("Özel'") yalın olandan ("Özel") önce.
        self.kaliplar = Kaliplar({k: [k] for k in sorted(self.anlam, key=lambda k: not k.endswith("'"))}, dil)
        self.baglam_anlam = baglam
        self.baglam = Kaliplar({k: [k] for k in baglam}, dil)

    def _kelimeler(self, metin):
        return [Kelime(m, self.dil) for m in KELIME.finditer(metin)]

    def bul(self, baslik, ozet):
        """{aktör sırası: başlıkta mı geçiyor}"""
        metinler = [(m, self._kelimeler(m)) for m in (baslik, " ".join((ozet or "").split()[:OZET_KELIME]))]
        bulunan = {}  # aktör -> (başlıktaki katmanlar, özetteki katmanlar)
        for no, (metin, liste) in enumerate(metinler):
            for _, _, kalip in self.kaliplar.bul(metin, liste):
                for i, katman in self.anlam[kalip]:
                    bulunan.setdefault(i, (set(), set()))[no].add(katman)
        baglamli = None
        sonuc = {}
        for i, (baslikta, ozette) in bulunan.items():
            hepsi = baslikta | ozette
            gecerli = {"kesin"}
            if "kesin" in hepsi or "baska" not in hepsi:
                gecerli.add("soyad")
            if "kesin" in hepsi:
                gecerli.add("zayif")
            elif "zayif" in hepsi and "baska" not in hepsi:
                if baglamli is None:
                    baglamli = {j for metin, liste in metinler for _, _, k in self.baglam.bul(metin, liste)
                                for j in self.baglam_anlam[k]}
                if i in baglamli:
                    gecerli.add("zayif")
            if (baslikta | ozette) & gecerli:
                sonuc[i] = bool(baslikta & gecerli)
        return sonuc


def sozluk_oku():
    return ortak.json_oku(SOZLUK)


# ---------------------------------------------------------------- birlikte anılma

class Ciftler:
    def __init__(self):
        self.haber = 0
        self.tek = Counter()
        self.cift = Counter()
        self.kaynak = defaultdict(set)
        self.ornek = defaultdict(list)    # çift -> [(başlıkta anılan sayısı, tarih, haber)]

    def ekle(self, h, bulunan):
        self.haber += 1
        self.tek.update(bulunan.keys())
        for a, b in combinations(sorted(bulunan), 2):
            self.cift[a, b] += 1
            self.kaynak[a, b].add(h["kaynak"])
            self.ornek[a, b].append((bulunan[a] + bulunan[b], h["tarih"], h))

    def _ornekler(self, cift):
        secilen, kullanilan, basliklar = [], set(), set()
        for _, _, h in sorted(self.ornek[cift], key=lambda o: o[:2], reverse=True):
            if h["kaynak"] in kullanilan or h["baslik"] in basliklar:
                continue
            kullanilan.add(h["kaynak"])
            basliklar.add(h["baslik"])
            secilen.append({"kaynak": h["kaynak"], "baslik": h["baslik"], "link": h["link"]})
            if len(secilen) == ORNEK:
                break
        return secilen

    def liste(self, uygun):
        """En sık birlikte anılan çiftler; uygun(a, b) süzgecinden geçenler."""
        adaylar = sorted((c for c, n in self.cift.items() if n >= CIFT_EN_AZ and uygun(*c)),
                         key=lambda c: (-self.cift[c], -len(self.kaynak[c]), c))
        return [{"a": a, "b": b, "haber": self.cift[a, b], "a_haber": self.tek[a], "b_haber": self.tek[b],
                 "kaynak": len(self.kaynak[a, b]), "ornekler": self._ornekler((a, b))}
                for a, b in adaylar[:CIFT_SAYISI]]


# ---------------------------------------------------------------- çıktı

def uret(veri):
    sozluk = sozluk_oku()
    aktorler = sozluk["aktorler"]
    kisi_turu = {t["id"] for t in sozluk["turler"] if t["kisi"]}
    aramalar = {dil: Aktorler(aktorler, dil) for dil in ("tr", "en")}
    bugun = ortak.tr_gun(veri.simdi)
    gunler = [str(date.fromisoformat(bugun) - timedelta(days=geri)) for geri in range(GUN - 1, -1, -1)]

    ilk_gorulme = veri.arsiv_ozeti()["kaynak_ilk"]
    # Gündem analiziyle aynı kural: arşive girmeden önceki günler ve listesi genişletilen kaynakların eskisi sayılmaz.
    baslangic = {k: max(ilk_gorulme.get(k, "9999"), KIRILMA.get(k, "")) for k in veri.kaynaklar}

    haber, ozetli = Counter(), Counter()          # (kaynak, gün)
    anilan = defaultdict(dict)                    # (kaynak, gün) -> {aktör: [başlıkta, yalnız özette]}
    ciftler = {(dil, gun): Ciftler() for dil, _ in CIFT_DILLERI for gun in DONEMLER}
    haberler, eslesen = [], 0
    for h in veri.haberler(GUN + 1):
        bilgi = veri.kaynaklar.get(h["kaynak"])
        gun = ortak.tr_gun(h["tarih"])
        if not bilgi or not gunler[0] <= gun <= bugun or gun < baslangic[h["kaynak"]]:
            continue
        haberler.append(h)
        dil = "en" if bilgi["dil"] == "en" else "tr"
        bulunan = aramalar[dil].bul(h["baslik"], h.get("ozet"))
        anahtar = h["kaynak"], gun
        haber[anahtar] += 1
        ozetli[anahtar] += bool((h.get("ozet") or "").strip())
        eslesen += bool(bulunan)
        for i, baslikta in bulunan.items():
            anilan[anahtar].setdefault(i, [0, 0])[0 if baslikta else 1] += 1
        for donem in DONEMLER:
            if gun >= gunler[-donem]:
                ciftler[dil, donem].ekle(h, bulunan)

    kaynaklar = []
    for kimlik, bilgi in veri.kaynaklar.items():
        adet = [haber[kimlik, g] or None for g in gunler]
        if not any(adet):
            continue
        kaynaklar.append({
            "id": kimlik, **{a: bilgi[a] for a in ("ad", "sahiplik", "kapsam", "dil")},
            "baslangic": baslangic[kimlik],
            "haber": adet,
            "ozetli": [ozetli[kimlik, g] if n else None for g, n in zip(gunler, adet)],
            # Gün başına [aktör sırası, başlıkta, yalnız özette]; hiç anılmayan aktör yazılmaz.
            "anilan": [[[i, *s] for i, s in sorted(anilan.get((kimlik, g), {}).items())] if n else None
                       for g, n in zip(gunler, adet)],
        })

    def kisi_cifti(a, b):
        return aktorler[a]["tur"] in kisi_turu and aktorler[b]["tur"] in kisi_turu

    return {
        "pencere": {**veri.pencere(GUN, haberler),
                    "baslangic": iso(datetime.fromisoformat(gunler[0]).replace(tzinfo=TURKIYE))},
        "ayar": {"ozet_kelime": OZET_KELIME, "en_az_haber": EN_AZ_HABER, "cift_en_az": CIFT_EN_AZ,
                 "donemler": list(DONEMLER)},
        "turler": sozluk["turler"],
        "aktorler": [{a: k[a] for a in ("id", "ad", "tur")} for k in aktorler],
        "eslesen": eslesen,
        "gunler": gunler,
        "gruplar": [{"id": kimlik, "ad": ad, "kaynaklar": [k["id"] for k in kaynaklar if uyar(veri.kaynaklar[k["id"]])]}
                    for kimlik, ad, uyar in GRUPLAR],
        "kaynaklar": kaynaklar,
        "ciftler": [{"id": dil, "ad": ad, "donemler": {
            str(donem): {"haber": ciftler[dil, donem].haber, "tum": ciftler[dil, donem].liste(lambda a, b: True),
                         "kisi": ciftler[dil, donem].liste(kisi_cifti)}
            for donem in DONEMLER}} for dil, ad in CIFT_DILLERI],
    }
