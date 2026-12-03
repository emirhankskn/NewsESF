"""Teyit bağlantısı: doğrulama yazıları, konuları ve aynı iddiayı anlatan haber başlıkları.

Eşleştirme bilinçli olarak dardır, çünkü yanlış eşleşme bir habere ona ait olmayan bir hüküm yapıştırmak demektir.
İddia (doğrulama yazısının başlığı) ile ±10 gün içindeki Türkçe haberin başlık ve özeti karşılaştırılır; bütün
koşullar birlikte aranır (AYAR). Görsel ve video iddiaları eşleştirilmez: aynı olayı anlatan bir haberin aynı
görüntüyü kullanıp kullanmadığı metinden anlaşılamaz.

Yazılar dogrulama.py'nin yazdığı site/veri/teyit.json'dan ve arşivin teyit/ klasöründen okunur.
Çıktıdaki alanlar: yazilar[{id,s(site),b(başlık),l,t,h(hüküm),k(yanlis|dogru|diger|""),g(görsel iddiası),
kn[konu],adet,haberler[{id,k(kaynak),b,l,t,z(benzerlik)}],idler?[haber id]}]. Ana sayfadaki kart rozeti de bu
dosyadan okunur (uygulama.js: siteler, yazilar[].s,b,l,h,k,idler).
"""

import math
import re
from collections import Counter, defaultdict
from datetime import timedelta
from functools import lru_cache

from analiz import ortak
from analiz.gundem import SOZLUK, Arama
from dogrulama import KAYNAKLAR
from gruplama import DURAK, TURKCE, buyuk_harf_orani, gramlar, parcala
from topla import TEYIT_DOSYASI, iso, iso_oku

AYAR = {
    "yazi_gun": 30,       # Panele ve eşleştirmeye giren yazıların yaşı
    "aralik_gun": 10,     # Haber, yazının yayınından en çok bu kadar gün önce ya da sonra olabilir
    "en_az_kelime": 3,    # İddiada bundan az ayırt edici kelime varsa eşleştirilmez
    "en_fazla_eksik": 1,  # İddianın haberde bulunmayabilecek kelime sayısı
    "son_kelime": 2,      # İddianın son bu kadar kelimesi (çoğunlukla eylem) haberde mutlaka geçmeli
    "kapsam": 0.85,       # Haberin başlık + özetinde bulunan kelimelerin nadirlik ağırlıklı payı
    "baslik_kapsami": 0.5,
    "benzerlik": 0.30,    # Karakter 3–5 gram TF-IDF kosinüsü (iddia ile başlık ya da başlık + özet)
    "nadir": 0.02,        # En az bir ortak özel isim, haberlerin en çok bu kadarında geçen bir isim olmalı
}
DERLEM_GUN = 7      # Kelime nadirliği bu kadar günlük haberden hesaplanır
OZET_KELIME = 40
HABER_SINIRI = 15   # Yazı başına listelenen en fazla haber

SOZCUK = re.compile(r"[a-z0-9]+")  # Sadeleştirilmiş metnin kelimeleri
COGUL_EKI = re.compile(r"^(\w{4,}?)l[ae]r\w*$")
YUMUSAMA = str.maketrans("gb", "kp")  # yasak / yasağı, kitap / kitabı (Türkçe karakterler sadeleşmiş halde)


@lru_cache(maxsize=200_000)
def kok(sade):
    """Sadeleştirilmiş kelimenin karşılaştırma kökü: çoğul eki ve sonrası atılır, ilk 5 harf kalır."""
    bulunan = COGUL_EKI.match(sade)
    k = (bulunan[1] if bulunan else sade)[:5]
    return k[:4] + k[4:].translate(YUMUSAMA)


# İddia cümlesinin kalıp kelimeleri: iddianın içeriğini ayırt etmez.
KALIP = frozenset(map(kok, """
iddia dogru gercek yanlis video videoda fotograf goruntu gorsel paylasim paylasilan sanilan sanilarak ait gosteriyor
gosterdigi gorulen goruldugu oldugu olan soyledi soyledigi dedi dedigi dediği aciklama aciklamasi acikladigi uydurma
uydurulan kurgu sosyal medya hesap hesabi edildi edilen ettigi eden yapildigi yapilan verdigi cikan ciktigi ileri
surulen surdugu belirtilen
""".split()))
GORSEL_IDDIA = re.compile(r"\b(video|fotograf|goruntu|gorsel|montaj|illustrasyon|karikatur|ses kayd|goster|goruld)")


def sadele(metin):
    return metin.replace("İ", "i").replace("I", "ı").lower().translate(TURKCE)


def gorsel_iddiasi(yazi):
    return bool(GORSEL_IDDIA.search(sadele(f"{yazi['baslik']} {yazi.get('iddia', '')}")))


def icerik_kelimeleri(kelimeler):
    return [k for k in kelimeler if k[0] not in DURAK and kok(k[0]) not in KALIP]


class Derlem:
    """Kelime ve gram nadirliği ile özel isim tahmini."""

    def __init__(self, haberler):
        self.n = len(haberler) + 1
        self.kok_df, self.gram_df = Counter(), Counter()
        ozetler = []
        for h in haberler:
            baslik, ozet = parcala(h["baslik"]), parcala(h.get("ozet", ""))[:OZET_KELIME]
            ozetler.append(ozet)
            self.kok_df.update({kok(k[0]) for k in baslik + ozet})
            self.gram_df.update(set().union(*(gramlar(k[0][:12]) for k in baslik)))
        self.buyuk = buyuk_harf_orani(ozetler)

    def idf(self, kelime_koku):
        return math.log(self.n / (self.kok_df.get(kelime_koku, 0) + 1))

    def vektor(self, kelimeler):
        sayac = Counter(g for k in kelimeler for g in gramlar(k[0][:12]))
        v = {g: (1 + math.log(adet)) * math.log(self.n / (self.gram_df.get(g, 0) + 1)) ** 2
             for g, adet in sayac.items()}
        boy = math.sqrt(sum(x * x for x in v.values())) or 1
        return {g: x / boy for g, x in v.items()}


def kosinus(a, b):
    return sum(x * b.get(g, 0.0) for g, x in a.items())


class Iddia:
    """Bir doğrulama yazısının karşılaştırmada kullanılan özellikleri."""

    def __init__(self, yazi, derlem):
        kelimeler = icerik_kelimeleri(parcala(yazi["baslik"]))
        self.kokler = list(dict.fromkeys(kok(k[0]) for k in kelimeler))
        # Başlıklar Her Kelimesi Büyük yazılabildiği için kesme işareti ya da haber özetlerinde de büyük yazılma aranır.
        self.isimler = {kok(sade) for sade, buyuk, kesmeli, _ in kelimeler
                        if buyuk and not sade.isdigit() and (kesmeli or derlem.buyuk.get(sade[:6], 0) >= 0.75)}
        self.capa = {k for k in self.isimler if derlem.kok_df.get(k, 0) <= AYAR["nadir"] * derlem.n}
        self.vektor = derlem.vektor(kelimeler)
        self.zaman = iso_oku(yazi["tarih"])
        self.eslesebilir = not gorsel_iddiasi(yazi) and len(self.kokler) >= AYAR["en_az_kelime"] and bool(self.capa)


def benzerlik(iddia, haber, derlem):
    """İddia ile haber aynı iddiayı anlatıyor sayılırsa benzerlik değeri, değilse None. haber: Aday nesnesi."""
    if not iddia.capa & haber.tum:
        return None
    eksik = [k for k in iddia.kokler if k not in haber.tum]
    if len(eksik) > AYAR["en_fazla_eksik"] or set(eksik) & set(iddia.kokler[::-1][:AYAR["son_kelime"]]):
        return None
    toplam = sum(map(derlem.idf, iddia.kokler)) or 1
    if sum(derlem.idf(k) for k in iddia.kokler if k in haber.tum) / toplam < AYAR["kapsam"]:
        return None
    if sum(derlem.idf(k) for k in iddia.kokler if k in haber.baslik) / toplam < AYAR["baslik_kapsami"]:
        return None
    deger = max(kosinus(iddia.vektor, derlem.vektor(haber.baslik_kelimeleri)),
                kosinus(iddia.vektor, derlem.vektor(haber.kelimeler)))
    return deger if deger >= AYAR["benzerlik"] else None


class Aday:
    def __init__(self, haber):
        baslik, ozet = parcala(haber["baslik"]), parcala(haber.get("ozet", ""))[:OZET_KELIME]
        self.haber, self.zaman = haber, iso_oku(haber["tarih"])
        self.baslik = {kok(k[0]) for k in baslik}
        self.tum = self.baslik | {kok(k[0]) for k in ozet}
        self.baslik_kelimeleri = icerik_kelimeleri(baslik)
        self.kelimeler = self.baslik_kelimeleri + icerik_kelimeleri(ozet)


def eslestir(yazilar, haberler, derlem):
    """{yazı id: [(benzerlik, haber)]}"""
    iddialar = {y["id"]: Iddia(y, derlem) for y in yazilar}
    iddialar = {k: i for k, i in iddialar.items() if i.eslesebilir}
    if not iddialar:
        return {}, 0
    # Bütün haberleri ayrıştırmamak için önce iddiaların nadir özel isimlerinden biri geçenler seçilir.
    capalar = set().union(*(i.capa for i in iddialar.values()))
    adaylar = [Aday(h) for h in haberler
               if not capalar.isdisjoint(map(kok, SOZCUK.findall(sadele(f"{h['baslik']} {h.get('ozet', '')}"))))]
    dizin = defaultdict(list)
    for aday in adaylar:
        for k in aday.tum:
            dizin[k].append(aday)
    aralik = timedelta(days=AYAR["aralik_gun"])
    sonuc = {}
    for kimlik, iddia in iddialar.items():
        ilgili = {a.haber["id"]: a for c in iddia.capa for a in dizin.get(c, ()) if abs(a.zaman - iddia.zaman) <= aralik}
        bulunan = [(deger, a.haber) for a in ilgili.values() if (deger := benzerlik(iddia, a, derlem)) is not None]
        if bulunan:
            sonuc[kimlik] = sorted(bulunan, key=lambda c: (c[1]["tarih"], c[1]["id"]))
    return sonuc, len(iddialar)


def yazilari_yukle(veri):
    """Arşiv ve canlı dosyadaki yazılar; aynı yazının hükümlü kaydı hükümsüz olana yeğlenir, sonraki öncekine."""
    yazilar = {}
    canli = ortak.json_oku(TEYIT_DOSYASI, {})
    for y in [*ortak.jsonl_oku(veri.arsiv, "teyit"), *canli.get("yazilar", [])]:
        if y.get("hukum") or not yazilar.get(y["id"], {}).get("hukum"):
            yazilar[y["id"]] = y
    return yazilar, canli.get("durum", {})


def uret(veri):
    yazilar, durum = yazilari_yukle(veri)
    sinir = iso(veri.baslangic(AYAR["yazi_gun"]))
    yazilar = sorted((y for y in yazilar.values() if y["tarih"] >= sinir), key=lambda y: (y["tarih"], y["id"]),
                     reverse=True)

    haberler = [h for h in veri.haberler(AYAR["yazi_gun"] + AYAR["aralik_gun"])
                if veri.kaynaklar.get(h["kaynak"], {}).get("dil") == "tr"]
    yakin = iso(veri.baslangic(DERLEM_GUN))
    derlem = Derlem([h for h in haberler if h["tarih"] >= yakin])
    eslesmeler, eslestirilen = eslestir(yazilar, haberler, derlem)

    konular = ortak.json_oku(SOZLUK)["konular"]
    arama = Arama(konular, "tr")
    cikti, konu_sayimi = [], defaultdict(Counter)
    kaynak_yazi, kaynak_haber = defaultdict(set), Counter()
    for y in yazilar:
        konu = [konular[no]["id"] for no in sorted(arama.konular(y["baslik"], y.get("iddia")))]
        for k in konu or [""]:
            konu_sayimi[k][y["sonuc"] or "etiketsiz"] += 1
        bulunan = eslesmeler.get(y["id"], [])
        for _, h in bulunan:
            kaynak_yazi[h["kaynak"]].add((y["id"], y["sonuc"]))
            kaynak_haber[h["kaynak"]] += 1
        secilen = sorted(sorted(bulunan, key=lambda c: -c[0])[:HABER_SINIRI], key=lambda c: c[1]["tarih"])
        cikti.append({
            "id": y["id"], "s": y["kaynak"], "b": y["baslik"], "l": y["link"], "t": y["tarih"], "h": y["hukum"],
            "k": y["sonuc"], "g": gorsel_iddiasi(y), "kn": konu, "adet": len(bulunan),
            # Ana sayfadaki rozet için eşleşen bütün haberler; etiketi okunamayan yazıya rozet konmaz.
            **({"idler": [h["id"] for _, h in bulunan]} if y["hukum"] and bulunan else {}),
            "haberler": [{"id": h["id"], "k": h["kaynak"], "b": h["baslik"], "l": h["link"], "t": h["tarih"],
                          "z": round(z, 2)} for z, h in secilen],
        })

    adlar = {k["id"]: k["ad"] for k in konular}
    return {
        "pencere": veri.pencere(AYAR["yazi_gun"], haberler),
        "ayar": AYAR,
        "siteler": [{"id": s, "ad": a["ad"], "site": a["site"],
                     "yazi": sum(y["kaynak"] == s for y in yazilar),
                     "etiketli": sum(y["kaynak"] == s and bool(y["hukum"]) for y in yazilar),
                     "yanlis": sum(y["kaynak"] == s and y["sonuc"] == "yanlis" for y in yazilar),
                     "reddedildi": bool(durum.get(s, {}).get("red"))}
                    for s, a in KAYNAKLAR.items()],
        "eslestirilen": eslestirilen,
        "gorsel": sum(c["g"] for c in cikti),
        "konular": sorted(({"id": k, "ad": adlar.get(k, "Konu sözlüğüyle eşleşmeyen"), **dict(s)}
                           for k, s in konu_sayimi.items()),
                          key=lambda c: (not c["id"], -sum(v for a, v in c.items() if a not in ("id", "ad")), c["ad"])),
        "yazilar": cikti,
        "kaynaklar": [{"id": k, "ad": veri.kaynaklar[k]["ad"], "sahiplik": veri.kaynaklar[k]["sahiplik"],
                       "yazi": len(v), "yanlis": sum(s == "yanlis" for _, s in v), "haber": kaynak_haber[k]}
                      for k, v in kaynak_yazi.items()],
    }
