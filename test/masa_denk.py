"""Araştırma masasının tarayıcıdaki sınıflaması Python analizleriyle aynı sonucu veriyor mu?

Arşivdeki haberler için konu eşleşmesi (gundem.Arama) ve çerçeveleme işaretleri (cerceve.Cozumleyici) burada hesaplanır,
test/masa_denk.js aynı haberleri site/masa-cekirdek.js ile işleyip karşılaştırır; uyum, örnekleme ve CSV de sınanır.

  git fetch origin arsiv && git worktree add arsiv origin/arsiv   # bir kez
  python test/masa_denk.py                                        # Node gerekir
"""

import glob
import json
import os
import subprocess
import sys
import tempfile

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(KOK, "toplayici"))

from analiz import masa, ortak  # noqa: E402
from analiz.cerceve import SOZLUK as CERCEVE_SOZLUGU, Cozumleyici, kelimeler  # noqa: E402
from analiz.gundem import SOZLUK as KONU_SOZLUGU, Arama  # noqa: E402


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    veri = ortak.Veri()
    if not veri.arsiv_var:
        sys.exit(f"Arşiv klasörü bulunamadı: {veri.arsiv}")
    sozluk = masa.uret(veri)
    konular = ortak.json_oku(KONU_SOZLUGU)["konular"]
    cerceve = ortak.json_oku(CERCEVE_SOZLUGU)
    arama = {dil: Arama(konular, dil) for dil in ("tr", "en")}
    cozumleyici = {dil: Cozumleyici(cerceve, dil) for dil in ("tr", "en")}

    haberler = []
    for yol in sorted(glob.glob(os.path.join(glob.escape(veri.arsiv), "haberler", "*.jsonl"))):
        with open(yol, encoding="utf-8") as dosya:
            for satir in dosya:
                h = json.loads(satir)
                dil = "en" if veri.kaynaklar.get(h["kaynak"], {}).get("dil") == "en" else "tr"
                baslik, ozet = h["baslik"], h.get("ozet") or ""
                haberler.append({
                    "id": h["id"], "dil": dil, "baslik": baslik, "ozet": ozet,
                    "konu": {konular[no]["id"]: b for no, b in arama[dil].konular(baslik, ozet).items()},
                    "konu_baslik": sorted(konular[no]["id"] for no in arama[dil].konular(baslik, "")),
                    "isaret": [g for _, _, g in cozumleyici[dil].isaretler(baslik, kelimeler(baslik, dil))],
                })

    with tempfile.TemporaryDirectory() as klasor:
        yol = os.path.join(klasor, "beklenen.json")
        with open(yol, "w", encoding="utf-8") as dosya:
            json.dump({"sozluk": sozluk, "haberler": haberler}, dosya, ensure_ascii=False)
        sys.exit(subprocess.run(["node", os.path.join(KOK, "test", "masa_denk.js"), yol]).returncode)


if __name__ == "__main__":
    main()
