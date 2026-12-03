"""Çerçeveleme: aynı olayın başlıkları kaynak kaynak, sözlükle işaretlenmiş olarak.

Başlıklarda atıf fiilleri, fail anlatımı, yüklü kelimeler ve etiketler aranır (sozlukler/cerceve.json) ve Türkçe
başlığın kimin ağzından kurulduğu birkaç kalıpla tahmin edilir. Hiçbiri bağlamı anlamaz: işaret bir başlığın doğru,
yanlış ya da taraflı olduğunu söylemez. Olaylar canlı verinin gruplarıdır (ana sayfadaki "N kaynakta" ile aynı).
Kaynağa özgü kelimeler ayrı hesaplanır (cerceve_kelime.py, günde bir kez).
"""

import os
import re
from collections import Counter, defaultdict

from analiz import ortak
from analiz.kapsama import Sozluk as KapsamaSozlugu, canli_haberler
from gruplama import DURAK, KELIME, duz

SOZLUK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sozlukler", "cerceve.json")

GUN = 7                   # Canlı veri
EN_AZ_KAYNAK = 3          # Listelenen olayda en az bu kadar kaynak
LISTE = {"tr": (120, 60), "en": (40, 20)}  # Dil başına en çok kaynakta yer alan ve en yeni olay sayısı
KAYNAK_BASINA = 3         # Olayda bir kaynaktan gösterilen en fazla başlık (ilk görülenler)

ATIF = ("notr", "mesafeli", "yuklu_atif")
# Kimin ağzından kuralları
GERI = 6                  # Ayrılma ekli konuşanın ("Bakan Fidan'dan") ad öbeğinde geriye bakılan kelime
SOZ_UZAKLIK = 10          # Ayrılma ekli kelimeden sonra "açıklama, tepki..." aranan kelime
IKI_NOKTA_EN_UZUN = 8     # İki noktadan önceki bölüm bundan uzunsa konuşan sayılmaz
BAS_ARALIK = 3            # Fiille atıfta konuşan, başlığın ilk bu kadar kelimesinde aranır
AYRILMA = frozenset("den dan ten tan nden ndan".split())
UYELIK = frozenset("li lı lu lü".split())                # "CHP'li": parti üyeliği, hâl eki değil
YONELME_SONU = ("ına", "ine", "una", "üne", "ında", "inde", "unda", "ünde")
HAL_EKI = frozenset("e a ye ya ne na de da te ta nde nda i ı u ü yi yı yu yü ni nı nu nü".split())  # Yönelme, bulunma, belirtme
KONU_EDATI = frozenset("hakkında için ile yönelik ilişkin karşı dahil ve".split())
TAMLAYAN_EKI = frozenset("in ın un ün nin nın nun nün".split())
YONELME_EKI = frozenset("e a ye ya".split())
EDILGEN_AKTARIM = frozenset("açıklandı duyuruldu bildirildi belirtildi edildi sürüldü".split())
AYIRICI = re.compile(r"[.!?:;…|]")
TIRNAK = "\"'“”‘’«»"
SAPKA = str.maketrans("âîû", "aiu")


def kucuk(metin, dil="tr"):
    """Küçük harf; Türkçede I->ı, İ->i. Türkçe karakterler korunur (öldü ile oldu ayrı kalsın)."""
    if dil != "en":
        metin = metin.replace("İ", "i").replace("I", "ı")
    return metin.lower().replace("i̇", "i").translate(SAPKA)


class Kelime:
    __slots__ = ("ad", "ek", "bas", "son", "buyuk")

    def __init__(self, m, dil):
        self.ad, self.ek = kucuk(m.group(1), dil), kucuk(m.group(2) or "", dil)  # Kök ve kesmeden sonraki ek
        self.bas, self.son, self.buyuk = m.start(), m.end(), m.group(1)[0].isupper()


def kelimeler(metin, dil="tr"):
    return [Kelime(m, dil) for m in KELIME.finditer(metin)]


class Kaliplar:
    """{etiket: kalıp listesi} sözlüğünü derler ve bir başlığın kelimelerinde arar."""

    def __init__(self, listeler, dil="tr"):
        self.tam, self.onek = defaultdict(list), defaultdict(list)
        for etiket, liste in listeler.items():
            for kalip in liste:
                sozler = [self._soz(s, dil) for s in kalip.split()]
                ad, onek = sozler[0][:2]
                (self.onek if onek else self.tam)[ad].append((sozler, etiket))
        self.boylar = sorted({len(a) for a in self.onek})

    @staticmethod
    def _soz(soz, dil):
        """(kök, baştan eşleşme, kesme şartı, büyük harf şartı)"""
        onek, kesme = soz.endswith("*"), soz.endswith("'")
        soz = soz.rstrip("*'")
        return kucuk(soz, dil), onek, kesme, soz[0].isupper()

    @staticmethod
    def _uyar(kelime, soz):
        ad, onek, kesme, buyuk = soz
        return ((kelime.ad.startswith(ad) if onek else kelime.ad == ad)
                and (not kesme or kelime.ek) and (not buyuk or kelime.buyuk))

    def bul(self, metin, liste):
        """Çakışmayan eşleşmeler [(ilk kelime, son kelime, etiket)]; aynı yerde uzun kalıp kazanır."""
        sonuc, i = [], 0
        while i < len(liste):
            ad = liste[i].ad
            adaylar = list(self.tam.get(ad, ()))
            for boy in self.boylar:
                if boy > len(ad):
                    break
                adaylar += self.onek.get(ad[:boy], ())
            en_iyi = None
            for sozler, etiket in adaylar:
                n = len(sozler)
                if (i + n <= len(liste) and all(self._uyar(liste[i + j], s) for j, s in enumerate(sozler))
                        and not AYIRICI.search(metin[liste[i].bas:liste[i + n - 1].son])):
                    puan = (n, sum(len(s[0]) for s in sozler))
                    if en_iyi is None or puan > en_iyi[0]:
                        en_iyi = (puan, n, etiket)
            if en_iyi:
                sonuc.append((i, i + en_iyi[1] - 1, en_iyi[2]))
                i += en_iyi[1]
            else:
                i += 1
        return sonuc


class Cozumleyici:
    """Bir dilin başlıklarını işaretler."""

    def __init__(self, sozluk, dil):
        self.dil = dil
        self.gruplar = Kaliplar({g["id"]: g.get(dil, []) for g in sozluk["gruplar"]}, dil)
        self.haric = Kaliplar({"haric": sozluk["haric"].get(dil, [])}, dil)
        agiz = sozluk["agiz"] if dil == "tr" else {}  # "Kimin ağzından" yalnızca Türkçe başlıklarda
        self.aktor = {tur: Kaliplar({tur: agiz.get(tur, [])}) for tur in ("resmi", "muhalefet", "yabanci", "unvan")}
        self.anonim = Kaliplar({"anonim": agiz.get("anonim", [])})
        self.soz_adi = Kaliplar({"soz": agiz.get("soz_adi", [])})
        self.onekler = Kaliplar({"onek": agiz.get("etiket_onek", [])})

    def isaretler(self, baslik, liste):
        cikar = [(a, b) for a, b, _ in self.haric.bul(baslik, liste)]
        return [(a, b, g) for a, b, g in self.gruplar.bul(baslik, liste)
                if not any(a <= d and c <= b for c, d in cikar)]

    # ------------------------------------------------------------ kimin ağzından

    def _etiketsiz(self, baslik, liste):
        """"Son dakika:", "CANLI |" gibi önekleri atlayıp ilk gerçek kelimenin sırasını verir."""
        bas = 0
        while bas < len(liste):
            bulunan = [b for a, b, _ in self.onekler.bul(baslik, liste[bas:bas + 4]) if a == 0]
            if not bulunan:
                break
            son = bas + bulunan[0]
            while son + 1 < len(liste) and liste[son + 1].ad in ("haberi", "haberleri", "haber"):
                son += 1
            if son + 1 >= len(liste) or not re.search(r"[:|.!…\-–—]", baslik[liste[son].son:liste[son + 1].bas]):
                break
            bas = son + 1
        return bas

    def _aktorler(self, baslik, liste):
        """[(ilk, son, tür)]; tür: resmi, muhalefet, yabanci, unvan"""
        return [e for kalip in self.aktor.values() for e in kalip.bul(baslik, liste)]

    @staticmethod
    def _sec(liste, aktorler, ilk, son):
        """Ad öbeğinin (ilk..son kelime) türü: öbeğin sonuna en yakın aktör; yalnızca unvan varsa "resmi"."""
        icinde = [e for e in aktorler if ilk <= e[0] and e[1] <= son]
        belirli = [e for e in icinde if e[2] != "unvan"]
        if belirli:
            e = max(belirli, key=lambda e: (e[1], e[1] - e[0]))
            # "İsrail'de muhalefet lideri": genel "muhalefet" sözü yanında yabancı ad varsa yabancıdır
            if liste[e[0]].ad.startswith("muhalefet") and any(a[2] == "yabanci" for a in belirli):
                return "yabanci", (e[0], e[1])
            return e[2], (e[0], e[1])
        if icinde:
            e = max(icinde, key=lambda e: e[1])
            return "resmi", (e[0], e[1])
        return None, None

    @staticmethod
    def _obek_basi(baslik, liste, aktorler, i, alt):
        """i. kelimeyle biten ad öbeğinin ilk kelimesi (büyük harfli, araya noktalama ya da hâl eki girmeden).

        Son kelime aktör değilse tamlayan eki de öbeği keser: "Trump'ın Nvidia'dan" Trump'ın sözü değildir.
        """
        sondaki_aktor = any(a <= i <= b for a, b, _ in aktorler)
        j = i
        while j > alt and i - j < GERI:
            once = liste[j - 1]
            if (not once.buyuk or once.ek in HAL_EKI or once.ad.endswith(YONELME_SONU)
                    or (once.ek in TAMLAYAN_EKI and not sondaki_aktor)
                    or re.search(r"[.!?:;,…|\-–—\"“”]", baslik[once.son:liste[j].bas])):
                break
            j -= 1
        return j

    def _ayrilma(self, baslik, liste, aktorler, alt, ust, soz_sart):
        """"X'ten açıklama" kalıbı: (tür, aktör aralığı) ya da None. Söz adına en yakın ayrılma ekli kelime konuşandır."""
        sozler = [a for a, _, _ in self.soz_adi.bul(baslik, liste)]
        adaylar = []  # (söz adına uzaklık, kelime sırası)
        for i in range(alt, ust):
            k = liste[i]
            ekli = (not k.ek and k.ad.endswith(("dan", "den", "tan", "ten"))
                    and any(e[0] <= i <= e[1] for e in aktorler))  # "Bakanlıktan", "Muhalefetten"
            if not (k.ek in AYRILMA or ekli):
                continue
            uzaklik = min((s - i for s in sozler if i < s <= i + SOZ_UZAKLIK), default=None)
            if uzaklik is not None or not soz_sart:
                adaylar.append((uzaklik or 0, i))
        for _, i in sorted(adaylar):
            tur, yer = self._sec(liste, aktorler, self._obek_basi(baslik, liste, aktorler, i, alt), i)
            if tur:
                return tur, yer
            if soz_sart and liste[i].buyuk:
                return "diger", None
        return None

    def _iki_nokta(self, baslik, liste, aktorler, alt):
        """"X: ..." kalıbı: (tür, aktör aralığı) ya da None."""
        m = re.compile(r":(?!\d)").search(baslik, liste[alt].bas)
        if not m:
            return None
        ust = next((i for i in range(alt, len(liste)) if liste[i].bas > m.start()), len(liste))
        if not 0 < ust - alt <= IKI_NOKTA_EN_UZUN:
            return None
        son = liste[ust - 1]
        sonra = baslik[m.end():].lstrip()
        alinti = sonra[:1] in tuple(TIRNAK) and len(sonra.split()) >= 3  # Tek kelimelik tırnak çoğu kez ad
        # "Erdoğan'dan Özel'e: ..." konuşandır; "İran'dan Kuveyt'e saldırı: ..." değil (söz adı da tırnak da yok)
        if alinti or son.ek in YONELME_EKI or son.ek in AYRILMA:
            bulunan = self._ayrilma(baslik, liste, aktorler, alt, ust, False)
            if bulunan:
                return bulunan
        if (not son.ek or son.ek in UYELIK) and not self.soz_adi.bul(baslik, [son]):
            for a, b, tur in aktorler:
                if a < alt or b >= ust:
                    continue
                bitiyor = b == ust - 1
                # "AK Parti Sözcüsü Çelik", "CHP'li Ali Mahir Başarır": unvan ya da üyelikten sonra ad gelir
                unvanli = (tur == "unvan" or liste[b].ek in UYELIK or liste[b].ad.endswith("partili")) \
                    and ust - 1 - b <= 3 and all(k.buyuk for k in liste[b + 1:ust])
                if bitiyor or unvanli:
                    return self._sec(liste, aktorler, alt, ust - 1)
        if alinti:
            return "diger", None
        return None

    @staticmethod
    def _konu_mu(baslik, liste, aktorler, b):
        """"Yavaş hakkında ...": aktör konuşan değil konudur. Araya noktalama ya da başka aktör girerse sayılmaz."""
        for i in range(b + 1, min(b + 3, len(liste))):
            if re.search(r"[,.!?:;…|]", baslik[liste[i - 1].son:liste[i].bas]) or any(a == i for a, _, _ in aktorler):
                return False
            if liste[i].ad in KONU_EDATI:
                return True
        return False

    def _bastaki(self, baslik, liste, aktorler, alt, atif):
        """Başlık yalın bir aktörle başlayıp sonrasında etken bir aktarma fiili varsa konuşan odur."""
        fiiller = [(a, b) for a, b, g in atif
                   if liste[b].ad.endswith(("dı", "di", "du", "dü", "tı", "ti", "tu", "tü", "yor", "dılar", "diler"))
                   and liste[b].ad not in EDILGEN_AKTARIM]
        if not fiiller:
            return None
        for a, b, tur in sorted(aktorler):
            if not alt <= a < alt + BAS_ARALIK or (liste[b].ek and liste[b].ek not in UYELIK):
                continue
            if self._konu_mu(baslik, liste, aktorler, b) or not any(f[0] > b for f in fiiller):
                continue
            return self._sec(liste, aktorler, alt, b)
        return None

    def agiz(self, baslik, liste, isaret):
        """(tür ya da None, konuşan aktörün kelime aralığı ya da None). None: başlıkta aktarma işareti yok."""
        if self.dil != "tr" or not liste:
            return None, None
        anonim = self.anonim.bul(baslik, liste)
        if anonim:
            return "anonim", (anonim[0][0], anonim[0][1])
        alt = self._etiketsiz(baslik, liste)
        if alt >= len(liste):
            return None, None
        atif = [e for e in isaret if e[2] in ATIF]
        # "... iddiasıyla 8 kişi tutuklandı": suçlamayı adlandırır, başlığı iddia olarak sunmaz
        mesafeli = any(e[2] == "mesafeli" and liste[e[0]].ad != "iddiasıyla" for e in atif)
        if liste[alt].ad in ("iddia", "iddiaya") and baslik[liste[alt].son:].lstrip()[:1] in (":", "|"):
            return "iddia", None
        aktorler = self._aktorler(baslik, liste)
        bulunan = (self._ayrilma(baslik, liste, aktorler, alt, len(liste), True)
                   or self._iki_nokta(baslik, liste, aktorler, alt)
                   or self._bastaki(baslik, liste, aktorler, alt, atif))
        if bulunan and not (bulunan[0] == "diger" and mesafeli):
            return bulunan
        if mesafeli:
            return "iddia", None
        return ("diger", None) if any(liste[a].ad != "iddiasıyla" for a, _, _ in atif) else (None, None)

    # ------------------------------------------------------------ çıktı

    def coz(self, baslik):
        """(parçalar, ağız): parçalar düz metinler ve [metin, grup] çiftleridir; birleşince başlığın kendisidir."""
        liste = kelimeler(baslik, self.dil)
        isaret = self.isaretler(baslik, liste)
        tur, yer = self.agiz(baslik, liste, isaret)
        if yer and not any(a <= yer[1] and yer[0] <= b for a, b, _ in isaret):
            isaret = [*isaret, (yer[0], yer[1], "ses")]
        parcalar, son = [], 0
        for a, b, grup in sorted(isaret):
            bas, bit = liste[a].bas, liste[b].son
            if bas > son:
                parcalar.append(baslik[son:bas])
            parcalar.append([baslik[bas:bit], grup])
            son = bit
        if son < len(baslik):
            parcalar.append(baslik[son:])
        return parcalar, tur


# ---------------------------------------------------------------- olaylar

def temsili_baslik(uyeler):
    """Diğer başlıklarla en çok ortak kökü olan; tamamı büyük harf olmayan ve kısa olan öne geçer."""
    kokler = [{duz(m.group(1))[:5] for m in KELIME.finditer(h["baslik"])} - DURAK for h in uyeler]
    sayim = Counter(k for kume in kokler for k in kume)

    def puan(i):
        ortak_kok = sum(sayim[k] - 1 for k in kokler[i]) / (len(kokler[i]) + 4)  # +4: tek kelimelik başlık seçilmesin
        return not uyeler[i]["baslik"].isupper(), ortak_kok, -len(uyeler[i]["baslik"])

    return uyeler[max(range(len(uyeler)), key=puan)]["baslik"]


def olaylari_bul(haberler, kaynaklar):
    """[(kimlik, dil, zaman sırasıyla haberler, kaynak sayısı)]; spor, magazin ve arama kalıbı olaylar hariç."""
    haric = KapsamaSozlugu()
    gruplar = defaultdict(list)
    for h in haberler:
        gruplar[h["grup"]].append(h)
    sonuc = []
    for kimlik, uyeler in gruplar.items():
        adet = len({h["kaynak"] for h in uyeler})
        if adet < EN_AZ_KAYNAK:
            continue
        dil = kaynaklar[uyeler[0]["kaynak"]]["dil"]
        if dil in LISTE and not haric.haric_mi(uyeler, dil):
            sonuc.append((kimlik, dil, sorted(uyeler, key=lambda h: (h["tarih"], h["id"])), adet))
    return sonuc


def listelenecekler(olaylar):
    secilen = {}
    for dil, (genis, yeni) in LISTE.items():
        dilde = [o for o in olaylar if o[1] == dil]
        for o in (sorted(dilde, key=lambda o: (o[3], o[2][0]["tarih"], o[0]), reverse=True)[:genis]
                  + sorted(dilde, key=lambda o: (o[2][0]["tarih"], o[0]), reverse=True)[:yeni]):
            secilen[o[0]] = o
    return sorted(secilen.values(), key=lambda o: (o[3], o[2][0]["tarih"], o[0]), reverse=True)


def olay_ciktisi(olay, cozumleyici):
    kimlik, dil, uyeler, adet = olay
    sayac, satirlar = Counter(), []
    for h in uyeler:
        sayac[h["kaynak"]] += 1
        if sayac[h["kaynak"]] > KAYNAK_BASINA:
            continue
        parcalar, agiz = cozumleyici.coz(h["baslik"])
        satir = {"k": h["kaynak"], "z": h["tarih"], "l": h["link"], "p": parcalar}
        if agiz:
            satir["a"] = agiz
        if h.get("tur") == "kose":
            satir["kose"] = True
        satirlar.append(satir)
    fazla = {k: n - KAYNAK_BASINA for k, n in sayac.items() if n > KAYNAK_BASINA}
    return {"id": kimlik, "dil": dil, "zaman": uyeler[0]["tarih"], "baslik": temsili_baslik(uyeler),
            "kaynak": adet, "satirlar": satirlar, **({"fazla": fazla} if fazla else {})}


def uret(veri):
    sozluk = ortak.json_oku(SOZLUK)
    haberler = canli_haberler(veri)
    olaylar = olaylari_bul(haberler, veri.kaynaklar)
    cozumleyici = {dil: Cozumleyici(sozluk, dil) for dil in LISTE}
    listelenen = [olay_ciktisi(o, cozumleyici[o[1]]) for o in listelenecekler(olaylar)]
    gecen = {s["k"] for o in listelenen for s in o["satirlar"]}
    return {
        "pencere": veri.pencere(GUN, haberler),
        "ayar": {"gun": GUN, "en_az_kaynak": EN_AZ_KAYNAK, "kaynak_basina": KAYNAK_BASINA},
        "olay": {"toplam": len(olaylar), "dil": dict(Counter(o[1] for o in olaylar))},
        "kumeler": sozluk["kumeler"],
        "gruplar": [{a: g[a] for a in ("id", "kume", "ad", "aciklama", "tr", "en")} for g in sozluk["gruplar"]],
        "agiz": {a: sozluk["agiz"][a] for a in ("turler", "resmi", "muhalefet", "yabanci", "unvan", "anonim", "soz_adi")},
        "haric": sozluk["haric"],
        "kaynaklar": [{"id": k, "ad": b["ad"], "sahiplik": b["sahiplik"]}
                      for k, b in veri.kaynaklar.items() if k in gecen],
        "olaylar": listelenen,
    }
