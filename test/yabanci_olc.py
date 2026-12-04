"""Türkçe–İngilizce olay eşleştirmesinin ölçümü (analiz/yabanci.py'nin modeli, vektörü ve eşikleriyle).

  pip install -r toplayici/requirements.txt
  python test/yabanci_olc.py              # model yoksa indirilir (~120 MB; klasör: NEWSESF_MODEL)
  python test/yabanci_olc.py --hatalar    # eşiklerin yanlış bildiği çiftleri de yazar

Etiketli çiftler: yabanci_ciftleri.jsonl. Çift düzeyi, İngilizce olay numarasının tekliğine/çiftliğine göre iki
yarıda ayrı verilir. Olay düzeyindeki sayılar yalnız etiketlenen adaylar üzerindendir; aday olmayan Türkçe
olaylar ve tek haber düzeyindeki ek denetimler (yabanci.py) bu ölçümde yoktur.
"""

import argparse
import json
import os
import sys
import time

BURASI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(BURASI), "toplayici"))

from analiz import _gomme, yabanci  # noqa: E402

CIFT_DOSYASI = os.path.join(BURASI, "yabanci_ciftleri.jsonl")


def oku():
    with open(CIFT_DOSYASI, encoding="utf-8") as dosya:
        next(dosya)  # Açıklama satırı
        return [json.loads(satir) for satir in dosya]


def olay_vektorleri(model, olaylar):
    """{olayın haber kimlikleri: vektör}: ilk UYE haberin vektörlerinin birim uzunluğa getirilmiş ortalaması."""
    haberler = {h["id"]: h for uyeler in olaylar for h in uyeler[:yabanci.UYE]}
    vektorler, _ = model.gom([yabanci.model_metni(h) for h in haberler.values()])
    sira = {kimlik: no for no, kimlik in enumerate(haberler)}
    sonuc = {}
    for uyeler in olaylar:
        anahtar = tuple(h["id"] for h in uyeler)
        v = vektorler[[sira[k] for k in anahtar[:yabanci.UYE]]].mean(0)
        sonuc[anahtar] = v / model.np.linalg.norm(v)
    return sonuc


def virgul(x):
    return f"{x:.2f}".replace(".", ",")


def cift_raporu(ciftler, ad):
    """ciftler: [(benzerlik, aynı mı)]"""
    sirali = sorted(ciftler, key=lambda c: -c[0])
    dogru, toplam_kesinlik = 0, 0.0
    for no, (_, ayni) in enumerate(sirali, 1):
        if ayni:
            dogru += 1
            toplam_kesinlik += dogru / no
    print(f"{ad}: {len(ciftler)} çift, {dogru} aynı; ortalama kesinlik {virgul(toplam_kesinlik / dogru)}")
    for etiket, esik in (("ortak", yabanci.ORTAK_ESIK), ("olası", yabanci.OLASI_ESIK)):
        tahmin = [ayni for s, ayni in ciftler if s >= esik]
        tp = sum(tahmin)
        kesinlik, duyarlilik = tp / max(len(tahmin), 1), tp / dogru
        f1 = 2 * kesinlik * duyarlilik / max(kesinlik + duyarlilik, 1e-9)
        print(f"  {etiket} eşiği {virgul(esik)}: kesinlik {virgul(kesinlik)}, duyarlılık {virgul(duyarlilik)}, F1 {virgul(f1)}")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ayristirici = argparse.ArgumentParser()
    ayristirici.add_argument("--hatalar", action="store_true")
    secenek = ayristirici.parse_args()

    olaylar = oku()
    model = _gomme.Model()
    basla = time.monotonic()
    vek = olay_vektorleri(model, [o["en"] for o in olaylar] + [a["tr"] for o in olaylar for a in o["adaylar"]])
    sure = time.monotonic() - basla
    kimlik = lambda uyeler: tuple(h["id"] for h in uyeler)

    satirlar = []  # (olay, aday, benzerlik)
    for o in olaylar:
        for a in o["adaylar"]:
            satirlar.append((o, a, float(vek[kimlik(o["en"])] @ vek[kimlik(a["tr"])])))
    print(f"{len(olaylar)} İngilizce olay, {len(satirlar)} aday çift "
          f"({sum(a['etiket'] == 'sinirda' for _, a, _ in satirlar)} sınırda çift ölçüme katılmaz); gömme {sure:.1f} sn\n")
    for ad, kalan in (("ayar yarısı (çift numaralı olaylar)", 0), ("sınama yarısı (tek numaralı)", 1), ("hepsi", None)):
        cift_raporu([(s, a["etiket"] == "ayni") for o, a, s in satirlar
                     if a["etiket"] != "sinirda" and (kalan is None or o["olay"] % 2 == kalan)], ad)

    # Olay düzeyi: İngilizce olayın adayları arasındaki en yüksek benzerliğe göre karar
    karar = []
    for o in olaylar:
        puanli = [(s, a["etiket"]) for p, a, s in satirlar if p is o]
        etiketler = {e for _, e in puanli}
        durum = "var" if "ayni" in etiketler else "sinirda" if "sinirda" in etiketler else "yok"
        karar.append((durum, max(puanli)))
    var = [c for c in karar if c[0] == "var"]
    yok = [c for c in karar if c[0] == "yok"]
    print(f"\nOlay düzeyi: Türkçe eşi olan {len(var)}, olmayan {len(yok)}, yalnız sınırda adayı olan {len(karar) - len(var) - len(yok)}")
    print(f"  eşi olduğu halde 'bulunamadı' ({virgul(yabanci.OLASI_ESIK)} altı): {sum(s < yabanci.OLASI_ESIK for _, (s, _) in var)}/{len(var)}")
    print(f"  eşi olmayıp 'bulunamadı' denebilen: {sum(s < yabanci.OLASI_ESIK for _, (s, _) in yok)}/{len(yok)}")
    ust = [etiket for _, (s, etiket) in karar if s >= yabanci.ORTAK_ESIK]
    print(f"  'ortak' ({virgul(yabanci.ORTAK_ESIK)} ve üzeri) denen olay {len(ust)}: en yakın çifti aynı {ust.count('ayni')}, "
          f"sınırda {ust.count('sinirda')}, farklı {ust.count('farkli')}")
    print(f"  eşi olan olaylardan 'ortak' denen: {sum(s >= yabanci.ORTAK_ESIK for _, (s, _) in var)}/{len(var)}")

    if secenek.hatalar:
        print()
        for o, a, s in sorted(satirlar, key=lambda c: -c[2]):
            if (a["etiket"] == "farkli" and s >= yabanci.ORTAK_ESIK) or (a["etiket"] == "ayni" and s < yabanci.OLASI_ESIK):
                print(f"{a['etiket']:6s} {s:.3f}  {o['en'][0]['baslik'][:80]}  ||  {a['tr'][0]['baslik'][:80]}")


if __name__ == "__main__":
    main()
