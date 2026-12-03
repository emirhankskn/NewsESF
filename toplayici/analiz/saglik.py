"""Veri sağlığı: toplama zamanları, kaynak başına haber sayısı, okunamayan kaynaklar ve olası boşluklar.

Metodoloji sayfasındaki "Veri seti" bölümü de bu çıktıyı kullanır.
"""

from collections import Counter
from datetime import datetime, timedelta
from statistics import median

from analiz import ortak
from topla import TURKIYE, iso, iso_oku

GUN = 14             # Bugün dahil, Türkiye saatiyle takvim günü
IZGARA_CALISMA = 48  # Kaynak x çalışma tablosunda gösterilen son çalışma sayısı


def durum_kodu(durum):
    """t: tamam, k: kısmen (bazı adresler okunamadı), b: olası boşluk, y: okunamadı."""
    if not durum.get("basarili"):
        return "y"
    if durum.get("bosluk_dk"):
        return "b"
    return "k" if durum.get("hata") else "t"


def dakika(once, sonra):
    return round((iso_oku(sonra) - iso_oku(once)).total_seconds() / 60)


def calisma_ozetleri(calismalar):
    sonuc = []
    for no, c in enumerate(calismalar):
        kodlar = Counter(durum_kodu(d) for d in c["kaynaklar"].values())
        sonuc.append({
            "zaman": c["zaman"], "sure": c.get("sure"), "yeni": c.get("yeni"), "toplam": c.get("toplam"),
            "aralik_dk": dakika(calismalar[no - 1]["zaman"], c["zaman"]) if no else None,
            "kaynak": len(c["kaynaklar"]), "okunamayan": kodlar["y"],
            "kismi": sum(bool(d.get("basarili") and d.get("hata")) for d in c["kaynaklar"].values()),
            "bosluk": sum(bool(d.get("bosluk_dk")) for d in c["kaynaklar"].values()),
        })
    return sonuc


def kaynak_sagligi(kimlik, calismalar):
    kayitlar = [(c["zaman"], c["kaynaklar"][kimlik]) for c in calismalar if kimlik in c["kaynaklar"]]
    bosluklar = [d["bosluk_dk"] for _, d in kayitlar if d.get("bosluk_dk")]
    sonuc = {
        "calisma": len(kayitlar),
        "okunamayan": sum(not d.get("basarili") for _, d in kayitlar),
        "kismi": sum(bool(d.get("basarili") and d.get("hata")) for _, d in kayitlar),
        "bosluk": len(bosluklar),
        "en_uzun_bosluk_dk": max(bosluklar, default=0),
        "son_basarili": next((z for z, d in reversed(kayitlar) if d.get("basarili")), None),
    }
    if kayitlar:
        sonuc["son_durum"] = durum_kodu(kayitlar[-1][1])
    hata = next(((z, d["hata"]) for z, d in reversed(kayitlar) if d.get("hata")), None)
    if hata:
        sonuc["son_hata"] = {"zaman": hata[0], "metin": hata[1]}
    return sonuc


def izgara(kimlikler, calismalar):
    """Son çalışmalarda her kaynağın durumu: kaynak başına bir harf dizisi ("-": o çalışmada yoktu)."""
    son = calismalar[-IZGARA_CALISMA:]
    durum, ayrinti = {}, {}
    for kimlik in kimlikler:
        harfler = []
        for no, c in enumerate(son):
            d = c["kaynaklar"].get(kimlik)
            harfler.append(durum_kodu(d) if d else "-")
            if d and (d.get("hata") or d.get("bosluk_dk")):
                parcalar = [f"olası boşluk {d['bosluk_dk']} dk"] if d.get("bosluk_dk") else []
                parcalar += [d["hata"]] if d.get("hata") else []
                ayrinti.setdefault(kimlik, {})[no] = " · ".join(parcalar)
        if set(harfler) != {"-"}:
            durum[kimlik] = "".join(harfler)
    return {"zamanlar": [c["zaman"] for c in son], "durum": durum, "ayrinti": ayrinti}


def uret(veri):
    gunler = [ortak.tr_gun(veri.simdi - timedelta(days=geri)) for geri in range(GUN - 1, -1, -1)]
    haberler = [h for h in veri.haberler(GUN + 1) if ortak.tr_gun(h["tarih"]) >= gunler[0]]
    calismalar = veri.calismalar(GUN)

    sayim, toplama_tarihli = Counter(), Counter()
    for h in haberler:
        sayim[h["kaynak"], ortak.tr_gun(h["tarih"])] += 1
        toplama_tarihli[h["kaynak"]] += h.get("tarih_kaynagi") == "toplama"
    verili_gunler = {gun for _, gun in sayim}
    arsiv = veri.arsiv_ozeti()
    ilk_gorulme = arsiv.pop("kaynak_ilk")  # Kaynağın arşive ilk girdiği gün
    ilk_kayit = min((h["ilk"][:10] for h in haberler), default="")  # Penceredeki ilk toplama günü

    kaynaklar = []
    for kimlik, bilgi in veri.kaynaklar.items():
        # None: o günün hiç verisi yok ya da kaynak henüz taranmıyordu
        gunluk = [sayim[kimlik, g] if g in verili_gunler and (sayim[kimlik, g] or g >= ilk_gorulme.get(kimlik, "9"))
                  else None for g in gunler]
        kaynaklar.append({
            "id": kimlik, **{a: bilgi[a] for a in ("ad", "sahiplik", "kapsam", "dil", "aktif")},
            "haber": sum(g or 0 for g in gunluk), "gunluk": gunluk,
            "tarih_toplama": toplama_tarihli[kimlik],  # Yayın zamanı bilinmeyen haberler
            "ilk_gorulme": ilk_gorulme.get(kimlik),    # Bundan önceki günler yalnızca geriye dönük kayıtlardır
            "sonradan": ilk_gorulme.get(kimlik, "") > ilk_kayit,  # Pencerenin başından sonra eklenmiş
            **kaynak_sagligi(kimlik, calismalar),
        })

    ozetler = calisma_ozetleri(calismalar)
    araliklar = [c for c in ozetler if c["aralik_dk"] is not None]
    en_uzun = max(araliklar, key=lambda c: c["aralik_dk"], default=None)
    sureler = [c["sure"] for c in ozetler if c["sure"] is not None]
    ozet = {
        "calisma": len(ozetler),
        "ilk_calisma": ozetler[0]["zaman"] if ozetler else None,
        "son_calisma": ozetler[-1]["zaman"] if ozetler else None,
        "medyan_aralik_dk": round(median(c["aralik_dk"] for c in araliklar)) if araliklar else None,
        "en_uzun_aralik_dk": en_uzun["aralik_dk"] if en_uzun else None,
        "en_uzun_aralik_bitis": en_uzun["zaman"] if en_uzun else None,
        "medyan_sure_sn": round(median(sureler), 1) if sureler else None,
        "son": {a: ozetler[-1][a] for a in ("kaynak", "okunamayan", "kismi", "bosluk")} if ozetler else None,
    }
    return {
        "pencere": {**veri.pencere(GUN, haberler), "baslangic": iso(datetime.fromisoformat(gunler[0]).replace(tzinfo=TURKIYE))},
        "veri_seti": {**arsiv, "saklama_gun": ortak.saklama_gun()},
        "ozet": ozet,
        "gunler": gunler,
        "kaynaklar": kaynaklar,
        "calismalar": ozetler,
        "izgara": izgara(list(veri.kaynaklar), calismalar),
    }
