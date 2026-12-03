"""Kaynak benzerlik haritası: hangi kaynaklar aynı olayları haberleştiriyor?

Olaylar canlı verinin gruplarıdır (kapsama.canli_haberler). Her harita için kaynak x olay tablosu kurulur
(verdi / bulunamadı / gözlenemedi) ve iki kaynağın benzerliği, ikisinin de gözlenebildiği olaylarda phi
katsayısıyla ölçülür: iki kaynağın yayın hacmi bilindiğinde rastlantıdan beklenenden ne kadar sık aynı olayda
buluştukları. 2B yerleşim sqrt(2(1 - phi)) uzaklığının aralık ölçekli MDS'idir, küme ağacı ortalama bağlantıyla
(UPGMA, 1 - phi) kurulur. Kümelerin sağlamlığı olaylar yeniden örneklenerek (bootstrap) sınanır.

Benzerlik yalnızca olay seçimine bakar; haberin nasıl anlatıldığını ya da kaynağın görüşünü ölçmez.
"""

import math
import random
from collections import Counter, defaultdict
from datetime import timedelta
from operator import itemgetter

from analiz.kapsama import BASLANGIC, BEKLEME_SAAT, Okuma, Sozluk, canli_haberler
from topla import iso, iso_oku

GUNLUK = True

GUN = 6                  # Olayın ilk haberi en çok bu kadar gün önce (canlı veri 7 gün tutar)
# (dil, kapsam, ad). Kapsamı farklı yayınlar (ekonomi, savunma, analiz) yalnız bu yüzden uzak düşeceği için alınmaz.
HARITALAR = (("tr", "genel", "Türkçe genel yayınlar"), ("en", "dunya", "İngilizce dünya yayınları"))
EN_AZ_VEREN = 2          # Olay sayılması için haritadaki kaynaklardan en az kaçı vermeli
OLGUN_SAAT = BEKLEME_SAAT  # Olayın ilk haberi en az bu kadar eski; kaynak da o andan sonra okunmuş olmalı
BOSLUK_EN_AZ_DK = 60     # Bundan kısa okuma boşlukları yok sayılır
BOSLUK_ONCE_SAAT = 2     # Uzun boşluk, ilk haberin bu kadar öncesi ile OLGUN_SAAT sonrasına düşerse "gözlenemedi"
EN_AZ_VERDI = 20         # Haritaya girecek kaynağın verdiği en az olay
EN_AZ_ORTAK = 50         # Her kaynak çiftinin birlikte gözlenebildiği en az olay
EN_AZ_OLAY = 100         # Bundan az olayla ...
EN_AZ_NOKTA = 4          # ... ya da az kaynakla harita çizilmez
AZ_VERI = 500            # Bundan az olayda "az veri" uyarısı
TEKRAR = 200             # Yeniden örnekleme sayısı
BASLANGIC_SAYISI = 8     # MDS için klasik çözüme ek rastgele başlangıç
KOMSU = 3                # Listelenen en benzer kaynak ve haritada "yakın" sayılan komşu


# ---------------------------------------------------------------- kaynak x olay

def gozlenebilir(okuma, kaynak, ilk):
    """Kaynağın bu olayda "vermedi" sayılabilmesi için yeterince okunmuş olması."""
    basla = okuma.baslangic(kaynak)
    if basla is None or ilk < basla or okuma.basarili[kaynak][-1] < ilk + timedelta(hours=OLGUN_SAAT):
        return False
    alt, ust = ilk - timedelta(hours=BOSLUK_ONCE_SAAT), ilk + timedelta(hours=OLGUN_SAAT)
    return not any(bit - bas >= timedelta(minutes=BOSLUK_EN_AZ_DK) and bas < ust and bit > alt
                   for bas, bit in okuma.bosluk.get(kaynak, ()))


def olaylari_bul(haberler, secili, dil, sozluk, okuma, sinir):
    """([(ilk haber zamanı, grup, veren kaynaklar)], dışarıda bırakılan spor/magazin vb. olay sayısı)"""
    gruplar = defaultdict(list)
    for h in haberler:
        if h.get("tur") != "kose":  # Köşe yazısı olay haberi değildir
            gruplar[h["grup"]].append(h)
    olaylar, haric = [], 0
    for kimlik, uyeler in gruplar.items():
        veren = {h["kaynak"] for h in uyeler} & secili
        if len(veren) < EN_AZ_VEREN:
            continue
        ilk = iso_oku(min(h["tarih"] for h in uyeler))
        if ilk < sinir or ilk + timedelta(hours=OLGUN_SAAT) > okuma.son:
            continue
        if sozluk.haric_mi(uyeler, dil):
            haric += 1
            continue
        olaylar.append((ilk, kimlik, veren))
    return sorted(olaylar, key=lambda o: o[:2]), haric


def say(goz, ver, i, j):
    """(ikisinin de verdiği, i'nin verdiği, j'nin verdiği, olay): yalnız ikisinin de gözlenebildiği olaylar.

    goz ve ver: kaynak başına bit maskesi (olay başına bir bit); ver, goz'ün alt kümesidir.
    """
    return ((ver[i] & ver[j]).bit_count(), (ver[i] & goz[j]).bit_count(), (ver[j] & goz[i]).bit_count(),
            (goz[i] & goz[j]).bit_count())


def phi(ab, na, nb, n):
    """İki "verdi / vermedi" dizisinin korelasyonu; biri hep ya da hiç vermişse 0."""
    payda = na * (n - na) * nb * (n - nb)
    return (n * ab - na * nb) / math.sqrt(payda) if payda else 0.0


def benzerlik_matrisi(goz, ver):
    n = len(goz)
    m = [[1.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            m[i][j] = m[j][i] = phi(*say(goz, ver, i, j))
    return m


def kaynak_sec(goz, ver):
    """Haritaya girebilecek kaynakların sıraları: yeterli olay vermiş ve her çifti yeterince birlikte gözlenmiş."""
    secilen = [i for i in range(len(ver)) if ver[i].bit_count() >= EN_AZ_VERDI]
    while secilen:
        eksik = {i: sum((goz[i] & goz[j]).bit_count() < EN_AZ_ORTAK for j in secilen if j != i) for i in secilen}
        en_kotu = max(secilen, key=lambda i: (eksik[i], -goz[i].bit_count()))
        if not eksik[en_kotu]:
            break
        secilen.remove(en_kotu)
    return secilen


# ---------------------------------------------------------------- çok boyutlu ölçekleme (MDS)

def ozdegerler(a):
    """Simetrik matrisin öz değerleri ve (sütunlarda) öz vektörleri; Jacobi döndürmeleri."""
    n = len(a)
    a = [satir[:] for satir in a]
    v = [[float(i == j) for j in range(n)] for i in range(n)]
    for _ in range(100):
        if sum(a[i][j] ** 2 for i in range(n) for j in range(i + 1, n)) < 1e-20:
            break
        for p in range(n):
            for q in range(p + 1, n):
                if abs(a[p][q]) < 1e-15:
                    continue
                oran = (a[q][q] - a[p][p]) / (2 * a[p][q])
                t = math.copysign(1, oran) / (abs(oran) + math.hypot(oran, 1))
                c = 1 / math.hypot(t, 1)
                s = t * c
                for matris in (a, v):  # Sütunlar
                    for satir in matris:
                        satir[p], satir[q] = c * satir[p] - s * satir[q], s * satir[p] + c * satir[q]
                a[p], a[q] = ([c * x - s * y for x, y in zip(a[p], a[q])],
                              [s * x + c * y for x, y in zip(a[p], a[q])])
    return [a[i][i] for i in range(n)], v


def klasik_mds(d):
    """Torgerson (1952): çift merkezlenmiş kare uzaklıkların en büyük iki öz yönü."""
    n = len(d)
    kare = [[x * x for x in satir] for satir in d]
    ort = [sum(satir) / n for satir in kare]
    genel = sum(ort) / n
    degerler, v = ozdegerler([[-0.5 * (kare[i][j] - ort[i] - ort[j] + genel) for j in range(n)] for i in range(n)])
    yon = sorted(range(n), key=lambda k: -degerler[k])[:2]
    return [[v[i][k] * math.sqrt(max(degerler[k], 0.0)) for k in yon] for i in range(n)]


def hedefler(ciftler, delta, x):
    """Harita uzaklıkları (u) ve bunlara en iyi uyan a + b x delta (b >= 0) hedefleri."""
    u = [math.dist(x[i], x[j]) for i, j in ciftler]
    od, ou = sum(delta) / len(delta), sum(u) / len(u)
    sapma = sum((p - od) ** 2 for p in delta)
    egim = max(sum((p - od) * (q - ou) for p, q in zip(delta, u)) / sapma, 0.0) if sapma else 0.0
    return u, [max(ou + egim * (p - od), 0.0) for p in delta]


def stress1(u, hedef):
    """Kruskal'ın (1964) stress-1 değeri: 0 tam uyum."""
    payda = sum(q * q for q in u)
    return math.sqrt(sum((q - h) ** 2 for q, h in zip(u, hedef)) / payda) if payda else 1.0


def aralik_mds(d, x, en_cok=500):
    """Aralık ölçekli MDS, majorizasyonla (de Leeuw ve Mair, 2009): harita uzaklıkları a + b x d biçimindeki
    hedeflere uydurulur. Kaynaklar arası uzaklıklar dar bir bantta toplandığı için sabit terim iki boyuttaki
    uyumu belirgin iyileştirir. (yerleşim, stress-1)"""
    n = len(d)
    ciftler = [(i, j) for i in range(n) for j in range(i + 1, n)]
    delta = [d[i][j] for i, j in ciftler]
    onceki = math.inf
    for _ in range(en_cok):
        u, hedef = hedefler(ciftler, delta, x)
        gerilme = stress1(u, hedef)
        if onceki - gerilme < 1e-7:
            break
        onceki = gerilme
        olcek = math.sqrt(len(ciftler) / (sum(h * h for h in hedef) or 1.0))  # Noktalar tek yerde toplanmasın
        oran = [[0.0] * n for _ in range(n)]
        for (i, j), uzak, h in zip(ciftler, u, hedef):
            oran[i][j] = oran[j][i] = olcek * h / uzak if uzak > 1e-12 else 0.0
        yeni = []
        for i in range(n):  # Guttman dönüşümü
            toplam = sum(oran[i])
            yeni.append([(toplam * x[i][e] - sum(o * x[j][e] for j, o in enumerate(oran[i]))) / n for e in (0, 1)])
        x = yeni
    return x, stress1(*hedefler(ciftler, delta, x))


def yerlestir(d, rastgele):
    """2B yerleşim: klasik ve rastgele başlangıçlardan en düşük stress-1 veren çözüm."""
    n = len(d)
    adaylar = [klasik_mds(d)] + [[[rastgele.uniform(-1, 1), rastgele.uniform(-1, 1)] for _ in range(n)]
                                 for _ in range(BASLANGIC_SAYISI)]
    x, gerilme = min((aralik_mds(d, a) for a in adaylar), key=lambda c: c[1])
    return yonlendir(x), gerilme


def yonlendir(x):
    """Merkeze alır, en geniş yayılımı yatay eksene çevirir. Eksenlerin anlamı yoktur; yalnız uzaklık okunur."""
    n = len(x)
    ox, oy = sum(p[0] for p in x) / n, sum(p[1] for p in x) / n
    x = [(a - ox, b - oy) for a, b in x]
    aci = 0.5 * math.atan2(2 * sum(a * b for a, b in x), sum(a * a - b * b for a, b in x))
    x = [(a * math.cos(aci) + b * math.sin(aci), b * math.cos(aci) - a * math.sin(aci)) for a, b in x]
    sx, sy = -1 if x[0][0] > 0 else 1, -1 if x[1][1] < 0 else 1  # Aynalama her çalışmada aynı kurala göre
    return [(a * sx, b * sy) for a, b in x]


# ---------------------------------------------------------------- hiyerarşik kümeleme

def agac_kur(fark):
    """Ortalama bağlantı (UPGMA). [(a, b, yükseklik, üyeler)]: yapraklar 0..n-1, k. birleşmenin kimliği n+k."""
    n = len(fark)
    uyeler = {i: (i,) for i in range(n)}
    uzak = {(i, j): fark[i][j] for i in range(n) for j in range(i + 1, n)}
    birlesmeler = []
    for yeni in range(n, 2 * n - 1):
        (a, b), yukseklik = min(uzak.items(), key=lambda c: (c[1], c[0]))
        na, nb = len(uyeler[a]), len(uyeler[b])
        del uzak[a, b]
        uyeler[yeni] = uyeler.pop(a) + uyeler.pop(b)
        for c in uyeler:
            if c != yeni:
                da, db = uzak.pop((min(a, c), max(a, c))), uzak.pop((min(b, c), max(b, c)))
                uzak[c, yeni] = (na * da + nb * db) / (na + nb)
        birlesmeler.append((a, b, yukseklik, uyeler[yeni]))
    return birlesmeler


def kofenetik(fark, birlesmeler):
    """Ağaçtaki birleşme yükseklikleri ile asıl farkların korelasyonu (Sokal ve Rohlf, 1962)."""
    n = len(fark)
    uyeler = {i: (i,) for i in range(n)}
    asil, agacta = [], []
    for k, (a, b, yukseklik, hepsi) in enumerate(birlesmeler):
        for i in uyeler[a]:
            for j in uyeler[b]:
                asil.append(fark[i][j])
                agacta.append(yukseklik)
        uyeler[n + k] = hepsi
    oa, ob = sum(asil) / len(asil), sum(agacta) / len(agacta)
    payda = math.sqrt(sum((x - oa) ** 2 for x in asil) * sum((y - ob) ** 2 for y in agacta))
    return sum((x - oa) * (y - ob) for x, y in zip(asil, agacta)) / payda if payda else None


def en_benzerler(m, i):
    """i dışındaki kaynakların sıraları, en benzerden başlayarak."""
    return sorted((j for j in range(len(m)) if j != i), key=lambda j: (-m[i][j], j))


def kumele(m):
    return agac_kur([[1 - x for x in satir] for satir in m])


def yeniden_ornekle(gozler, verler, rastgele):
    """Olaylar yerine koyarak yeniden örneklenir (Felsenstein, 1985). Her küme ve her "en benzer kaynak"
    eşleşmesi için, örneklemlerin kaçında yeniden çıktığı: ({küme: pay}, [kaynak başına pay])."""
    n, olay = len(gozler), len(gozler[0])
    asil = benzerlik_matrisi([int(s, 2) for s in gozler], [int(s, 2) for s in verler])
    en_yakin = [en_benzerler(asil, i)[0] for i in range(n)]
    kumeler = Counter({frozenset(u): 0 for *_, u in kumele(asil)})
    ayni = [0] * n
    for _ in range(TEKRAR):
        al = itemgetter(*rastgele.choices(range(olay), k=olay))
        m = benzerlik_matrisi([int("".join(al(s)), 2) for s in gozler], [int("".join(al(s)), 2) for s in verler])
        for kume in {frozenset(u) for *_, u in kumele(m)}:
            if kume in kumeler:
                kumeler[kume] += 1
        for i in range(n):
            ayni[i] += en_benzerler(m, i)[0] == en_yakin[i]
    return {k: adet / TEKRAR for k, adet in kumeler.items()}, [adet / TEKRAR for adet in ayni]


def yaprak_sirasi(n, birlesmeler):
    """Ağacın dalları kesişmeyecek yaprak sırası."""
    def gez(dugum):
        if dugum < n:
            return [dugum]
        a, b = birlesmeler[dugum - n][:2]
        return gez(a) + gez(b)

    return gez(2 * n - 2)


# ---------------------------------------------------------------- sonuç

def harita_hesapla(olaylar, kimlikler, kaynaklar, okuma):
    """Bir haritanın kaynak, benzerlik, yerleşim ve ağaç alanları; veri yetmiyorsa yalnız "disarida"."""
    gozler = ["".join("1" if gozlenebilir(okuma, k, ilk) else "0" for ilk, *_ in olaylar) for k in kimlikler]
    verler = ["".join("1" if g == "1" and k in veren else "0" for g, (*_, veren) in zip(satir, olaylar))
              for k, satir in zip(kimlikler, gozler)]
    goz = [int(s or "0", 2) for s in gozler]
    ver = [int(s or "0", 2) for s in verler]

    def bilgi(i):
        k = kimlikler[i]
        return {"id": k, "ad": kaynaklar[k]["ad"], "sahiplik": kaynaklar[k]["sahiplik"],
                "gozlenen": goz[i].bit_count(), "verdi": ver[i].bit_count()}

    secilen = kaynak_sec(goz, ver) if len(olaylar) >= EN_AZ_OLAY else []
    cizilir = len(secilen) >= EN_AZ_NOKTA
    disarida = [{**bilgi(i), "neden": "az" if ver[i].bit_count() < EN_AZ_VERDI else
                 "ortak" if len(olaylar) >= EN_AZ_OLAY and i not in secilen else "harita"}
                for i in range(len(kimlikler)) if not (cizilir and i in secilen)]
    if not cizilir:
        return {"disarida": disarida}

    rastgele = random.Random(1)  # Aynı veriden aynı sonuç
    n = len(secilen)
    m = benzerlik_matrisi([goz[i] for i in secilen], [ver[i] for i in secilen])
    fark = [[1 - x for x in satir] for satir in m]
    birlesmeler = agac_kur(fark)
    destek, en_yakin_destek = yeniden_ornekle([gozler[i] for i in secilen], [verler[i] for i in secilen], rastgele)
    uzaklik = [[0.0 if i == j else math.sqrt(max(2 * (1 - m[i][j]), 0.0)) for j in range(n)] for i in range(n)]
    x, gerilme = yerlestir(uzaklik, rastgele)
    korunan = sum(en_benzerler(m, i)[0] in sorted((j for j in range(n) if j != i),
                                                    key=lambda j: math.dist(x[i], x[j]))[:KOMSU] for i in range(n))
    bag = kofenetik(fark, birlesmeler)

    return {
        "disarida": disarida,
        "kaynaklar": [{**bilgi(i), "x": round(x[no][0], 4), "y": round(x[no][1], 4),
                       "en_yakin_destek": round(en_yakin_destek[no], 3)} for no, i in enumerate(secilen)],
        # Her i < j çifti, satır satır: [phi, ikisinin verdiği, i'nin verdiği, j'nin verdiği, birlikte gözlenen olay]
        "cift": [[round(m[i][j], 3), *say(goz, ver, secilen[i], secilen[j])]
                 for i in range(n) for j in range(i + 1, n)],
        # [a, b, kümeler arası ortalama phi, yeniden örneklemede görülme payı]; yapraklar 0..n-1, k. birleşme n+k
        "agac": [[a, b, round(1 - yukseklik, 3), round(destek[frozenset(u)], 3)]
                 for a, b, yukseklik, u in birlesmeler],
        "yaprak": yaprak_sirasi(n, birlesmeler),  # Dalların kesişmediği çizim sırası
        "gerilme": round(gerilme, 3),
        "korunan": round(korunan / n, 3),
        "kofenetik": None if bag is None else round(bag, 3),
    }


def uret(veri):
    kaynaklar = veri.kaynaklar
    sozluk = Sozluk()
    okuma = Okuma(veri.calismalar(GUN + 2))
    sinir = max(veri.baslangic(GUN), iso_oku(BASLANGIC))
    haberler = canli_haberler(veri)

    haritalar = []
    for dil, kapsam, ad in HARITALAR:
        dilde = [k for k, b in kaynaklar.items() if b["dil"] == dil and b["aktif"]]
        kimlikler = [k for k in dilde if kaynaklar[k]["kapsam"] == kapsam]
        olaylar, haric = olaylari_bul(haberler, set(kimlikler), dil, sozluk, okuma, sinir) if okuma.son else ([], 0)
        haritalar.append({
            "dil": dil, "ad": ad, "olay": len(olaylar), "haric": haric,
            "ilk_olay": iso(olaylar[0][0]) if olaylar else None,
            "son_olay": iso(olaylar[-1][0]) if olaylar else None,
            "kapsam_disi": [kaynaklar[k]["ad"] for k in dilde if k not in kimlikler],
            **harita_hesapla(olaylar, kimlikler, kaynaklar, okuma),
        })

    sayilan = [h for h in haberler if iso_oku(h["tarih"]) >= sinir]
    return {
        "pencere": {**veri.pencere(GUN, sayilan), "baslangic": iso(sinir)},
        "ayar": {
            "gun": GUN, "en_az_veren": EN_AZ_VEREN, "olgun_saat": OLGUN_SAAT, "bosluk_en_az_dk": BOSLUK_EN_AZ_DK,
            "bosluk_once_saat": BOSLUK_ONCE_SAAT, "en_az_verdi": EN_AZ_VERDI, "en_az_ortak": EN_AZ_ORTAK,
            "en_az_olay": EN_AZ_OLAY, "en_az_nokta": EN_AZ_NOKTA, "az_veri": AZ_VERI, "tekrar": TEKRAR,
            "komsu": KOMSU,
        },
        "haritalar": haritalar,
    }
