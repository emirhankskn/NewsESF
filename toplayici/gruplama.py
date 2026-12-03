"""Aynı olayı anlatan haberleri gruplar (yalnızca standart kütüphane).

Başlık ve özet, karakter 3–5 gramlarının TF-IDF vektörüne çevrilir; böylece Türkçe ekler ve
"savcılık / başsavcılık" gibi bileşik kelimeler de eşleşir. Özel isimler ağırlıklıdır; sayıları ya
da özel isimleri uyuşmayan haberlerin benzerliği düşürülür. Haberler zaman sırasıyla işlenir ve her
yeni haber bir kümenin tek bir üyesiyle değil, bütün üyeleriyle ortalama benzerliği üzerinden
karşılaştırılır (zincirleme birleşmeyi önler). Türkçe ve İngilizce haberler ayrı gruplanır.
Ölçüm: python test/gruplama_olc.py (sonuç: test/SONUC.md)
"""

import heapq
import json
import math
import os
import re
import unicodedata
from collections import Counter
from datetime import datetime
from functools import lru_cache
from itertools import chain, repeat
from operator import mul

KAYNAK_DOSYASI = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "kaynaklar.json")

# Değerler test/gruplama_ciftleri.jsonl'in ayar yedeğinde seçildi; değiştirirseniz ölçümü yeniden çalıştırın.
AYAR = {
    "esik": 0.30,            # Bir haberin kümeye katılması için gereken en düşük benzerlik
    "pencere_saat": 24,      # Kümenin son haberinden bu kadar sonrası artık aynı olay sayılmaz
    "sure_saat": 48,         # Kümenin ilk haberinden bu kadar sonra yeni haber alınmaz
    "zaman_azalmasi": 0.35,  # Pencerenin sonunda benzerlikten düşülen oran (arada orantılı)
    "baslik_payi": 0.4,      # Benzerlikte yalnızca başlığın payı (kalanı başlık + özet)
    "baslik_agirligi": 3,    # Başlık + özet vektöründe başlık kelimelerinin ağırlığı
    "ozet_kelime": 30,       # Özetin kullanılan ilk kelime sayısı
    "kok_uzunlugu": 12,      # Kelimenin gramlara ayrılan en uzun kısmı (uzun ek zincirleri gürültü)
    "idf_ussu": 2.0,         # Nadir gramları daha da öne çıkarır
    "ozel_isim": 1.3,        # Özel isim gramlarının ağırlık çarpanı
    "sayi_cezasi": 0.75,     # Başlıklardaki sayılar uyuşmuyorsa çarpan
    "isim_cezasi": 0.65,     # İki tarafta da karşılığı olmayan özel isim varsa çarpan
    "fark_cezasi": 0.85,     # Haber başlığı ile kümenin ilk başlığında karşılıksız kelimeler varsa çarpan
    "aday": 12,              # Ayrıntılı karşılaştırılan en fazla küme
    "ozellik": 150,          # Başlık + özet vektöründe tutulan en ağır gram sayısı
    "geri_katma": True,      # Büyüyen küme, açıkta tek kalmış benzer haberleri de alır
}

# Karşılaştırmaya girmeyen kelimeler (sadeleştirilmiş yazımla)
DURAK = frozenset("""
ve ile bir bu su o da de ki mi mu icin gibi ne nasil neden niye daha en cok olarak olan oldu oldugu
son dakika iste sonra once kadar ya veya ama ancak her tum yeni var yok hakkinda gore ise
haber haberi haberleri peki
the an and or but of in on at to for from by with as are was were be been has have had will would
could should may might it its this that these those after before over into about amid against says
said say how why what who when where than not no more his her their they he she we you up out
""".split())

# Sayı yazıyla da geçebiliyor ("iki tanker" / "2 tanker"). "bir", "on", "altı" başka anlamlara da geldiği için yok.
SAYI_KELIMELERI = {"iki": "2", "uc": "3", "dort": "4", "bes": "5", "yedi": "7", "sekiz": "8", "dokuz": "9",
                   "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7",
                   "eight": "8", "nine": "9", "ten": "10"}

KELIME = re.compile(r"([^\W_]+)(?:['’‘ʼ´`]([^\W\d_]+))?")  # İkinci grup: kesme işaretinden sonraki ek
SAYI = re.compile(r"(?<![^\W\d_])(?<![^\W\d_]-)\d+(?:[.,]\d+)*")  # "F-35", "COP31" sayı sayılmaz
TURKCE = str.maketrans("çğıöşüâîû", "cgiosuaiu")
ORTAK = 10_000  # Aday puanında her ortak kök için eklenen taban; puan // ORTAK ortak kök sayısını verir
BUDAMA = 2000   # Bu kadar haberde bir, kapanan kümeler dizinden ve bellekten atılır


@lru_cache(maxsize=200_000)
def duz(kelime):
    """Küçük harf, Türkçe karakterleri ve aksanları sadeleştirilmiş kelime."""
    k = kelime.replace("İ", "i").replace("I", "ı").lower().translate(TURKCE)
    if not k.isascii():
        k = "".join(c for c in unicodedata.normalize("NFKD", k) if not unicodedata.combining(c))
    return k


@lru_cache(maxsize=200_000)
def gramlar(kelime):
    """Sınırları boşlukla işaretlenmiş kelimenin 3–5 karakterlik parçaları."""
    s = f" {kelime} "
    return tuple(s[i:i + n] for n in (3, 4, 5) for i in range(len(s) - n + 1))


def sayilar(metin):
    bulunan = set()
    for s in SAYI.findall(metin):
        if re.fullmatch(r"\d{1,3}(\.\d{3})+", s):
            s = s.replace(".", "")  # 45.679
        bulunan.add(s.replace(",", "."))
    return bulunan


def parcala(metin):
    """Metnin kelimeleri: (sade kelime, büyük harfle başlıyor mu, kesme işareti var mı, cümle başı mı).

    Kesme işaretinden sonraki ek atılır ("İmamoğlu'nun" -> "imamoglu").
    """
    sonuc = []
    for m in KELIME.finditer(metin):
        ham = m.group(1)
        sade = duz(ham)
        if len(sade) < 2 and not sade.isdigit():
            continue
        once = metin[:m.start()].rstrip(" \"'“”‘’(")
        sonuc.append((sade, ham[0].isupper(), m.group(2) is not None, not once or once[-1] in ".!?:…|-–"))
    return sonuc


def buyuk_harf_orani(ozetler):
    """Her kelime kökünün cümle ortasında ne oranda büyük harfle yazıldığı (özetler düz cümle olduğu için)."""
    buyuk, toplam = Counter(), Counter()
    for kelimeler in ozetler:
        for sade, buyuk_mu, _, cumle_basi in kelimeler:
            if not cumle_basi:
                toplam[sade[:6]] += 1
                buyuk[sade[:6]] += buyuk_mu
    return {k: buyuk[k] / n for k, n in toplam.items()}


class Haber:
    """Bir haberin karşılaştırmada kullanılan özellikleri."""

    __slots__ = ("kimlik", "zaman", "baslik", "ozet", "ozel", "kokler", "baslik_kokleri", "isimler",
                 "sayilar", "baslik_sayilari")

    def __init__(self, haber, baslik, ozet, oran, ayar):
        """baslik ve ozet: parcala() çıktıları; oran: buyuk_harf_orani() çıktısı."""
        self.kimlik = haber["id"]
        self.zaman = datetime.fromisoformat(haber["tarih"].replace("Z", "+00:00")).timestamp()
        self.baslik, self.ozet, self.ozel = [], [], set()  # Kelimeler ve özel isim olanları
        self.kokler, self.baslik_kokleri, self.isimler = set(), set(), set()
        self.baslik_sayilari = sayilar(haber["baslik"])
        for kelimeler, hedef, baslik_mi in ((baslik, self.baslik, True), (ozet, self.ozet, False)):
            for sade, buyuk, kesmeli, _ in kelimeler:
                if sade in DURAK:
                    continue
                if sade in SAYI_KELIMELERI:
                    if baslik_mi:
                        self.baslik_sayilari.add(SAYI_KELIMELERI[sade])
                    sade = SAYI_KELIMELERI[sade]
                kelime, kok = sade[:ayar["kok_uzunlugu"]], sade[:5]
                hedef.append(kelime)
                self.kokler.add(kok)
                if baslik_mi:
                    self.baslik_kokleri.add(kok)
                # Başlıkların çoğu Her Kelimesi Büyük yazılabildiği için tek başına büyük harf yetmez: kesme
                # işareti ya da kelimenin özetlerde cümle ortasında da büyük yazılması aranır.
                if buyuk and not sade.isdigit() and (kesmeli or oran.get(sade[:6], 0) >= 0.75):
                    self.ozel.add(kelime)
                    if baslik_mi:
                        self.isimler.add(kok)
        self.sayilar = self.baslik_sayilari | sayilar(haber.get("ozet", ""))


class Derlem:
    """Aynı dildeki haberlerin özellikleri ve derlem genelindeki gram/kök nadirlik ağırlıkları."""

    def __init__(self, haberler, ayar):
        self.ayar = ayar
        basliklar = [parcala(h["baslik"]) for h in haberler]
        ozetler = [parcala(h.get("ozet", ""))[:ayar["ozet_kelime"]] for h in haberler]
        oran = buyuk_harf_orani(ozetler)
        self.haberler = [Haber(h, b, o, oran, ayar) for h, b, o in zip(haberler, basliklar, ozetler)]
        gram_df, self.kok_df = Counter(), Counter()
        for h in self.haberler:
            gram_df.update(set().union(*map(gramlar, {*h.baslik, *h.ozet})))
            self.kok_df.update(h.kokler)
        n = len(haberler) + 1
        self.idf = {g: math.log(n / adet) ** ayar["idf_ussu"] for g, adet in gram_df.items()}
        self.kok_idf = {k: math.log(n / adet) for k, adet in self.kok_df.items()}

    def vektorler(self, h):
        """Haberin birim uzunlukta iki TF-IDF vektörü {gram: ağırlık}: yalnızca başlık, başlık + özet."""
        ozel = set(chain.from_iterable(map(gramlar, h.ozel)))
        tum = h.ozet + h.baslik * self.ayar["baslik_agirligi"]
        return self._vektor(h.baslik, ozel), self._vektor(tum, ozel, self.ayar["ozellik"])

    def _vektor(self, kelimeler, ozel, en_fazla=None):
        idf, log = self.idf, math.log
        sayac = Counter(chain.from_iterable(map(gramlar, kelimeler)))
        v = {g: idf[g] if n == 1 else (1 + log(n)) * idf[g] for g, n in sayac.items()}
        for g in ozel & v.keys():
            v[g] *= self.ayar["ozel_isim"]
        if en_fazla and len(v) > en_fazla:
            alt = sorted(v.values())[-en_fazla]
            v = {g: x for g, x in v.items() if x >= alt}
        boy = math.sqrt(sum(x * x for x in v.values())) or 1
        return {g: x / boy for g, x in v.items()}


class Kume:
    __slots__ = ("ilk_haber", "uyeler", "ilk", "son", "baslik", "tum", "kokler", "isimler",
                 "sayilar", "baslik_sayilari")

    def __init__(self, h, b, t):
        self.ilk_haber, self.ilk, self.son = h, h.zaman, h.zaman  # En eski üye ve zaman aralığı
        self.uyeler, self.baslik, self.tum = [], {}, {}  # baslik, tum: üye vektörlerinin toplamı
        self.kokler, self.isimler, self.sayilar, self.baslik_sayilari = set(), Counter(), set(), Counter()
        self.ekle(h, b, t)

    @property
    def n(self):
        return len(self.uyeler)

    def ekle(self, h, b, t):
        for toplam, v in ((self.baslik, b), (self.tum, t)):
            for g, x in v.items():
                toplam[g] = toplam.get(g, 0.0) + x
        self.uyeler.append(h)
        if (h.zaman, h.kimlik) < (self.ilk_haber.zaman, self.ilk_haber.kimlik):
            self.ilk_haber = h
        self.ilk, self.son = min(self.ilk, h.zaman), max(self.son, h.zaman)
        self.kokler |= h.kokler
        self.isimler.update(h.isimler)
        self.sayilar |= h.sayilar
        self.baslik_sayilari.update(h.baslik_sayilari)


def ic_carpim(v, toplam):
    """İki seyrek vektörün iç çarpımı (en sık çalışan işlem; döngü C tarafında döner)."""
    return sum(map(mul, v.values(), map(toplam.get, v, repeat(0.0))))


def benzerlik(h, b, t, kume, ayar):
    """Haberin kümeye benzerliği (0–1): üyelerle ortalama kosinüs, zaman azalması ve uyuşmazlık cezaları."""
    pay = ayar["baslik_payi"]
    deger = (pay * ic_carpim(b, kume.baslik) + (1 - pay) * ic_carpim(t, kume.tum)) / kume.n
    ara = max(h.zaman - kume.son, kume.ilk - h.zaman, 0)
    deger *= 1 - ayar["zaman_azalmasi"] * ara / (ayar["pencere_saat"] * 3600)
    # Kümenin çekirdeği: üyelerin en az yarısının başlığında geçen sayılar ve özel isimler
    yari = kume.n / 2
    if h.baslik_sayilari and kume.baslik_sayilari:
        cekirdek = {s for s, n in kume.baslik_sayilari.items() if n >= yari}
        if cekirdek and not h.baslik_sayilari & kume.sayilar and not cekirdek & h.sayilar:
            deger *= ayar["sayi_cezasi"]  # "39 tutuklama" ile "4 tutuklama"
    if h.isimler - kume.kokler and any(n >= yari and k not in h.kokler for k, n in kume.isimler.items()):
        deger *= ayar["isim_cezasi"]  # "Bakırköy" ile "Merkezefendi"
    if h.baslik_kokleri - kume.kokler and kume.ilk_haber.baslik_kokleri - h.kokler:
        deger *= ayar["fark_cezasi"]
    return deger


def acik_mi(kume, zaman, ayar):
    """Küme bu zamandaki bir haberi alabilir mi? (Vektörleri silinmiş küme kapanmış ya da başkasına katılmıştır.)"""
    return (kume.tum is not None and zaman - kume.son <= ayar["pencere_saat"] * 3600
            and zaman - kume.ilk <= ayar["sure_saat"] * 3600)


def dil_grubunu_grupla(haberler, ayar):
    """Aynı dildeki, zaman sırasına dizilmiş haberlere "grup" yazar."""
    derlem = Derlem(haberler, ayar)
    sik = max(60, len(haberler) // 25)  # Bundan çok haberde geçen kök, aday küme aramada kullanılmaz
    kumeler, dizin = [], {}  # dizin: kök -> {küme sıra numarası: None}

    def dizine_ekle(sira, h):
        for k in h.kokler:
            if derlem.kok_df[k] <= sik:
                dizin.setdefault(k, {})[sira] = None

    for no, h in enumerate(derlem.haberler):
        b, t = derlem.vektorler(h)
        puan = {}  # Aday küme -> ortak köklerin sayısı (x ORTAK) + ağırlığı
        al = puan.get
        for k in sorted(h.kokler):  # Sıralı: aynı veri her çalışmada aynı grupları versin
            liste = dizin.get(k)
            if liste:
                ek = ORTAK + derlem.kok_idf[k] * (2 if k in h.baslik_kokleri else 1)
                for s in liste:
                    puan[s] = al(s, 0) + ek
        # En az iki ortak kökü olan açık kümelerden kök ağırlığı en yüksek olanlar
        uygun = (s for s, p in puan.items() if p >= 2 * ORTAK and acik_mi(kumeler[s], h.zaman, ayar))
        adaylar = heapq.nlargest(ayar["aday"], uygun, key=lambda s: (puan[s] % ORTAK, -s))

        secilen, en_iyi = None, ayar["esik"]
        for s in adaylar:
            deger = benzerlik(h, b, t, kumeler[s], ayar)
            if deger >= en_iyi:
                secilen, en_iyi = s, deger

        if secilen is None:
            dizine_ekle(len(kumeler), h)
            kumeler.append(Kume(h, b, t))
        else:
            kume = kumeler[secilen]
            kume.ekle(h, b, t)
            dizine_ekle(secilen, h)
            # İlk haber, benzerleri henüz yokken tek kalmış olabilir; küme büyüdükçe yeniden karşılaştırılır.
            for s in adaylar if ayar["geri_katma"] else ():
                tek = kumeler[s]
                if s == secilen or tek.n != 1:
                    continue
                yalniz = tek.ilk_haber
                if benzerlik(yalniz, tek.baslik, tek.tum, kume, ayar) >= ayar["esik"]:
                    kume.ekle(yalniz, tek.baslik, tek.tum)
                    dizine_ekle(secilen, yalniz)
                    tek.uyeler, tek.baslik, tek.tum = [], None, None

        if no % BUDAMA == BUDAMA - 1:
            for kume in kumeler:
                if kume.tum is not None and not acik_mi(kume, h.zaman, ayar):
                    kume.baslik = kume.tum = None
            for k, liste in dizin.items():
                dizin[k] = {s: None for s in liste if kumeler[s].tum is not None}

    kimlikler = {u.kimlik: kume.ilk_haber.kimlik for kume in kumeler for u in kume.uyeler}
    for haber in haberler:
        haber["grup"] = kimlikler[haber["id"]]  # Grup kimliği: kümenin en eski haberinin id'si


def kaynak_dilleri():
    with open(KAYNAK_DOSYASI, encoding="utf-8") as dosya:
        return {k["id"]: k.get("dil", "tr") for k in json.load(dosya)["kaynaklar"]}


def dillere_bol(haberler, diller):
    """{dil: zaman sırasına dizilmiş haberler}. diller verilmezse kaynaklar.json'dan okunur."""
    diller = kaynak_dilleri() if diller is None else diller
    bolumler = {}
    for haber in sorted(haberler, key=lambda h: (h["tarih"], h["id"])):
        bolumler.setdefault(diller.get(haber["kaynak"], "tr"), []).append(haber)
    return bolumler


def grupla(haberler, diller=None, ayar=None):
    """Aynı olayı anlatan haberlere ortak bir "grup" kimliği (kümenin en eski haberinin id'si) verir.

    diller: {kaynak id: dil}. ayar: AYAR'ın üzerine yazılacak değerler.
    """
    ayar = {**AYAR, **(ayar or {})}
    for bolum in dillere_bol(haberler, diller).values():
        dil_grubunu_grupla(bolum, ayar)


def cift_olcer(haberler, diller=None, ayar=None):
    """İki haberi (id'leriyle) tek başına karşılaştırıp birleşip birleşmeyeceklerini söyleyen fonksiyon.

    Ağırlıklar verilen derlemin tamamından hesaplanır. Ölçümde zincirleme birleşmeleri ayırmak için.
    """
    ayar = {**AYAR, **(ayar or {})}
    bulunan = {}
    for dil, bolum in dillere_bol(haberler, diller).items():
        derlem = Derlem(bolum, ayar)
        bulunan.update({h.kimlik: (dil, derlem, h) for h in derlem.haberler})

    def birlesir_mi(a, b):
        (dil_a, derlem, h), (dil_b, _, g) = sorted((bulunan[a], bulunan[b]), key=lambda c: c[2].zaman)
        if dil_a != dil_b:
            return False
        kume = Kume(h, *derlem.vektorler(h))
        return acik_mi(kume, g.zaman, ayar) and benzerlik(g, *derlem.vektorler(g), kume, ayar) >= ayar["esik"]

    return birlesir_mi
