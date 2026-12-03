"""Resmî Gazete ve medya gündemi: yayımlanan maddelerin kaçı taradığımız beslemelerde haber oldu?

Her madde, yayımlandığı gün (Türkiye saati) ve sonraki iki günün Türkçe haberleriyle karşılaştırılır. Maddenin
başlığından kalıp kelimeler (yönetmelik, değişiklik, hakkında…) atılır; kalan ayırt edici kelime köklerinin
kaçının, hangi nadirlikte, haberin başlık ve özetinde geçtiğine bakılır. Haber Resmî Gazete'yi ya da maddenin
türünü (kanun, yönetmelik…) anıyorsa eşik daha düşüktür (AYAR); düzenlemenin adını aynen anan haber doğrudan
sayılır. Atama kararlarının başlığı konu belirtmediği için ayrı kural vardır; yargı kararları ve yalnız karar
numarası veren başlıklar eşleştirilmez.

Maddeler resmi_gazete.py'nin yazdığı site/veri/resmigazete.json'dan ve arşivin resmigazete/ klasöründen okunur.
Çıktıdaki alanlar: maddeler[{id,g(sayının günü),m(mükerrer no),tur,b(başlık),l,k(kurum),
d(haber|yok|acik|veri|disi),s(karşılaştırmaya girer mi),n(kaynak sayısı),adet,ikiz?,a(arama kelimeleri),
haberler[{k(kaynak),b,l,t,rg(Resmî Gazete'yi anıyor)}]}]
"""

import math
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta

from analiz import ortak
from analiz.teyit import SOZCUK, kok, sadele
from gruplama import DURAK, parcala
from topla import RESMIGAZETE_DOSYASI, TURKIYE, iso, iso_oku

AYAR = {
    "gun": 21,               # Panele giren sayıların yaşı (haber sayısı arttıkça hesap süresi de uzar)
    "pencere_gun": 3,        # Yayım günü ve sonraki iki gün
    "en_az_gun_haber": 500,  # Penceredeki her günde bundan az Türkçe haber varsa "bulunamadı" denmez
    "kapsam_gazete": 0.45,   # Haber Resmî Gazete'yi anıyorsa: en az iki ortak kelime ve bu ağırlıklı pay ...
    "agirlik_gazete": 14,    # ... ya da uzun başlıklarda en az üç ortak kelimenin bu toplam nadirlik ağırlığı
    "kapsam_tur": 0.60,      # Yalnız maddenin türünü anıyorsa: en az iki ortak kelime ve bu pay
    "kapsam_diger": 0.75,    # İkisini de anmıyorsa: en az üç ortak kelime ve bu pay ...
    "agirlik_diger": 20,     # ... ya da en az dört ortak kelime, bu ağırlık ve ikisi çok nadir kelime
    "nadir": 0.02,           # Ortak kelimelerden en az biri, haberlerin en çok bu kadarında geçmeli
    "cok_nadir": 0.005,
    "az_veri": 10,           # Bundan az maddeye dayanan oran "az veri" diye işaretlenir
}
# Kaynak listeleri bugünkü halini aldı; daha önceki pencereler daha dar bir taramayla karşılaştırılır.
GENIS_TARAMA = "2026-12-03T02:50:00Z"
OZET_KELIME = 40
HABER_SINIRI = 12  # Madde başına listelenen en fazla haber

TURLER = {
    "kanun": "Kanun", "karar": "Cumhurbaşkanı kararı", "kararname": "Cumhurbaşkanlığı kararnamesi",
    "andlasma": "Uluslararası anlaşma", "yonetmelik": "Yönetmelik", "atama": "Atama kararı", "teblig": "Tebliğ",
    "genelge": "Genelge", "tbmm": "TBMM kararı", "kurul": "Kurul kararı", "yargi": "Yargı kararı", "diger": "Diğer",
}
# Haberin maddeyi tür adıyla andığını gösteren kelimeler (sadeleştirilmiş metinde)
TUR_SOZU = {
    "kanun": r"kanun|yasa(?:si|yla|da)?\b", "karar": r"karar", "kararname": r"kararname",
    "andlasma": r"anlasma|andlasma|mutabakat", "yonetmelik": r"yonetmeli", "teblig": r"teblig(?!at)",
    "genelge": r"genelge", "tbmm": r"meclis|tbmm", "kurul": r"karar", "diger": r"karar",
}
# Adı aynen anıldığında maddeyi tek başına gösteren düzenleme adları: "… yönetmeliği", "… tebliği", "… kanunu"
AD_SOZU = {"kanun": "kanun", "yonetmelik": "yonetmeli", "teblig": "teblig"}
# Anlaşma haberleri çoğunlukla görüşmeleri anlatır; yayımlanan onayı gösteren bir söz aranır.
ONAY_SOZU = re.compile(r"anlasma\w* onayla|onaylanmasi|yururluge gir")
ARA_BASLIK = re.compile(r"\)\s+([A-ZÇĞİÖŞÜ][a-zçğıöşüâîû ]{3,60}?)\s+MADDE 1\b")  # Tebliğ metnindeki konu satırı
GENEL_BASLIK = re.compile(r"amac|kapsam|dayanak|tanim|baslang|yururlu")
RESMI_GAZETE = re.compile(r"\bresmi gazete")
ATAMA_SOZU = re.compile(r"\batama|\batan(?:di|an|mis|acak)|gorevden al")
ATAMA_KARARI = re.compile(r"\batama(?:lar)? karar")
NUMARALI = re.compile(r"tarihli ve [\d ve]+ sayili")  # "… Kurulunun 26/11/2026 Tarihli ve 15074 Sayılı Kararı"
UNIVERSITE = re.compile(r"^(.{3,60}?) universitesi")

# Mevzuat başlıklarının kalıp kelimeleri: maddenin konusunu ayırt etmez.
KALIP = frozenset(map(kok, """
yonetmelik yonetmeligi yonetmelikte degisiklik degistirilmesi degistirilmesine yapilmasi yapilmasina yapilan dair
hakkinda hakkindaki iliskin karar karari kararlar kararlari kararin sayili sayisi tarihli teblig tebligi tebligde
kanun kanunu kanunun kanununun genelge genelgesi ilgili ekli yururluge yururlukten konulmasi kaldirilmasi
kaldirilmasina kapsaminda bazi esas esaslar esaslari uygulama uygulanmasi uygulanmak merkez merkezi
arastirma madde maddesi maddesinin maddelerinin fikra fikrasi fikrasinda fikrasinin bendi birinci ikinci ucuncu
dorduncu besinci inci uncu ncu nci yer alan belirlenmesi belirtilen belirlenen onaylanmasi onaylanmasinin uygun
bulunduguna hukumet hukumeti cumhuriyet cumhuriyeti cumhurbaskani cumhurbaskanligi arasinda arasindaki alaninda
alanindaki mutabakat zapti zaptinin isbirligi isbirligine anlasma anlasmasi anlasmasinin andlasma genel mudurlugu
mudurlugune baskanligi baskanligina bakanligi kurum kurumu kurulus kuruluslari kurulu kurulunun anonim sirketi
tarafindan turkiye turk ait sira seri uzere olarak olan edilen edilmesi edilmesine edilecek tespit icin ana
hukumleri hukumlerinin yeniden listesi ayina yili gosterilen ayri her ile dahil ilinde illerinde ilcesi mahallesi
sayida bilgisi bilgileri haritada soz konusu isabet eden seklinde suretiyle icerisinde uyarinca birlikte adina
tarihinde imzalanan ilisik bakimindan amaciyla nedeniyle meydana gelen ihtiyacinin karsilanmasi bulunan kurulan
bagli
""".split()))
# "usul" tek başına anlamlıdır (Vergi Usul Kanunu), "usul ve esaslar" değil. Kesme işaretinden sonrası ektir.
ATILAN = re.compile(r"[Uu]sul(?:ü)? ve [Ee]sas\w*|(?<=[\w)])[’'][a-zçğıöşü]+")


def ayirt_ediciler(baslik):
    """Başlığın konuyu ayırt eden kelimeleri: {kök: başlıkta yazıldığı biçim}, başlık sırasıyla."""
    sonuc = {}
    for m in re.finditer(r"[^\W\d_]{3,}", ATILAN.sub(" ", baslik)):
        sade = sadele(m[0])
        if sade not in DURAK and kok(sade) not in KALIP and not re.fullmatch(r"[ivxl]+", sade):
            sonuc.setdefault(kok(sade), m[0])
    return sonuc


class Haber:
    def __init__(self, haber):
        baslik = sadele(haber["baslik"])
        ozet = " ".join(haber.get("ozet", "").split()[:OZET_KELIME])
        self.haber, self.zaman = haber, iso_oku(haber["tarih"])
        baslik_sozleri, ozet_sozleri = SOZCUK.findall(baslik), SOZCUK.findall(sadele(ozet))
        self.metin = " ".join(baslik_sozleri + ozet_sozleri)
        self.baslik = set(map(kok, baslik_sozleri))
        self.kokler = self.baslik | set(map(kok, ozet_sozleri))
        self.gazete = bool(RESMI_GAZETE.search(self.metin))


def duzenleme_adi(tur, sade):
    """Düzenlemenin başlıktaki adı ("tahsilat genel teblig") için arama deseni; ad çok kısaysa None."""
    soz = AD_SOZU.get(tur)
    bulunan = soz and re.match(rf"(?:\d+ )?(.*?\b{soz})", sade)
    return re.compile(r"\b" + re.escape(bulunan[1])) if bulunan and len(bulunan[1].split()) >= 3 else None


class Madde:
    """Bir Resmî Gazete maddesinin karşılaştırmada kullanılan özellikleri."""

    def __init__(self, madde):
        sade = " ".join(SOZCUK.findall(sadele(madde["baslik"])))
        self.tur = madde["tur"] if madde["tur"] in TURLER else "diger"
        self.kelimeler = ayirt_ediciler(madde["baslik"])
        universite = UNIVERSITE.match(sade) if self.tur == "yonetmelik" else None
        # Üniversite yönetmeliklerinde üniversitenin adı haberde aynen geçmelidir.
        self.universite = universite[0] if universite else None
        self.ad = duzenleme_adi(self.tur, sade)
        ara = ARA_BASLIK.search(madde.get("metin", "")[:300]) if self.tur == "teblig" else None
        if ara and len(ara[1].split()) >= 2 and not GENEL_BASLIK.search(sadele(ara[1])):  # ör. "Tecil faizi"
            konu = r"\b" + re.escape(" ".join(SOZCUK.findall(sadele(ara[1])))[:-1])
            self.ad = re.compile(f"{self.ad.pattern}|{konu}" if self.ad else konu)
            for k, bicim in ayirt_ediciler(ara[1]).items():
                self.kelimeler.setdefault(k, bicim)
        # Başlıkta tek ayırt edici kelime kaldıysa haberde türün hemen yanında geçmelidir ("Kızılay Kanunu").
        self.tek = None
        if len(self.kelimeler) == 1 and self.tur in TUR_SOZU:
            soz = sadele(next(iter(self.kelimeler.values())))
            self.tek = re.compile(rf"\b{soz}\w* (?:\w+ )?(?:{TUR_SOZU[self.tur]})")
        self.hakim = "hakimler ve savcilar" in sade
        self.yargitay = "yargitay uye" in sade
        if self.tur == "yargi":
            self.disi = "yargi"  # Başlık yalnız mahkeme ve dosya numarası verir
        elif self.tur == "kurul" and NUMARALI.search(sade):
            self.disi = "numara"
        elif self.tur != "atama" and not self.kelimeler:
            self.disi = "kalip"
        else:
            self.disi = None

    def arama(self):
        """Elle doğrulama aramasında kullanılacak kelimeler."""
        return " ".join(list(self.kelimeler.values())[:6])


def atama_eslesir(madde, haber):
    if not ATAMA_SOZU.search(haber.metin) or not (haber.gazete or ATAMA_KARARI.search(haber.metin)):
        return False
    if madde.hakim:
        return bool(re.search(r"\bhakim|\bsavci|\bhsk\b", haber.metin))
    if madde.yargitay:
        return "yargitay" in haber.metin and bool(re.search(r"\buye", haber.metin))
    return True


def eslesir(madde, haber, olcu):
    """Haber bu maddeyi anlatıyor sayılırsa ortak kelimelerin ağırlıklı payı, değilse None.

    olcu: ({kök: nadirlik ağırlığı}, nadir kökler, çok nadir kökler)
    """
    if madde.tur == "atama":
        return 1.0 if atama_eslesir(madde, haber) else None
    if madde.tur == "andlasma" and not (haber.gazete or ONAY_SOZU.search(haber.metin)):
        return None
    if madde.ad and madde.ad.search(haber.metin):
        return 1.0
    idf, nadir, cok_nadir = olcu
    ortak_kok = [k for k in madde.kelimeler if k in haber.kokler]
    if not ortak_kok or nadir.isdisjoint(ortak_kok):
        return None
    if madde.universite and madde.universite not in haber.metin:
        return None
    agirlik = sum(idf[k] for k in ortak_kok)
    pay = agirlik / sum(idf[k] for k in madde.kelimeler)
    if len(madde.kelimeler) == 1:
        return pay if madde.tek and madde.tek.search(haber.metin) else None
    adet, baslikta = len(ortak_kok), sum(k in haber.baslik for k in ortak_kok)
    tur = bool(re.search(TUR_SOZU[madde.tur], haber.metin))
    if haber.gazete and tur and adet >= 2 and pay >= AYAR["kapsam_gazete"]:
        return pay
    if not baslikta:  # Bundan sonraki yollarda haberin başlığı da konuyu anmalı
        return None
    if haber.gazete:
        gecer = ((adet >= 2 and pay >= AYAR["kapsam_gazete"])
                 or (adet >= 3 and agirlik >= AYAR["agirlik_gazete"]))
    else:
        gecer = ((tur and adet >= 2 and pay >= AYAR["kapsam_tur"])
                 or (adet >= 3 and pay >= AYAR["kapsam_diger"])
                 or (adet >= 4 and baslikta >= 2 and agirlik >= AYAR["agirlik_diger"]
                     and len(cok_nadir.intersection(ortak_kok)) >= 2))
    return pay if gecer else None


def eslestir(maddeler, haberler):
    """[(sayı günü, Madde)] için her birine uyan haberler: [[(pay, Haber)]] aynı sırayla."""
    adaylar = sorted((Haber(h) for h in haberler), key=lambda a: (a.zaman, a.haber["id"]))
    df = Counter(k for a in adaylar for k in a.kokler)
    n = len(adaylar) + 1
    aranan = {k for _, m in maddeler for k in m.kelimeler}
    idf = {k: math.log(n / (df[k] + 1)) for k in aranan}
    olcu = (idf, {k for k in aranan if df[k] <= AYAR["nadir"] * n},
            {k for k in aranan if df[k] <= AYAR["cok_nadir"] * n})
    gunler = defaultdict(list)
    for a in adaylar:
        gunler[ortak.tr_gun(a.zaman)].append(a)

    sonuc = []
    for gun, madde in maddeler:
        bulunan = []
        if not madde.disi:
            # Atama başlıkları her gün aynıdır; yalnız yayım gününün haberleri o sayıya bağlanabilir.
            for g in pencere_gunleri(gun)[:1 if madde.tur == "atama" else None]:
                bulunan += [(pay, a) for a in gunler.get(g, ()) if (pay := eslesir(madde, a, olcu)) is not None]
        sonuc.append(bulunan)
    # Aynı konu art arda sayılarda çıkabiliyor (ör. kamulaştırma kararları): haber, uyduğu en yeni sayıya bağlanır.
    en_yeni = {}
    for (gun, _), bulunan in zip(maddeler, sonuc):
        for _, a in bulunan:
            en_yeni[a.haber["id"]] = max(gun, en_yeni.get(a.haber["id"], gun))
    return [[c for c in bulunan if en_yeni[c[1].haber["id"]] == gun] for (gun, _), bulunan in zip(maddeler, sonuc)]


def pencere_gunleri(gun):
    ilk = datetime.strptime(gun, "%Y-%m-%d")
    return [(ilk + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(AYAR["pencere_gun"])]


def sayilari_yukle(veri):
    """Arşiv ve canlı dosyadaki sayılar; aynı sayının canlı (daha yeni) kaydı geçerlidir."""
    canli = ortak.json_oku(RESMIGAZETE_DOSYASI, {})
    sayilar = {s["id"]: s for s in [*ortak.jsonl_oku(veri.arsiv, "resmigazete"), *canli.get("sayilar", [])]
               if not s.get("yok")}
    return sayilar, canli.get("durum", {})


def uret(veri):
    sayilar, durum = sayilari_yukle(veri)
    sinir = str(veri.simdi.astimezone(TURKIYE).date() - timedelta(days=AYAR["gun"]))
    sayilar = sorted((s for s in sayilar.values() if s["tarih"] >= sinir),
                     key=lambda s: (s["tarih"], s["mukerrer"]), reverse=True)

    gun = AYAR["gun"] + AYAR["pencere_gun"]
    haberler = [h for h in veri.haberler(gun) if veri.kaynaklar.get(h["kaynak"], {}).get("dil") == "tr"]
    gun_haber = Counter(ortak.tr_gun(h["tarih"]) for h in haberler)
    liste = [(s, m, Madde(m)) for s in sayilar for m in s["maddeler"]]
    eslesmeler = eslestir([(s["tarih"], o) for s, _, o in liste], haberler)

    ikiz = Counter((s["tarih"], o.tur, frozenset(o.kelimeler)) for s, _, o in liste if not o.disi)
    cikti, turler = [], defaultdict(Counter)
    kaynak_madde, kaynak_haber = Counter(), defaultdict(set)
    for (sayi, ham, madde), bulunan in zip(liste, eslesmeler):
        gunler = pencere_gunleri(sayi["tarih"])
        bitis = datetime.strptime(gunler[-1], "%Y-%m-%d").replace(tzinfo=TURKIYE) + timedelta(days=1)
        kapali = veri.simdi >= bitis
        # Penceresi dolmamış sayıda yalnız geçmiş günlerin verisi aranır.
        veri_var = all(gun_haber[g] >= AYAR["en_az_gun_haber"]
                       for g in gunler if g < ortak.tr_gun(veri.simdi))
        if madde.disi:
            durumu = "disi"
        elif bulunan:
            durumu = "haber"
        elif not veri_var:
            durumu = "veri"
        else:
            durumu = "yok" if kapali else "acik"
        # Orana yalnız penceresi dolmuş ve verisi yeterli maddeler girer; erken bulunanlar oranı şişirmesin.
        sayilir = durumu in ("haber", "yok") and kapali and veri_var
        sirali = sorted(bulunan, key=lambda c: (not c[1].gazete, -c[0], c[1].zaman))
        secilen, gorulen = [], set()
        for _, a in sirali:  # Önce her kaynaktan bir haber
            if a.haber["kaynak"] not in gorulen:
                gorulen.add(a.haber["kaynak"])
                secilen.append(a)
        secilen += [a for _, a in sirali if a not in secilen]
        secilen = sorted(secilen[:HABER_SINIRI], key=lambda a: (a.zaman, a.haber["id"]))
        turler[madde.tur][durumu] += 1
        if sayilir:
            turler[madde.tur]["payda"] += 1
            turler[madde.tur]["pay"] += durumu == "haber"
            turler[madde.tur]["kaynak"] += len(gorulen)
        for k in gorulen:
            kaynak_madde[k] += 1
        for _, a in bulunan:
            kaynak_haber[a.haber["kaynak"]].add(a.haber["id"])
        cikti.append({
            "id": ham["id"], "g": sayi["tarih"], "m": sayi["mukerrer"], "tur": madde.tur, "b": ham["baslik"],
            "l": ham["link"], "k": ham.get("kurum", ""), "d": durumu, "s": sayilir,
            **({"neden": madde.disi} if madde.disi else {"a": madde.arama()}),
            "n": len(gorulen), "adet": len(bulunan),
            # Aynı sayıda başlığı aynı kelimelere inen başka madde varsa haberin hangisini anlattığı ayrılamaz.
            **({"ikiz": True} if bulunan and ikiz[sayi["tarih"], madde.tur, frozenset(madde.kelimeler)] > 1 else {}),
            "haberler": [{"k": a.haber["kaynak"], "b": a.haber["baslik"], "l": a.haber["link"], "t": a.haber["tarih"],
                          "rg": a.gazete} for a in secilen],
        })

    ilk = min((s["tarih"] for s in sayilar), default=None)
    sayilan = [h for h in haberler if ilk and ortak.tr_gun(h["tarih"]) >= ilk]
    return {
        "pencere": {**veri.pencere(AYAR["gun"], sayilan),
                    "baslangic": iso(datetime.strptime(ilk, "%Y-%m-%d").replace(tzinfo=TURKIYE)) if ilk else None},
        "ayar": AYAR,
        "genis_tarama": GENIS_TARAMA,
        "dar_tarama": sum(c["s"] and c["g"] < ortak.tr_gun(GENIS_TARAMA) for c in cikti),  # Orana girenlerden
        "okuma": {k: durum[k] for k in ("zaman", "basarili", "red", "bekleyen") if k in durum},
        "sayi": len(sayilar),
        "turler": [{"id": t, "ad": ad, **{a: turler[t][a] for a in
                                          ("haber", "yok", "acik", "veri", "disi", "payda", "pay", "kaynak")}}
                   for t, ad in TURLER.items() if t in turler],
        "kaynaklar": [{"id": k, "ad": veri.kaynaklar[k]["ad"], "sahiplik": veri.kaynaklar[k]["sahiplik"],
                       "madde": adet, "haber": len(kaynak_haber[k])} for k, adet in kaynak_madde.most_common()],
        "maddeler": cikti,
    }
