"""Görev 4 öncesindeki gruplama algoritması (ilk 5 harf kökü + nadir kelime ağırlığı).

Yalnızca test/gruplama_olc.py'de karşılaştırma için saklanır; site bunu kullanmaz.
"""

import math
import os
import sys
from collections import Counter
from datetime import timedelta

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "toplayici"))

from topla import iso_oku, sadelestir  # noqa: E402

DURAK_KELIMELER = set(sadelestir(
    "ve ile bir bu şu o da de ki mi mı mu mü için gibi ne nasıl neden niye daha en çok "
    "olarak olan oldu olduğu son dakika işte sonra önce kadar ya veya ama ancak her tüm "
    "yeni ilk iki üç yıl gün açıkladı açıklama dedi var yok sözleri hakkında "
    # İngilizce kaynaklar için
    "the a an and or but of in on at to for from by with as are was were be been has have "
    "had will would could should may might it its this that these those after before over "
    "into about amid against says said say new how why what who when where than not no more "
    "his her their they he she we you i up out"
).split())


def kelime_kokleri(baslik):
    """Başlığı karşılaştırılabilir kelime köklerine ayırır (ilk 5 harf kaba bir köktür)."""
    return {k[:5] for k in sadelestir(baslik).split() if len(k) > 1 and k not in DURAK_KELIMELER}


def benzerlik_olcer(tum_kokler):
    """Kelimeleri ne kadar nadir olduklarına göre ağırlıklandıran bir benzerlik testi döndürür.

    "operasyon", "belediye" gibi her gün geçen kelimeler az, "Bakırköy" gibi
    nadir kelimeler çok sayılır.
    """
    sayac = Counter(k for kokler in tum_kokler for k in kokler)
    n = len(tum_kokler) + 1
    agirlik = {k: math.log(n / adet) for k, adet in sayac.items()}

    def benzer_mi(a, b):
        ortak = a & b
        if len(ortak) < 2:
            return False
        w_ortak = sum(agirlik[k] for k in ortak)
        jaccard = w_ortak / sum(agirlik[k] for k in a | b)
        if jaccard < 0.6:
            # İki başlığın da ortak kelimelerden daha ayırt edici, eşleşmeyen bir
            # kelimesi varsa (ör. "Bakırköy" / "Merkezefendi") farklı olaylardır.
            en_ayirt_edici = max(agirlik[k] for k in ortak)
            if (any(agirlik[k] > en_ayirt_edici for k in a - b)
                    and any(agirlik[k] > en_ayirt_edici for k in b - a)):
                return False
        if jaccard >= 0.35:
            return True
        kucuk = min(sum(agirlik[k] for k in a), sum(agirlik[k] for k in b))
        return len(ortak) >= 3 and w_ortak / kucuk >= 0.65

    return benzer_mi


def grupla(haberler):
    """Aynı olayı anlatan haberlere ortak bir 'grup' kimliği verir."""
    sirali = sorted(haberler, key=lambda h: h["tarih"])
    tum_kokler = [kelime_kokleri(h["baslik"]) for h in sirali]
    benzer_mi = benzerlik_olcer(tum_kokler)
    gruplar = []  # [{"id", "uyeler": [kökler], "son": datetime}]
    dizin = {}    # kök -> grup sıra numaraları
    pencere = timedelta(hours=36)

    for haber, kokler in zip(sirali, tum_kokler):
        zaman = iso_oku(haber["tarih"])
        adaylar = Counter(g for k in kokler for g in dizin.get(k, ()))
        secilen = None
        for sira, ortak in adaylar.most_common():
            if ortak < 2:
                break
            grup = gruplar[sira]
            if zaman - grup["son"] <= pencere and any(benzer_mi(kokler, u) for u in grup["uyeler"]):
                secilen = sira
                break
        if secilen is None:
            secilen = len(gruplar)
            gruplar.append({"id": haber["id"], "uyeler": [], "son": zaman})
        grup = gruplar[secilen]
        grup["uyeler"].append(kokler)
        grup["son"] = max(grup["son"], zaman)
        for k in kokler:
            dizin.setdefault(k, set()).add(secilen)
        haber["grup"] = grup["id"]
