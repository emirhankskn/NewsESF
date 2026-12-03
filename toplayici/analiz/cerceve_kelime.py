"""Kaynağa özgü başlık kelimeleri: log-odds oranı ve bilgilendirici Dirichlet önseli.

Monroe, Colaresi ve Quinn (2008). Her kaynağın başlıklarındaki kelime sıklığı, aynı dildeki diğer kaynakların
toplamıyla karşılaştırılır; önsel, o dildeki bütün başlıkların kelime dağılımıdır. Böylece birkaç kez geçen
nadir kelimeler öne fırlamaz. Sonuç hangi kelimenin ayırt edici sıklıkta olduğunu söyler, nedenini söylemez.
Panelin diğer bölümü cerceve.py'dedir.
"""

import math
from collections import Counter, defaultdict

from analiz import ortak
from analiz.cerceve import SOZLUK, kelimeler, kucuk
from analiz.gundem import KIRILMA
from analiz.kapsama import Sozluk as KapsamaSozlugu
from gruplama import DURAK, duz
from topla import iso_oku

GUNLUK = True

GUN = 14
DILLER = ("tr", "en")
ONSEL = 500           # Önselin toplam ağırlığı (kelime); büyüdükçe farklar sıfıra çekilir
Z_ESIK = 1.96
EN_AZ_BASLIK = 150    # Kaynağın hesaba girmesi için penceredeki en az başlık
EN_AZ_GECIS = 5       # Kelimenin kaynakta geçtiği en az farklı başlık
KELIME_SAYISI = 20    # Kaynak başına listelenen en fazla kelime
ORNEK = 3             # Kelime başına örnek başlık


def uygun_basliklar(veri):
    """{kaynak: haberler}: köşe yazısı, resmî ilan, spor/magazin ve aynı kaynakta yinelenen başlıklar hariç."""
    haric = KapsamaSozlugu()
    gorulen, sonuc = set(), defaultdict(list)
    for h in veri.haberler(GUN):
        bilgi = veri.kaynaklar.get(h["kaynak"])
        if not bilgi or bilgi["dil"] not in DILLER or h.get("tur") == "kose" or h["baslik"].startswith("T.C."):
            continue
        # Listeleri sonradan genişletilen kaynakların eski günleri karşılaştırılamaz (gundem.KIRILMA).
        if ortak.tr_gun(iso_oku(h["tarih"])) < KIRILMA.get(h["kaynak"], ""):
            continue
        anahtar = h["kaynak"], " ".join(kucuk(h["baslik"], bilgi["dil"]).split())
        if anahtar in gorulen or haric.haric_mi([h], bilgi["dil"]):
            continue
        gorulen.add(anahtar)
        sonuc[h["kaynak"]].append(h)
    return sonuc


def baslik_kelimeleri(baslik, dil, durak):
    """[(kelime, yazıldığı biçim)]; kesme işaretinden sonraki ek, sayılar ve anlamsız sık kelimeler atılır."""
    sonuc = []
    for k in kelimeler(baslik, dil):
        ham = baslik[k.bas:k.son]
        ham = ham[:len(k.ad)] if k.ek else ham
        if len(k.ad) > 1 and not k.ad[0].isdigit() and k.ad not in durak and duz(ham) not in DURAK:
            sonuc.append((k.ad, ham))
    return sonuc


def gorunen_bicim(bicimler):
    """Kelime çoğunlukla küçük harfle de yazılıyorsa küçük, yoksa en sık büyük harfli yazımı."""
    karisik = Counter({b: n for b, n in bicimler.items() if not (len(b) > 3 and b.isupper())}) or bicimler
    kucukler = Counter({b: n for b, n in karisik.items() if b[0].islower()})
    if sum(kucukler.values()) * 5 >= sum(karisik.values()):
        karisik = kucukler
    return max(karisik, key=lambda b: (karisik[b], b))


def log_odds(y, n, toplam, genel):
    """Bir kelimenin z değeri. y/n: kaynakta geçiş ve toplam kelime; toplam/genel: bütün derlemde."""
    onsel = ONSEL * toplam / genel
    diger_y, diger_n = toplam - y, genel - n
    fark = (math.log((y + onsel) / (n + ONSEL - y - onsel))
            - math.log((diger_y + onsel) / (diger_n + ONSEL - diger_y - onsel)))
    return fark / math.sqrt(1 / (y + onsel) + 1 / (diger_y + onsel))


def dil_hesapla(basliklar, kaynaklar, dil, durak):
    """Bir dilin kaynakları için {kaynak: sonuç}. basliklar: {kaynak: haberler}."""
    gecis, baslikta = defaultdict(Counter), defaultdict(Counter)  # kaynak -> kelime -> geçiş / farklı başlık
    bicimler, ornekler = defaultdict(Counter), defaultdict(list)
    for kaynak, liste in basliklar.items():
        kendi = {kucuk(s, dil) for s in kaynaklar[kaynak]["ad"].split()}  # Kaynağın kendi adı sayılmaz
        for h in liste:  # Eskiden yeniye
            kok = [(k, ham) for k, ham in baslik_kelimeleri(h["baslik"], dil, durak) if k not in kendi]
            for k, ham in kok:
                gecis[kaynak][k] += 1
                bicimler[k][ham] += 1
            for k in {k for k, _ in kok}:
                baslikta[kaynak][k] += 1
                ornekler[kaynak, k].append(h)

    toplam, toplam_baslik = Counter(), Counter()
    for kaynak in gecis:
        toplam.update(gecis[kaynak])
        toplam_baslik.update(baslikta[kaynak])
    genel = sum(toplam.values())
    hepsi = sum(len(liste) for liste in basliklar.values())

    sonuc = {}
    for kaynak, liste in basliklar.items():
        n, adet = sum(gecis[kaynak].values()), len(liste)
        if adet < EN_AZ_BASLIK or hepsi == adet:
            continue
        puanli = ((log_odds(y, n, toplam[k], genel), k) for k, y in gecis[kaynak].items()
                  if baslikta[kaynak][k] >= EN_AZ_GECIS)
        secilen = sorted((c for c in puanli if c[0] >= Z_ESIK), key=lambda c: (-c[0], c[1]))[:KELIME_SAYISI]
        sonuc[kaynak] = [{
            "kelime": gorunen_bicim(bicimler[k]), "z": round(z, 1), "baslik": baslikta[kaynak][k],
            "oran": round(100 * baslikta[kaynak][k] / adet, 2),
            "diger": round(100 * (toplam_baslik[k] - baslikta[kaynak][k]) / (hepsi - adet), 2),
            "ornek": [[h["baslik"], h["link"]] for h in ornekler[kaynak, k][::-1][:ORNEK]],
        } for z, k in secilen]
    return sonuc


def uret(veri):
    sozluk = ortak.json_oku(SOZLUK)
    basliklar = uygun_basliklar(veri)
    kaynaklar, diller = [], {}
    for dil in DILLER:
        dilde = {k: basliklar[k] for k, b in veri.kaynaklar.items() if b["dil"] == dil and basliklar.get(k)}
        durak = {kucuk(s, dil) for s in sozluk["durak"][dil]}
        ozgul = dil_hesapla(dilde, veri.kaynaklar, dil, durak)
        diller[dil] = {"kaynak": len(dilde), "baslik": sum(map(len, dilde.values()))}
        kaynaklar += [{"id": k, **{a: veri.kaynaklar[k][a] for a in ("ad", "sahiplik", "kapsam", "dil")},
                       "baslik": len(liste), **({"kelimeler": ozgul[k]} if k in ozgul else {})}
                      for k, liste in dilde.items()]
    hepsi = [h for liste in basliklar.values() for h in liste]
    return {
        "pencere": veri.pencere(GUN, hepsi),
        "ayar": {"gun": GUN, "onsel": ONSEL, "z_esik": Z_ESIK, "en_az_baslik": EN_AZ_BASLIK,
                 "en_az_gecis": EN_AZ_GECIS, "kelime_sayisi": KELIME_SAYISI},
        "diller": diller,
        "kaynaklar": kaynaklar,
    }
