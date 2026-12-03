"""Analiz modüllerinin ortak altyapısı: arşivi okuma, gruplama, kaynak bilgisi, JSON yazma.

Yeni analiz eklemek için bu klasöre <modul>.py koymak yeter; calistir.py kendisi bulur:

    GUNLUK = False      # True: ağır hesap (benzerlik, log-odds); günde bir kez çalışır

    def uret(veri):                      # veri: ortak.Veri
        haberler = veri.gruplu(14)       # son 14 günün haberleri, "grup" kimlikli
        return {"pencere": veri.pencere(14, haberler), ...}

Dönen sözlüğe "surum" ve "uretim" eklenip site/veri/analiz/<modul>.json yazılır.
"""

import glob
import json
import os
import re
from datetime import date, datetime, timedelta, timezone

from arsiv import arsiv_kaydi
from gruplama import grupla
from topla import (CIKTI_DOSYASI, DEGISIKLIK_DOSYASI, KAYNAK_DOSYASI, KOK, SAAT_PAYI, SAGLIK_DOSYASI, TURKIYE,
                   iso, iso_oku, log)

# "arsiv" dalının kopyası. GitHub Actions'ta arsiv.py bu klasöre açar.
ARSIV = os.environ.get("NEWSESF_ARSIV") or os.path.join(KOK, "arsiv")
CIKTI = os.path.join(KOK, "site", "veri", "analiz")
KAYNAK_ALANI = re.compile(rb'"kaynak":"([^"]+)"')  # Arşiv satırlarındaki kaynak id'si


def json_oku(yol, varsayilan=None):
    try:
        with open(yol, encoding="utf-8") as dosya:
            return json.load(dosya)
    except FileNotFoundError:
        return varsayilan
    except ValueError:
        log(f"✗ {yol} okunamadı (bozuk JSON).")
        return varsayilan


def cikti_yolu(ad):
    return os.path.join(CIKTI, f"{ad}.json")


def json_yaz(yol, icerik):
    """Yarım dosya yayınlanmasın diye önce geçici dosyaya yazar."""
    os.makedirs(os.path.dirname(yol), exist_ok=True)
    with open(yol + ".gecici", "w", encoding="utf-8") as dosya:
        json.dump(icerik, dosya, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    os.replace(yol + ".gecici", yol)


def yaz(ad, icerik):
    """Bir analizin sonucunu site/veri/analiz/<ad>.json dosyasına yazar."""
    json_yaz(cikti_yolu(ad), {"surum": 1, "uretim": iso(datetime.now(timezone.utc)), **icerik})


def tr_gun(zaman):
    """ISO metni ya da datetime'ın Türkiye saatine göre günü: "YYYY-MM-DD"."""
    if isinstance(zaman, str):
        zaman = iso_oku(zaman)
    return zaman.astimezone(TURKIYE).strftime("%Y-%m-%d")


def kaynak_bilgisi():
    """{id: {ad, site, sahiplik, kapsam, dil, aktif}}; sıra kaynaklar.json'daki gibidir."""
    return {k["id"]: {"ad": k["ad"], "site": k.get("site", ""), "sahiplik": k.get("sahiplik", "belirsiz"),
                      "kapsam": k.get("kapsam", "genel"), "dil": k.get("dil", "tr"), "aktif": k.get("aktif", True)}
            for k in json_oku(KAYNAK_DOSYASI)["kaynaklar"]}


def saklama_gun():
    return json_oku(KAYNAK_DOSYASI).get("saklama_gun", 7)


def jsonl_oku(klasor, alt, en_eski=""):
    """Arşivin bir alt klasöründeki kayıtlar; adı (tarihi) en_eski'den küçük dosyalar atlanır."""
    for yol in sorted(glob.glob(os.path.join(glob.escape(klasor), alt, "*.jsonl"))):
        if os.path.basename(yol) < en_eski:
            continue
        with open(yol, encoding="utf-8") as dosya:
            for no, satir in enumerate(dosya, 1):
                try:
                    yield json.loads(satir)
                except ValueError:
                    log(f"✗ {yol} satır {no} okunamadı, atlanıyor.")


class Veri:
    """Bir analiz çalışmasının verisi: arşiv ve henüz arşive yazılmamış canlı veri.

    "gun" verilen yöntemler son o kadar gün x 24 saati döndürür (None: hepsi). Okunanlar bellekte tutulur;
    her çağrı yeni kopyalar verdiği için modüller sonuçları değiştirebilir.
    """

    def __init__(self, arsiv=ARSIV):
        self.arsiv = arsiv
        self.arsiv_var = os.path.isdir(os.path.join(arsiv, "haberler"))
        self.canli = json_oku(CIKTI_DOSYASI, {})
        # Pencereler, canlı verinin üretildiği andan geriye sayılır.
        self.simdi = iso_oku(self.canli.get("guncelleme")) or datetime.now(timezone.utc)
        self.kaynaklar = kaynak_bilgisi()
        self._onbellek = {}

    def baslangic(self, gun):
        return self.simdi - timedelta(days=gun) if gun else None

    def _sinirlar(self, gun):
        """(en eski zaman damgası, okunacak en eski dosya günü); gun yoksa ikisi de boş."""
        if not gun:
            return "", ""
        # Haber yayınlanmadan görülemez; bir günlük pay dışında daha eski gün dosyalarına bakmak gerekmez.
        return iso(self.baslangic(gun)), (self.baslangic(gun) - timedelta(days=1)).strftime("%Y-%m-%d")

    def _getir(self, anahtar, uret):
        if anahtar not in self._onbellek:
            self._onbellek[anahtar] = uret()
        return [dict(kayit) for kayit in self._onbellek[anahtar]]

    def haberler(self, gun=None):
        """Yayın zamanına göre eskiden yeniye haberler.

        Arşiv kayıtlarıdır: "baslik" ilk görülen başlıktır (sonrakiler degisiklikler() içinde).
        """
        def oku():
            sinir, en_eski = self._sinirlar(gun)
            bulunan = {}
            for h in jsonl_oku(self.arsiv, "haberler", en_eski):
                bulunan.setdefault(h["id"], h)
            for h in self.canli.get("haberler", []):
                if h["id"] not in bulunan:
                    bulunan[h["id"]] = arsiv_kaydi(h)
            ust = iso(self.simdi + SAAT_PAYI)
            return sorted((h for h in bulunan.values() if sinir <= h["tarih"] <= ust),
                          key=lambda h: (h["tarih"], h["id"]))

        return self._getir(("haber", gun), oku)

    def gruplu(self, gun):
        """haberler(gun), her habere olay kimliği ("grup") yazılmış olarak. Büyük pencerede dakikalar sürebilir."""
        def uret():
            haberler = self.haberler(gun)
            grupla(haberler)
            return haberler

        return self._getir(("gruplu", gun), uret)

    def degisiklikler(self, gun=None):
        """Başlık değişiklikleri, eskiden yeniye."""
        def oku():
            sinir, en_eski = self._sinirlar(gun)
            bulunan, son = {}, {}
            for d in sorted(jsonl_oku(self.arsiv, "degisiklik", en_eski), key=lambda d: d["zaman"]):
                bulunan[d["id"], d["zaman"]] = d
                son[d["id"]] = (d["eski"], d["yeni"])
            for d in json_oku(DEGISIKLIK_DOSYASI, {}).get("degisiklikler", []):
                if son.get(d["id"]) != (d["eski"], d["yeni"]):
                    bulunan.setdefault((d["id"], d["zaman"]), d)
            return sorted((d for d in bulunan.values() if d["zaman"] >= sinir), key=lambda d: (d["zaman"], d["id"]))

        return self._getir(("degisiklik", gun), oku)

    def calismalar(self, gun=None):
        """Toplama çalışmalarının sağlık kayıtları (saglik.json'daki "calismalar" öğeleri), eskiden yeniye."""
        def oku():
            sinir, en_eski = self._sinirlar(gun)
            bulunan = {c["zaman"]: c for c in jsonl_oku(self.arsiv, "saglik", en_eski[:7])}  # Dosyalar aylık
            for c in json_oku(SAGLIK_DOSYASI, {}).get("calismalar", []):
                bulunan.setdefault(c["zaman"], c)
            return [bulunan[z] for z in sorted(bulunan) if z >= sinir]

        return self._getir(("calisma", gun), oku)

    def arsiv_ozeti(self):
        """Arşivin tamamı: haber sayısı, ilk ve son gün, hiç kaydı olmayan gün aralıkları, her kaynağın ilk
        görüldüğü gün (hepsi haberin ilk görüldüğü UTC güne göre). Arşiv okunamıyorsa canlı veriden hesaplanır."""
        gunler, kaynak_ilk = {}, {}
        for yol in sorted(glob.glob(os.path.join(glob.escape(self.arsiv), "haberler", "*.jsonl"))):
            gun = os.path.basename(yol)[:10]
            with open(yol, "rb") as dosya:
                icerik = dosya.read()
            gunler[gun] = sum(1 for satir in icerik.splitlines() if satir.strip())
            for kimlik in set(KAYNAK_ALANI.findall(icerik)):  # Bütün kayıtları ayrıştırmaktan çok daha hızlı
                kaynak_ilk.setdefault(kimlik.decode(), gun)
        if not gunler:
            for h in sorted(self.canli.get("haberler", []), key=lambda h: h["ilk"]):
                gunler[h["ilk"][:10]] = gunler.get(h["ilk"][:10], 0) + 1
                kaynak_ilk.setdefault(h["kaynak"], h["ilk"][:10])
        sirali = sorted(g for g, adet in gunler.items() if adet)
        eksik = [[str(date.fromisoformat(a) + timedelta(days=1)), str(date.fromisoformat(b) - timedelta(days=1))]
                 for a, b in zip(sirali, sirali[1:]) if (date.fromisoformat(b) - date.fromisoformat(a)).days > 1]
        return {"haber": sum(gunler.values()), "ilk_gun": sirali[0] if sirali else None,
                "son_gun": sirali[-1] if sirali else None, "eksik": eksik, "kaynak_ilk": kaynak_ilk}

    def pencere(self, gun, haberler=None):
        """Çıktının "pencere" alanı. ilk_haber, penceredeki en eski haberin zamanıdır (veri birikiyor mesajı için)."""
        sonuc = {"gun": gun, "baslangic": iso(self.baslangic(gun)) if gun else None, "bitis": iso(self.simdi)}
        if haberler is not None:
            sonuc["haber"] = len(haberler)
            sonuc["ilk_haber"] = min((h["tarih"] for h in haberler), default=None)
        return sonuc
