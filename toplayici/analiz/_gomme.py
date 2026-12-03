"""Çok dilli cümle gömme (yabanci.py kullanır; "_" ile başladığı için analiz modülü sayılmaz).

Model: sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2'nin 8 bitlik ONNX biçimi (Apache 2.0, ~120 MB).
torch, API anahtarı ve ücretli servis gerekmez. Dosyalar Hugging Face'ten sabit bir sürümden indirilir, SHA-256
özetleri denetlenir ve NEWSESF_MODEL klasöründe (yoksa geçici klasörde) saklanır. Actions'ta her çalışma temiz
başladığı için günde bir kez yeniden iner.
"""

import hashlib
import os
import tempfile
import time

import requests

from topla import log

DEPO = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
SURUM = "e8f8c211226b894fcb81acc59f3b34ba3efd5f42"
DOSYALAR = {  # yerel ad: (depodaki yol, SHA-256)
    "model.onnx": ("onnx/model_quint8_avx2.onnx", "98a01d88b7de996cdea58c32ca71208c09968d143798814b2ea09d3439dc334f"),
    "tokenizer.json": ("tokenizer.json", "2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8"),
}
KLASOR = os.environ.get("NEWSESF_MODEL") or os.path.join(tempfile.gettempdir(), "newsesf-model")
INDIRME_SURESI = 60   # İki dosya için toplam saniye
DIZI_SINIRI = 64      # Bir metnin modele giren en fazla parçası (token)
YIGIN = 32
BOYUT = 384


def _ozet(yol):
    ozet = hashlib.sha256()
    with open(yol, "rb") as dosya:
        for parca in iter(lambda: dosya.read(1 << 20), b""):
            ozet.update(parca)
    return ozet.hexdigest()


def dosyalari_hazirla():
    """Eksik ya da bozuk model dosyalarını indirir; {yerel ad: yol}."""
    os.makedirs(KLASOR, exist_ok=True)
    son = time.monotonic() + INDIRME_SURESI
    yollar = {}
    for ad, (uzak, beklenen) in DOSYALAR.items():
        yol = yollar[ad] = os.path.join(KLASOR, ad)
        if os.path.exists(yol) and _ozet(yol) == beklenen:
            continue
        basla = time.monotonic()
        with requests.get(f"https://huggingface.co/{DEPO}/resolve/{SURUM}/{uzak}", stream=True, timeout=20) as yanit:
            yanit.raise_for_status()
            with open(yol + ".gecici", "wb") as dosya:
                for parca in yanit.iter_content(1 << 20):
                    dosya.write(parca)
                    if time.monotonic() > son:
                        raise TimeoutError(f"Model {INDIRME_SURESI} sn içinde indirilemedi: {uzak}")
        if _ozet(yol + ".gecici") != beklenen:
            os.remove(yol + ".gecici")
            raise ValueError(f"Model dosyasının özeti beklenenden farklı, kullanılmadı: {uzak}")
        os.replace(yol + ".gecici", yol)
        log(f"  model dosyası indi: {ad} ({time.monotonic() - basla:.1f} sn)")
    return yollar


class Model:
    def __init__(self):
        # Ağır kütüphaneler yalnızca bu analiz hesaplanırken yüklenir.
        import numpy
        import onnxruntime
        from tokenizers import Tokenizer

        yollar = dosyalari_hazirla()
        self.np = numpy
        self.oturum = onnxruntime.InferenceSession(yollar["model.onnx"], providers=["CPUExecutionProvider"])
        self.parcalayici = Tokenizer.from_file(yollar["tokenizer.json"])
        self.parcalayici.no_padding()
        self.parcalayici.enable_truncation(DIZI_SINIRI)
        self.dolgu = self.parcalayici.token_to_id("<pad>")

    def gom(self, metinler, son=None):
        """Metinlerin birim uzunluktaki vektörleri (satır sırası korunur). son (time.monotonic) geçilirse
        hesap yarıda bırakılır ve kalan satırlar sıfır kalır; (vektörler, tamamlandı mı) döner."""
        np = self.np
        sonuc = np.zeros((len(metinler), BOYUT), dtype=np.float32)
        if not metinler:
            return sonuc, True
        kodlar = [k.ids for k in self.parcalayici.encode_batch(list(metinler))]
        sira = sorted(range(len(kodlar)), key=lambda i: len(kodlar[i]))  # Benzer boylar bir arada: az dolgu
        for bas in range(0, len(sira), YIGIN):
            if son is not None and time.monotonic() > son:
                return sonuc, False
            secili = sira[bas:bas + YIGIN]
            boy = max(len(kodlar[i]) for i in secili)
            kimlik = np.full((len(secili), boy), self.dolgu, dtype=np.int64)
            maske = np.zeros((len(secili), boy), dtype=np.int64)
            for satir, i in enumerate(secili):
                kimlik[satir, :len(kodlar[i])] = kodlar[i]
                maske[satir, :len(kodlar[i])] = 1
            gizli = self.oturum.run(None, {"input_ids": kimlik, "attention_mask": maske,
                                           "token_type_ids": np.zeros_like(kimlik)})[0]
            ortalama = (gizli * maske[:, :, None]).sum(1) / maske.sum(1)[:, None]
            sonuc[secili] = ortalama / np.linalg.norm(ortalama, axis=1, keepdims=True)
        return sonuc, True
