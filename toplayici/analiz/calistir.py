"""Analiz modüllerini sırayla çalıştırır ve sonuçları site/veri/analiz/ altına yazar.

  python toplayici/analiz/calistir.py                    # hepsi (ağır modüller günde bir kez)
  python toplayici/analiz/calistir.py --gunluk           # ağır modülleri de şimdi yeniden hesapla
  python toplayici/analiz/calistir.py --sadece saglik    # yalnızca verilen modüller

GitHub Actions'ta topla.py bunu arşivi güncelledikten sonra, site yayınlanmadan önce çağırır. Site her
çalışmada sıfırdan yayınlandığı için önce yayındaki (ONCEKI_VERI_URL) önceki çıktılar yerine konur: bir modül
hata verir, süre dolar ya da arşiv okunamazsa paneli eski veriyle kalır; günde bir kez çalışan modül de o gün
yeniden hesaplanmaz. Bir modülün hatası diğerlerini durdurmaz.
"""

import argparse
import glob
import hashlib
import importlib
import os
import pkgutil
import sys
import time
import traceback
from urllib.parse import urljoin

KLASOR = os.path.dirname(os.path.abspath(__file__))
sys.path[0] = os.path.dirname(KLASOR)  # toplayici/: "analiz" paketi ile "topla", "gruplama" buradan okunur

import requests

from analiz import ortak
from topla import ONCEKI_VERI_URL, getir, iso_oku, log

ALTYAPI = {"ortak", "calistir"}


def modul_adlari():
    return sorted(m.name for m in pkgutil.iter_modules([KLASOR])
                  if m.name not in ALTYAPI and not m.name.startswith("_"))


def kod_izi():
    """Analiz kodunun ve sözlüklerin parmak izi: değişince günlük çıktılar da yeniden hesaplanır."""
    yollar = glob.glob(os.path.join(glob.escape(KLASOR), "**", "*.py"), recursive=True)
    yollar += glob.glob(os.path.join(glob.escape(KLASOR), "**", "*.json"), recursive=True)
    yollar.append(os.path.join(os.path.dirname(KLASOR), "gruplama.py"))
    ozet = hashlib.sha1()
    for yol in sorted(yollar):
        with open(yol, "rb") as dosya:
            ozet.update(dosya.read().replace(b"\r\n", b"\n"))
    return ozet.hexdigest()[:12]


def onceki_cikti(ad):
    """Modülün bir önceki sonucu: Actions'ta yayındaki siteden, bilgisayarda yerel dosyadan."""
    if not ONCEKI_VERI_URL:
        return ortak.json_oku(ortak.cikti_yolu(ad))
    try:
        return getir(f"{urljoin(ONCEKI_VERI_URL, f'analiz/{ad}.json')}?t={int(time.time())}").json()
    except (requests.RequestException, ValueError) as hata:
        if getattr(getattr(hata, "response", None), "status_code", None) != 404:
            log(f"✗ Önceki {ad}.json okunamadı: {hata}")
        return None


def bugun_uretildi(cikti, iz, simdi):
    uretim = iso_oku(cikti.get("uretim"))
    return (uretim is not None and cikti.get("iz") == iz and not cikti.get("arsivsiz")
            and ortak.tr_gun(uretim) == ortak.tr_gun(simdi))


def koruma_nedeni(modul, eski, iz, veri, zorla):
    """Modül yeniden hesaplanmayacaksa nedeni; hesaplanacaksa None."""
    if not eski:
        return None
    if not veri.arsiv_var and not eski.get("arsivsiz"):  # Yalnız canlı veriyle bulunacak eksik sonuç yazılmasın
        return "arşiv okunamadı"
    if getattr(modul, "GUNLUK", False) and not zorla and bugun_uretildi(eski, iz, veri.simdi):
        return "günlük analiz bugün hesaplandı"
    return None


def hata_yaz(ad):
    log(f"::error::Analiz üretilemedi: {ad} (ayrıntı aşağıda)")  # "::error::" Actions özetinde görünür
    log(traceback.format_exc())


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ayristirici = argparse.ArgumentParser(description="NewsESF analizleri")
    ayristirici.add_argument("--gunluk", action="store_true", help="günlük (ağır) analizleri de yeniden hesapla")
    ayristirici.add_argument("--sadece", nargs="+", metavar="MODUL", help="yalnızca bu modüller")
    ayristirici.add_argument("--arsiv", default=ortak.ARSIV, help='"arsiv" dalının kopyası')
    secenek = ayristirici.parse_args()

    adlar = secenek.sadece or modul_adlari()
    onceki = {}
    for ad in adlar:
        cikti = onceki_cikti(ad)
        if cikti:
            onceki[ad] = cikti
            ortak.json_yaz(ortak.cikti_yolu(ad), cikti)

    veri = ortak.Veri(secenek.arsiv)
    if not veri.arsiv_var:
        log("::warning::Arşiv klasörü yok; önceki çıktısı olmayan analizler yalnızca canlı veriyle hesaplanıyor.")

    moduller, hatali = [], []
    for ad in adlar:
        try:
            moduller.append((ad, importlib.import_module(f"analiz.{ad}")))
        except Exception:  # noqa: BLE001
            hatali.append(ad)
            hata_yaz(ad)
    moduller.sort(key=lambda c: getattr(c[1], "GUNLUK", False))  # Süre dolarsa hafif analizler üretilmiş olsun

    iz = kod_izi()
    for ad, modul in moduller:
        neden = koruma_nedeni(modul, onceki.get(ad), iz, veri, secenek.gunluk)
        if neden:
            log(f"– {ad}: {neden}, önceki çıktı korunuyor.")
            continue
        basla = time.monotonic()
        try:
            icerik = modul.uret(veri)
            ortak.yaz(ad, {**icerik, "iz": iz, **({} if veri.arsiv_var else {"arsivsiz": True})})
            log(f"✓ {ad}: {time.monotonic() - basla:.1f} sn")
        except Exception:  # noqa: BLE001
            hatali.append(ad)
            hata_yaz(ad)

    if hatali:
        sys.exit(f"Üretilemeyen analizler: {', '.join(hatali)}")


if __name__ == "__main__":
    main()
