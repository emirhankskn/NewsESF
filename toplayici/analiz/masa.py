"""Araştırma masası (site/masa.html) için arşivin gün listesi, kaynak bilgisi ve tarayıcıdaki otomatik sınıflama sözlükleri.

Süzme, indirme ve elle kodlama bütünüyle tarayıcıdadır (site/masa-cekirdek.js, site/masa.js); haberler arşivin günlük
dosyalarından okunur. Sözlükler gundem.py ve cerceve.py'ninkilerdir; tarayıcıdaki eşleşmenin Python ile aynı sonucu
verdiği test/masa_denk.py ile sınanır (o iki modülün eşleşme kuralı değişirse masa-cekirdek.js de değişmeli).
"""

import glob
import os

from analiz import ortak
from analiz.cerceve import SOZLUK as CERCEVE_SOZLUGU
from analiz.gundem import KIRILMA, OZET_ESIK, OZET_KELIME, SOZLUK as KONU_SOZLUGU


def gun_dosyalari(arsiv):
    """[[gün, kayıt sayısı, bayt]]: arşivin haberler/ klasörü (gün, haberin ilk görüldüğü UTC günü)."""
    sonuc = []
    for yol in sorted(glob.glob(os.path.join(glob.escape(arsiv), "haberler", "*.jsonl"))):
        with open(yol, "rb") as dosya:
            icerik = dosya.read()
        sonuc.append([os.path.basename(yol)[:10], sum(1 for s in icerik.splitlines() if s.strip()), len(icerik)])
    return sonuc


def uret(veri):
    konular = ortak.json_oku(KONU_SOZLUGU)["konular"]
    cerceve = ortak.json_oku(CERCEVE_SOZLUGU)
    return {
        "pencere": veri.pencere(None),
        "depo": os.environ.get("GITHUB_REPOSITORY"),  # "sahip/ad"; bilgisayarda boş
        "gunler": gun_dosyalari(veri.arsiv),
        "eksik": veri.arsiv_ozeti()["eksik"],
        "kirilma": KIRILMA,
        "kaynaklar": [{"id": k, **{a: b[a] for a in ("ad", "sahiplik", "kapsam", "dil", "aktif")}}
                      for k, b in veri.kaynaklar.items()],
        "konu": {"ozet_kelime": OZET_KELIME, "ozet_esik": OZET_ESIK,
                 "konular": [{a: k[a] for a in ("id", "ad", "tr", "en", "cikar") if a in k} for k in konular]},
        "cerceve": {"kumeler": cerceve["kumeler"], "haric": cerceve["haric"],
                    "gruplar": [{a: g[a] for a in ("id", "kume", "ad", "tr", "en") if a in g}
                                for g in cerceve["gruplar"]]},
    }
