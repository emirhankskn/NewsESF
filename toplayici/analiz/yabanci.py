"""Türk ve yabancı basın: Türkçe ve İngilizce olaylar çok dilli cümle gömmesiyle eşleştirilir (günde bir kez).

Olaylar canlı verinin gruplarıdır; ana akıştaki gruplama değişmez, eşleşmeler yalnızca bu analizin dosyasındadır
("eslesmeler": [İngilizce grup, Türkçe grup, benzerlik]). Bir olayın vektörü ilk haberlerinin (başlık + özetin
başı) vektörlerinin ortalamasıdır. Benzerlik ORTAK_ESIK ve üzeriyse "ortak olay"; OLASI_ESIK altındaysa karşı
dilde "bulunamadı"; aradakiler belirsizdir ve iki listeye de girmez.

Süre için her Türkçe olay modele sokulmaz: yalnız yakın zamandaki bir İngilizce olayla ortak bir ad (yer, kişi,
özel isim, sayı) taşıyanlar ve uluslararası görünen çok kaynaklı olaylar. "Bulunamadı" demeden önce tek tek
haberlere de bakılır (büyük bir grubun içindeki haber, olay vektöründe kaybolabilir): Türkçe olaylar bütün
İngilizce haberlerle, İngilizce Türkiye haberleri ise ortak ad taşıyan Türkçe haberlerle ve başlığı yakın çok
kaynaklı olaylarla.

Ölçüm: python test/yabanci_olc.py (etiketli çiftler: test/yabanci_ciftleri.jsonl; sonuç: test/SONUC.md)
"""

import math
import os
import re
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from analiz import _gomme, aktor, ortak
from analiz.kapsama import BASLANGIC, Sozluk as KapsamaSozlugu, canli_haberler
from gruplama import DURAK, KELIME, buyuk_harf_orani, duz, parcala, sayilar
from topla import iso, iso_oku, log

GUNLUK = True

SOZLUK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sozlukler", "yabanci.json")

GUN = 3                 # Listelenen olayın ilk haberi en çok bu kadar gün önce
EN_AZ_GUN = 1.5         # İş yükü sınırı aşılırsa pencere en çok buraya kadar daraltılır
BEKLEME_SAAT = 12       # Karşı dilin yayınlarına bu kadar süre tanınmadan "bulunamadı" denmez
ARALIK_SAAT = 36        # Eşleşen iki olayın zaman aralıkları arasında en çok bu kadar boşluk olabilir
UYE = 3                 # Olayın vektörüne giren ilk haber sayısı
OZET_KELIME = 30        # Özetin modele ve ad aramaya giren ilk kelimeleri
BELIRLEYICI_UYE = 8     # "Türkiye haberi mi, uluslararası mı" kararına bakılan ilk haber sayısı
MAKALE_ADLI = 150       # İngilizce Türkiye haberi için tek tek bakılan, ortak adlı en fazla Türkçe haber
MAKALE_BASLIK = 20      # ... yine bulunamazsa başlığı en yakın, çok kaynaklı en fazla Türkçe olay
ORTAK_AD = 2            # Sözlük dışı bu kadar ortak adı olan Türkçe haber varsa "bulunamadı" denmez

# Eşikler test/yabanci_ciftleri.jsonl üzerinde seçildi; değiştirirseniz ölçümü yeniden çalıştırın.
ORTAK_ESIK = 0.68
OLASI_ESIK = 0.52
IKINCI_ESIK = 0.40      # İlk haberi bir İngilizce olaya bu kadar benzeyen Türkçe olayın diğer haberleri de gömülür
KUME_PAYI = 0.07        # Bir ortak olaya sonradan katılan eşleşme, açılış benzerliğinin en çok bu kadar altında olabilir

TURKIYE_GUN = 6         # İngilizce Türkiye haberleri seyrek olduğu için daha uzun pencerede bakılır

EN_AZ_TR_KAYNAK = 3     # "Yalnız Türkçe yayınlarda" listesi için Türkiye merkezli kaynak sayısı
EN_FAZLA_GOMME = 5000   # Planlanan metin bundan çoksa pencere daraltılır
SURE_SINIRI = 150       # Modül bu süreyi (sn) aşarsa gömme bırakılır, yarım sonuç yazılır, listeler boş kalır

LISTE_ORTAK = 150
LISTE_YALNIZ = 80
ADAY_SAYISI = 5         # Eşleme dosyasında İngilizce olay başına en fazla Türkçe olay
BASLIK_EN, BASLIK_TR = 8, 14   # Listelenen olayda dil başına en fazla kaynak başlığı

GORUS_ADRESI = re.compile(r"/(opinion|opinions|commentisfree)/")
DUNYA_ADRESI = re.compile(r"/(dunya|dis-haberler|world)(/|-haberleri)", re.I)
TURKCE_HARF = re.compile("[çğışöüÇĞİŞÖÜ]")
INGILIZCE_SIK = frozenset("the of and to in is on for with has have are was after over its from as at by not".split())
TURK_AKTOR = frozenset(("parti", "genelbaskan", "yurutme", "buyuksehir"))


def ingilizce_mi(h):
    """Türkçe kaynağın İngilizce haberi mi? (BirGün'ün beslemesinde İngilizce bölümün yazıları da var.)"""
    metin = f"{h['baslik']} {h.get('ozet', '')}"
    return (not TURKCE_HARF.search(metin)
            and sum(k in INGILIZCE_SIK for k in re.findall("[a-z]+", metin.lower())) >= 3)


def yabanci_kurum(bilgi):
    return bilgi["sahiplik"].startswith("yabanci")


def kisa_ozet(h):
    return " ".join(h.get("ozet", "").split()[:OZET_KELIME])


def model_metni(h):
    ozet = kisa_ozet(h)
    return f"{h['baslik']}. {ozet}" if ozet else h["baslik"]


# ---------------------------------------------------------------- adlar

class Adlar:
    """Bir dilin haberlerindeki yer, kişi, özel isim ve sayılar. Türkçe ve İngilizce haberde aynı biçimde
    çıkabilen anahtarlar ("y:iran", "a:trump", "o:epste", "s:220")."""

    def __init__(self, sozluk, aktorler, dil, haberler):
        self.dil = dil
        listeler = {y["id"]: y[dil] for y in sozluk["yerler"]}
        listeler["turkiye"] = sozluk["turkiye"][dil]
        self.yerler = aktor.Kaliplar(listeler, dil)
        self.aktorler = aktorler
        self.akt = aktor.Aktorler(aktorler, dil)
        # Elle doğrulama aramasında kullanılacak karşı dil adı
        diger = "en" if dil == "tr" else "tr"
        self.karsilik = {y["id"]: y[diger][0].strip("^*'") for y in sozluk["yerler"]}
        self.karsilik["turkiye"] = sozluk["turkiye"][diger][0].strip("^*'")
        self.oran = buyuk_harf_orani([parcala(kisa_ozet(h)) for h in haberler])
        self._onbellek = {}

    def haber(self, h):
        """(anahtar kümesi, başlıkta yurt dışı adı var mı, Türkiye anılıyor mu)"""
        sonuc = self._onbellek.get(h["id"])
        if sonuc:
            return sonuc
        metin = f"{h['baslik']}. {kisa_ozet(h)}"
        yerler = self.yerler.bul(metin, [aktor.Kelime(m, self.dil) for m in KELIME.finditer(metin)])
        anahtar = {f"y:{yer}" for _, _, yer in yerler if yer != "turkiye"}
        turkiye = any(yer == "turkiye" for _, _, yer in yerler)
        baslikta = self.yerler.bul(h["baslik"], [aktor.Kelime(m, self.dil) for m in KELIME.finditer(h["baslik"])])
        yurt_disi = any(yer != "turkiye" for _, _, yer in baslikta)
        for no, basta in self.akt.bul(h["baslik"], kisa_ozet(h)).items():
            kisi = self.aktorler[no]
            anahtar.add(f"a:{kisi['id']}")
            turkiye |= kisi["tur"] in TURK_AKTOR
            yurt_disi |= basta and kisi["tur"] == "yabanci"
        for sade, buyuk, kesmeli, _ in parcala(h["baslik"]) + parcala(kisa_ozet(h)):
            if (buyuk and len(sade) >= 4 and not sade.isdigit() and sade not in DURAK
                    and (kesmeli or self.oran.get(sade[:6], 0) >= 0.75)):
                anahtar.add(f"o:{sade[:5]}")
        anahtar |= {f"s:{s}" for s in sayilar(metin) if len(s) >= 3 and not re.fullmatch(r"(19|20)\d\d", s)}
        sonuc = self._onbellek[h["id"]] = (anahtar, yurt_disi, turkiye)
        return sonuc

    def sozluk_disi_adlar(self, h):
        """Başlık ve özetin başındaki, yer sözlüğünde olmayan büyük harfli kelimeler (sade yazımla)."""
        sonuc = set()
        for m in KELIME.finditer(f"{h['baslik']}. {kisa_ozet(h)}"):
            soz, sade = m.group(1), duz(m.group(1))
            if (soz[0].isupper() and len(sade) >= 3 and not sade.isdigit() and sade not in DURAK
                    and not self.yerler.bul(soz, [aktor.Kelime(m2, self.dil) for m2 in KELIME.finditer(soz)])):
                sonuc.add(sade)
        return sonuc

    def arama_sozleri(self, olay):
        """Karşı dilde elle aramak için en fazla 5 kelime: yer adlarının karşılığı ve başlıktaki özel isimler."""
        sozler, kokler = [], set()
        for anahtar in sorted(olay.capa):
            tur, deger = anahtar.split(":", 1)
            if tur == "y" and len(sozler) < 2:
                sozler.append(self.karsilik[deger])
                kokler.add(duz(sozler[-1])[:5])
        if olay.turkiye:
            sozler.insert(0, self.karsilik["turkiye"])
            kokler.add(duz(sozler[0])[:5])
        uyeler = olay.uyeler[:BELIRLEYICI_UYE]
        # Türkçede özel ada gelen ek kesmeyle ayrılır ("Belçika'ya"): İngilizce aramaya yaramayan "Bakanlığı" gibi
        # büyük harfli kelimeler böyle elenir.
        ekli = ({duz(m.group(1)) for h in uyeler
                 for m in KELIME.finditer(f"{h['baslik']}. {kisa_ozet(h)}") if m.group(2)}
                if self.dil == "tr" else None)

        def ad_mi(soz):
            return (soz[0].isupper() and (ekli is None or duz(soz) in ekli)
                    and not self.yerler.bul(soz, [aktor.Kelime(m, self.dil) for m in KELIME.finditer(soz)]))

        sayim, bicim = Counter(), {}
        for h in uyeler:
            gorulen = set()
            for m in KELIME.finditer(h["baslik"]):
                kok = duz(m.group(1))[:5]
                if f"o:{kok}" in olay.capa and kok not in gorulen and ad_mi(m.group(1)):
                    gorulen.add(kok)
                    sayim[kok] += 1
                    bicim.setdefault(kok, m.group(1))
        for kok, _ in sorted(sayim.items(), key=lambda c: (-c[1], c[0])):
            if len(sozler) >= 5:
                break
            if kok not in kokler:
                sozler.append(bicim[kok])
                kokler.add(kok)
        # Başlıklardan yeterli ad çıkmadıysa ilk haberin büyük harfli diğer kelimeleriyle tamamlanır
        ilk = uyeler[0]
        for m in KELIME.finditer(f"{ilk['baslik']}. {kisa_ozet(ilk)}"):
            if len(sozler) >= 3:
                break
            soz, sade = m.group(1), duz(m.group(1))
            if len(sade) >= 4 and sade not in DURAK and sade[:5] not in kokler and ad_mi(soz):
                kokler.add(sade[:5])
                sozler.append(soz)
        return " ".join(sozler)


# ---------------------------------------------------------------- olaylar

class Olay:
    def __init__(self, kimlik, dil, uyeler):
        self.kimlik, self.dil = kimlik, dil
        self.uyeler = sorted(uyeler, key=lambda h: (h["tarih"], h["id"]))
        self.ilk = iso_oku(self.uyeler[0]["tarih"]).timestamp()
        self.son = iso_oku(self.uyeler[-1]["tarih"]).timestamp()
        self.kaynaklar = {h["kaynak"] for h in self.uyeler}
        self.capa, self.turkiye, self.uluslararasi, self.disi = set(), False, False, False

    def incele(self, adlar):
        for h in self.uyeler[:UYE]:
            self.capa |= adlar.haber(h)[0]
        bakilan = self.uyeler[:BELIRLEYICI_UYE]
        bilgi = [adlar.haber(h) for h in bakilan]
        yari = len(bakilan) / 2
        self.turkiye = sum(b[2] for b in bilgi) >= yari
        self.uluslararasi = (sum(b[1] for b in bilgi) >= yari
                             or sum(bool(DUNYA_ADRESI.search(h["link"])) for h in bakilan) >= yari)

    def basliklar(self, sinir):
        """Her kaynağın ilk haberi: [[kaynak, başlık, bağlantı, zaman]]."""
        ilk = {}
        for h in self.uyeler:
            ilk.setdefault(h["kaynak"], [h["kaynak"], h["baslik"], h["link"], h["tarih"]])
        return list(ilk.values())[:sinir]


def olaylari_bul(haberler, kaynaklar):
    """{"tr": [Olay], "en": [Olay]}: canlı gruplar, dile göre. Türkçe kaynakların İngilizce haberleri alınmaz."""
    gruplar = defaultdict(list)
    for h in haberler:
        dil = kaynaklar[h["kaynak"]]["dil"]
        if dil in ("tr", "en") and not (dil == "tr" and ingilizce_mi(h)):
            gruplar[dil, h["grup"]].append(h)
    olaylar = {"tr": [], "en": []}
    for (dil, kimlik), uyeler in sorted(gruplar.items()):
        olaylar[dil].append(Olay(kimlik, dil, uyeler))
    return olaylar


class Disarida:
    """Listelere konu olmayan olaylar: yalnız analiz ya da görüş yazısı olanlar, spor/magazin ve arama kalıbı
    içerikler. Bunlar yine de karşı dilde aranır; yoksa yazılmış bir haber "bulunamadı" görünürdü."""

    def __init__(self, kaynaklar):
        self.kaynaklar, self.kapsama = kaynaklar, KapsamaSozlugu()

    def __call__(self, olay):
        uyeler = olay.uyeler[:BELIRLEYICI_UYE]
        return (all(self.kaynaklar[h["kaynak"]]["kapsam"] == "analiz" or GORUS_ADRESI.search(h["link"]) for h in uyeler)
                or self.kapsama.haric_mi(uyeler, olay.dil))


def yakin_zamanli(a, b):
    return max(a.ilk, b.ilk) - min(a.son, b.son) <= ARALIK_SAAT * 3600


def ortak_adli(tr_olaylar, en_olaylar):
    """En az bir İngilizce olayla ortak ad taşıyan ve zamanı yakın Türkçe olayların kimlikleri."""
    dizin = defaultdict(list)
    for olay in en_olaylar:
        for anahtar in olay.capa:
            dizin[anahtar].append(olay)
    return {t.kimlik for t in tr_olaylar if any(yakin_zamanli(t, e) for a in t.capa for e in dizin.get(a, ()))}


def tr_merkezli(olay, kaynaklar):
    return sum(not yabanci_kurum(kaynaklar[k]) for k in olay.kaynaklar)


def hazirla(veri, haberler, gun):
    """Verilen pencere için aday olaylar ve modele sokulacak Türkçe olaylar."""
    sozluk = ortak.json_oku(SOZLUK)
    aktorler = aktor.sozluk_oku()["aktorler"]
    disarida = Disarida(veri.kaynaklar)
    simdi, taban = veri.simdi.timestamp(), iso_oku(BASLANGIC).timestamp()
    alt = max(simdi - gun * 86400, taban)
    alt_turkiye = max(simdi - TURKIYE_GUN * 86400, taban)
    sinir, sinir_turkiye = alt - ARALIK_SAAT * 3600, alt_turkiye - ARALIK_SAAT * 3600
    hepsi, olaylar, adlar = olaylari_bul(haberler, veri.kaynaklar), {}, {}
    for dil, liste in hepsi.items():
        liste = [o for o in liste if o.son >= sinir_turkiye]
        adlar[dil] = Adlar(sozluk, aktorler, dil, [h for o in liste for h in o.uyeler[:BELIRLEYICI_UYE]])
        olaylar[dil] = liste

    def incele(liste, dil):
        for olay in liste:
            olay.incele(adlar[dil])
            olay.disi = disarida(olay)
        return liste

    # Pencereden eski İngilizce olaylardan yalnız Türkiye haberleri tutulur; Türkçe olaylar onlar için de aranır.
    en = [o for o in incele(olaylar["en"], "en") if o.son >= sinir or (o.turkiye and not o.disi)]
    yeni = incele([t for t in olaylar["tr"] if t.son >= sinir], "tr")
    eski = incele([t for t in olaylar["tr"] if t.son < sinir], "tr")
    eski_secili = ortak_adli(eski, [o for o in en if o.turkiye])
    secili = ortak_adli(yeni, en) | eski_secili
    secili |= {t.kimlik for t in yeni
               if t.ilk >= alt and t.uluslararasi and not t.disi and tr_merkezli(t, veri.kaynaklar) >= EN_AZ_TR_KAYNAK}
    olaylar = {"en": en, "tr": yeni + eski}
    return alt, alt_turkiye, olaylar, [t for t in olaylar["tr"] if t.kimlik in secili], adlar


# ---------------------------------------------------------------- eşleştirme

class Eslestirme:
    """Olay vektörleri ve benzerlikleri. Zamanı uzak çiftlerin benzerliği 0 sayılır."""

    def __init__(self, model, en, tr, son):
        np = self.np = model.np
        self.model, self.son, self.en, self.tr = model, son, en, tr
        self.sayi, self.tamam = 0, True

        # İngilizce haberler az olduğu için hepsi gömülür; olay vektörü yine ilk UYE haberin ortalamasıdır.
        makaleler = [h for o in en for h in o.uyeler[:BELIRLEYICI_UYE]]
        mv = self.gom([model_metni(h) for h in makaleler])
        self.en_m = np.zeros((len(en), _gomme.BOYUT), dtype=np.float32)
        yer = 0
        for i, olay in enumerate(en):
            self.en_m[i] = self.birlestir(mv[yer:yer + min(UYE, len(olay.uyeler))])
            yer += min(BELIRLEYICI_UYE, len(olay.uyeler))

        self.tr_m = self.gom([model_metni(t.uyeler[0]) for t in tr])
        uygun = self.zaman_uyumu([(o.ilk, o.son) for o in en], tr)
        self.benzer = np.where(uygun, self.en_m @ self.tr_m.T, 0.0)
        umut = [j for j, t in enumerate(tr) if len(t.uyeler) > 1 and self.benzer[:, j].max(initial=0) >= IKINCI_ESIK]
        v = self.gom([model_metni(h) for j in umut for h in tr[j].uyeler[1:UYE]])
        yer = 0
        for j in umut:
            n = min(UYE, len(tr[j].uyeler)) - 1
            self.tr_m[j] = self.birlestir(np.vstack([self.tr_m[j:j + 1], v[yer:yer + n]]))
            yer += n
        if umut:
            self.benzer[:, umut] = np.where(uygun[:, umut], self.en_m @ self.tr_m[umut].T, 0.0)

        # Her Türkçe olayın tek bir İngilizce habere en yüksek benzerliği: {olay sırası: (benzerlik, haber)}
        self.tr_makale = {}
        if makaleler and tr:
            zamanlar = [(z, z) for z in (iso_oku(h["tarih"]).timestamp() for h in makaleler)]
            tek = np.where(self.zaman_uyumu(zamanlar, tr), mv @ self.tr_m.T, 0.0)
            self.tr_makale = {j: (float(tek[i, j]), makaleler[i]) for j, i in enumerate(tek.argmax(0))}
        self.en_makale, self.en_adas = {}, set()  # turkiye_makaleleri() doldurur

    def gom(self, metinler):
        self.sayi += len(metinler)
        vektorler, tamam = self.model.gom(metinler, self.son)
        self.tamam &= tamam
        return vektorler

    def birlestir(self, vektorler):
        v = vektorler.mean(0)
        boy = self.np.linalg.norm(v)
        return v / boy if boy else v

    def zaman_uyumu(self, araliklar, olaylar):
        np = self.np
        bas = np.array([a for a, _ in araliklar])[:, None]
        bit = np.array([b for _, b in araliklar])[:, None]
        ilk = np.array([o.ilk for o in olaylar])[None, :]
        son = np.array([o.son for o in olaylar])[None, :]
        return np.maximum(bas, ilk) - np.minimum(bit, son) <= ARALIK_SAAT * 3600

    def ortak_ad_ara(self, siralar, makaleler, adlar):
        """Model düşük puan verse de aynı adları taşıyan (örn. aynı kanal ve aynı yayın kuruluşu) bir Türkçe
        haber varsa İngilizce haber "bulunamadı" sayılmaz, belirsiz kalır."""
        tr_adlar = [(z, adlar["tr"].sozluk_disi_adlar(h)) for z, h, _ in makaleler]
        for i in siralar:
            if self.en_makale.get(i, (0.0, None))[0] >= OLASI_ESIK:
                continue
            olay = self.en[i]
            aranan = set().union(*(adlar["en"].sozluk_disi_adlar(h) for h in olay.uyeler[:UYE]))
            alt, ust = olay.ilk - ARALIK_SAAT * 3600, olay.son + ARALIK_SAAT * 3600
            if any(alt <= z <= ust and len(aranan & a) >= ORTAK_AD for z, a in tr_adlar):
                self.en_adas.add(i)

    def turkiye_makaleleri(self, siralar, tum_tr, adlar):
        """Karşılığı olay düzeyinde bulunamayan İngilizce Türkiye haberlerini tek tek Türkçe haberlerde arar:
        önce ortak ad taşıyanlarda; yine bulunamayanlar için başlığı yakın, çok kaynaklı olaylarda.
        self.en_makale = {İngilizce sıra: (benzerlik, haber)}"""
        if not siralar or not tum_tr:
            return
        np = self.np
        makaleler = [(iso_oku(h["tarih"]).timestamp(), h, adlar["tr"].haber(h)[0]) for t in tum_tr for h in t.uyeler]
        siklik = Counter(a for _, _, capa in makaleler for a in capa)

        def ortak_adlilar(i):
            olay = self.en[i]
            capa = set().union(*(adlar["en"].haber(h)[0] for h in olay.uyeler[:BELIRLEYICI_UYE]))
            alt, ust = olay.ilk - ARALIK_SAAT * 3600, olay.son + ARALIK_SAAT * 3600
            puanli = [(sum(1 / siklik[a] for a in capa & c), h["id"], h) for z, h, c in makaleler
                      if alt <= z <= ust and capa & c]
            return {kimlik: h for _, kimlik, h in sorted(puanli, key=lambda p: (-p[0], p[1]))[:MAKALE_ADLI]}

        def tara(adaylar):
            """{İngilizce sıra: {haber id: haber}} adaylarından her birine en yakınını en_makale'ye yazar."""
            hepsi = {}
            for secilen in adaylar.values():
                hepsi.update(secilen)
            sira_no = {kimlik: no for no, kimlik in enumerate(hepsi)}
            v = self.gom([model_metni(h) for h in hepsi.values()])
            for i, secilen in adaylar.items():
                if secilen:
                    kimlikler = list(secilen)
                    deger = v[[sira_no[k] for k in kimlikler]] @ self.en_m[i]
                    en_iyi = int(deger.argmax())
                    if deger[en_iyi] > self.en_makale.get(i, (0.0, None))[0]:
                        self.en_makale[i] = (float(deger[en_iyi]), secilen[kimlikler[en_iyi]])

        tara({i: ortak_adlilar(i) for i in siralar})
        self.ortak_ad_ara(siralar, makaleler, adlar)
        kalan = [i for i in siralar if self.en_makale.get(i, (0.0, None))[0] < OLASI_ESIK and i not in self.en_adas]
        genis = [t for t in tum_tr if len(t.kaynaklar) > 1]
        if kalan and genis:
            genis = [t for t, uyar in zip(genis, self.zaman_uyumu([(self.en[i].ilk, self.en[i].son) for i in kalan],
                                                                 genis).any(0)) if uyar]
        if not (kalan and genis):
            return
        tr_baslik = self.gom([t.uyeler[0]["baslik"] for t in genis])
        en_baslik = self.gom([self.en[i].uyeler[0]["baslik"] for i in kalan])
        uygun = self.zaman_uyumu([(self.en[i].ilk, self.en[i].son) for i in kalan], genis)
        baslik = np.where(uygun, en_baslik @ tr_baslik.T, 0.0)
        tara({i: {h["id"]: h for j in baslik[sira].argsort()[::-1][:MAKALE_BASLIK] if baslik[sira, j] > 0
                  for h in genis[int(j)].uyeler[:UYE]} for sira, i in enumerate(kalan)})


def ortak_kumeler(benzer):
    """[(Türkçe olay sıraları, İngilizce olay sıraları, benzerlik)]. Eşiği geçen çiftler en benzerden başlanarak
    gezilir: iki olay da boştaysa yeni bir ortak olay açılır; biri bir ortak olaya girmişse diğeri oraya ancak
    açılış benzerliğine yakınsa (KUME_PAYI) eklenir. Böylece yalnız aynı konuya değen olaylar zincirlenmez."""
    if not benzer.size:
        return []
    ciftler = sorted(((float(benzer[i, j]), int(i), int(j)) for i, j in zip(*(benzer >= ORTAK_ESIK).nonzero())),
                     key=lambda c: (-c[0], c[1], c[2]))
    kumeler, en_yeri, tr_yeri = [], {}, {}
    for skor, i, j in ciftler:
        a, b = en_yeri.get(i), tr_yeri.get(j)
        if a is None and b is None:
            en_yeri[i] = tr_yeri[j] = len(kumeler)
            kumeler.append(([j], [i], skor))
        elif a is None and skor >= kumeler[b][2] - KUME_PAYI:
            en_yeri[i] = b
            kumeler[b][1].append(i)
        elif b is None and skor >= kumeler[a][2] - KUME_PAYI:
            tr_yeri[j] = a
            kumeler[a][0].append(j)
    return kumeler


def basliklar(olaylar, sinir):
    """Birden çok olayın başlıkları, kaynak başına bir tane (ilk olay önce)."""
    ilk = {}
    for olay in olaylar:
        for satir in olay.basliklar(len(olay.uyeler)):
            ilk.setdefault(satir[0], satir)
    return list(ilk.values())[:sinir], len(ilk)


def en_yakin(satir, olaylar, makale):
    """Eşiğin altında kalan en yakın karşı dil haberi: [kaynak, başlık, bağlantı, benzerlik]. satir: olay
    düzeyindeki benzerlikler; makale: tek haber düzeyinde en yakın (benzerlik, haber) ya da None."""
    skor, h = makale or (0.0, None)
    if len(satir) and satir.max() > skor:
        no = int(satir.argmax())
        skor, h = float(satir[no]), olaylar[no].uyeler[0]
    skor = math.floor(skor * 100) / 100  # Aşağı yuvarlanır: eşiğin altındaki değer eşik gibi görünmesin
    return [h["kaynak"], h["baslik"], h["link"], skor] if h and skor >= IKINCI_ESIK else None


def secilenler(olaylar, bas, son, secim):
    """İlk haberi [bas, son] aralığında olan, listelere konu olabilen ve koşula uyan olayların sıraları."""
    return [no for no, o in enumerate(olaylar) if bas <= o.ilk <= son and not o.disi and secim(o)]


def sonuclar(veri, alt, alt_turkiye, es, tum_tr, adlar):
    en, tr, benzer = es.en, es.tr, es.benzer
    kaynaklar = veri.kaynaklar
    olgun = veri.simdi.timestamp() - BEKLEME_SAAT * 3600
    en_ust = benzer.max(axis=1, initial=0)
    tr_ust = benzer.max(axis=0, initial=0)
    en_sec = secilenler(en, alt_turkiye, olgun, lambda o: o.turkiye)
    tr_sec = secilenler(tr, alt, olgun, lambda o: o.uluslararasi and tr_merkezli(o, kaynaklar) >= EN_AZ_TR_KAYNAK)
    if not en or not tum_tr:  # Bir dilin hiç verisi yoksa (okuma kesintisi) karşı dil için "bulunamadı" denmez
        en_sec, tr_sec = [], []
    es.turkiye_makaleleri([i for i in en_sec if en_ust[i] < OLASI_ESIK], tum_tr, adlar)

    ortaklar = []
    konu = benzer.copy()  # Ortak olaylar yalnız listelere konu olabilen olaylardan kurulur
    konu[[i for i, o in enumerate(en) if o.disi], :] = 0
    konu[:, [j for j, o in enumerate(tr) if o.disi]] = 0
    for tr_no, en_no, skor in ortak_kumeler(konu):
        t, e = [tr[j] for j in tr_no], sorted((en[i] for i in en_no), key=lambda o: (-len(o.kaynaklar), o.ilk))
        turkiye = any(o.turkiye for o in e)
        if not any(o.ilk >= (alt_turkiye if turkiye else alt) for o in t + e):
            continue
        tr_baslik, tr_kaynak = basliklar(t, BASLIK_TR)
        en_baslik, en_kaynak = basliklar(e, BASLIK_EN)
        ortaklar.append({"id": t[0].kimlik, "zaman": _zaman(min(o.ilk for o in t + e)), "skor": round(skor, 2),
                         "turkiye": turkiye, "tr": tr_baslik, "en": en_baslik,
                         "tr_kaynak": tr_kaynak, "en_kaynak": en_kaynak})
    ortaklar.sort(key=lambda o: (min(o["tr_kaynak"], 5) + 2 * min(o["en_kaynak"], 5), o["zaman"], o["id"]), reverse=True)

    def ayir(olaylar, sec, ust, makale, adas=frozenset()):
        """(sayımlar, "bulunamadı" olanların sıraları): ne olay ne de tek haber düzeyinde karşılığı olanlar."""
        yok = [no for no in sec if max(ust[no], makale.get(no, (0,))[0]) < OLASI_ESIK and no not in adas]
        sayim = {"toplam": len(sec), "ortak": int(sum(ust[no] >= ORTAK_ESIK for no in sec)), "yok": len(yok)}
        sayim["belirsiz"] = sayim["toplam"] - sayim["ortak"] - sayim["yok"]
        yok.sort(key=lambda no: (len(olaylar[no].kaynaklar), olaylar[no].ilk, olaylar[no].kimlik), reverse=True)
        return sayim, yok

    def satir(olay, yakin, sozluk, sinir):
        liste, adet = basliklar([olay], sinir)
        return {"id": olay.kimlik, "zaman": _zaman(olay.ilk), "kaynak": adet, "turkiye": olay.turkiye,
                "haber": liste, "yakin": yakin, "ara": sozluk.arama_sozleri(olay)}

    en_sayim, en_yok = ayir(en, en_sec, en_ust, es.en_makale, es.en_adas)
    tr_sayim, tr_yok = ayir(tr, tr_sec, tr_ust, es.tr_makale)
    eslesmeler = []
    for i, olay in enumerate(en):
        for j in benzer[i].argsort()[::-1][:ADAY_SAYISI]:
            if benzer[i, j] < OLASI_ESIK:
                break
            eslesmeler.append([olay.kimlik, tr[int(j)].kimlik, round(float(benzer[i, j]), 3)])

    return {
        "ortak_sayisi": len(ortaklar),
        "ortak": ortaklar[:LISTE_ORTAK],
        "turkiye": en_sayim,
        "yalniz_en": [satir(en[i], en_yakin(benzer[i], tr, es.en_makale.get(i)), adlar["en"], BASLIK_EN)
                      for i in en_yok[:LISTE_YALNIZ]],
        "uluslararasi": tr_sayim,
        "yalniz_tr": [satir(tr[j], en_yakin(benzer[:, j], en, es.tr_makale.get(j)), adlar["tr"], BASLIK_TR)
                      for j in tr_yok[:LISTE_YALNIZ]],
        "eslesmeler": eslesmeler,
    }


def _zaman(damga):
    return iso(datetime.fromtimestamp(damga, timezone.utc))


def uret(veri):
    basla = time.monotonic()
    haberler = canli_haberler(veri)
    gun = GUN
    while True:
        alt, alt_turkiye, olaylar, tr, adlar = hazirla(veri, haberler, gun)
        en = olaylar["en"]
        planlanan = sum(min(UYE, len(o.uyeler)) for o in en) + len(tr)
        if planlanan <= EN_FAZLA_GOMME or gun <= EN_AZ_GUN:
            break
        gun -= 0.5
    hazirlik = time.monotonic() - basla

    es = Eslestirme(_gomme.Model(), en, tr, basla + SURE_SINIRI)
    sonuc = sonuclar(veri, alt, alt_turkiye, es, olaylar["tr"], adlar) if es.tamam else None
    if not es.tamam:  # Yarım hesapla "bulunamadı" denmez; liste boş yazılır ki her çalışmada yeniden denenmesin
        sonuc = {"ortak_sayisi": 0, "ortak": [], "turkiye": None, "yalniz_en": [], "uluslararasi": None,
                 "yalniz_tr": [], "eslesmeler": []}
        log("::warning::yabanci: süre sınırı aşıldı, eşleştirme tamamlanamadı.")
    log(f"  yabanci: {len(en)} İngilizce, {len(tr)}/{len(olaylar['tr'])} Türkçe olay, {es.sayi} metin, "
        f"{time.monotonic() - basla:.0f} sn")

    sayilan = [h for h in haberler if alt <= iso_oku(h["tarih"]).timestamp()]
    kullanilan = {satir[0] for o in sonuc["ortak"] for satir in o["tr"] + o["en"]}
    kullanilan |= {satir[0] for liste in ("yalniz_en", "yalniz_tr") for o in sonuc[liste]
                   for satir in [*o["haber"], *([o["yakin"]] if o["yakin"] else [])]}
    return {
        "pencere": {**veri.pencere(gun, sayilan), "baslangic": _zaman(alt), "turkiye_baslangic": _zaman(alt_turkiye)},
        "ayar": {"gun": gun, "turkiye_gun": TURKIYE_GUN, "bekleme_saat": BEKLEME_SAAT, "aralik_saat": ARALIK_SAAT, "uye": UYE,
                 "ozet_kelime": OZET_KELIME, "ortak_esik": ORTAK_ESIK, "olasi_esik": OLASI_ESIK,
                 "en_az_tr_kaynak": EN_AZ_TR_KAYNAK, "model": _gomme.DEPO, "model_surumu": _gomme.SURUM},
        "olay": {"en": sum(o.son >= alt for o in en), "tr": sum(o.son >= alt for o in olaylar["tr"]),
                 "tr_aday": sum(o.son >= alt for o in tr)},
        "hesap": {"metin": es.sayi, "hazirlik_sn": round(hazirlik, 1), "toplam_sn": round(time.monotonic() - basla, 1),
                  "yarim": not es.tamam},
        "kaynaklar": {k: {a: veri.kaynaklar[k][a] for a in ("ad", "sahiplik", "dil")} for k in sorted(kullanilan)},
        **sonuc,
    }
