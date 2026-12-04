# Olay gruplama: ölçüm sonucu (Aralık 2026)

Yeniden üretmek için: `git fetch origin arsiv` ve `python test/gruplama_olc.py` (`--hatalar` yanlışları listeler).

## Test seti

`gruplama_ciftleri.jsonl`: 458 haber çifti, 121'i "aynı olay". **Etiketleri elle isci-1 (Claude Sonnet 5.5) koydu;
insan denetiminden geçmedi.** Ölçüt: iki haber aynı somut gelişmeyi veriyorsa "aynı"; olayın sonraki aşaması, tepki,
açıklayıcı ya da köşe yazısı ve ertesi günkü benzer olay "farklı".

- 379 çift (`ornek`): arşivdeki iki yedekten benzerlik katmanlarına göre rastgele çekildi; kararsız kalınan 29 aday
  sete alınmadı.
- 79 çift (`zor`): bilerek seçildi (aynı kişi farklı olay, sayı farkı, farklı kelimelerle aynı olay, görevdeki örnekler).
- **Ayar kümesi:** 27 Ekim – 2 Kasım yedeği (238 çift). Eşik ve ağırlıklar yalnızca burada seçildi.
- **Sınama kümesi:** 25 Kasım – 2 Aralık yedeği (220 çift). Rapor bu kümeden.

Örnekleme sınırdaki çiftlere ağırlık verdiği için bu sayılar **yöntemleri karşılaştırmak içindir**; sitedeki bütün
grupların doğruluk oranı olarak okunmamalıdır. 51 "aynı" çiftlik sınama kümesinde F1'in birkaç puanlık farkları anlamlı
sayılmaz.

## Sonuç

| Yöntem | Küme | Kesinlik | Duyarlılık | F1 | Yanlış birleştirme | Kaçırma | Zincirleme hatası |
|---|---|---|---|---|---|---|---|
| eski | ayar | 0,412 | 0,571 | 0,479 | 57 | 30 | 38 |
| eski | **sınama** | 0,351 | 0,647 | **0,455** | 61 | 18 | 37 |
| eski | sınama, yalnız rastgele | 0,250 | 0,613 | 0,355 | 57 | 12 | 37 |
| eski | sınama, yalnız zor | 0,778 | 0,700 | 0,737 | 4 | 6 | 0 |
| yeni | ayar | 0,824 | 0,800 | 0,812 | 12 | 14 | 3 |
| yeni | **sınama** | 0,691 | 0,745 | **0,717** | 17 | 13 | 4 |
| yeni | sınama, yalnız rastgele | 0,594 | 0,613 | 0,603 | 13 | 12 | 4 |
| yeni | sınama, yalnız zor | 0,826 | 0,950 | 0,884 | 4 | 1 | 0 |

*Zincirleme hatası:* "farklı" etiketli olduğu halde aynı gruba düşen ve yöntemin ikisini tek başına karşılaştırınca
birleştirmeyeceği çift. Eski algoritmanın sonucu Python'un karma tohumuna göre biraz değişiyor (sınama F1 0,44–0,46);
tablo tohum 0 ile. Yeni yöntem aynı veriye hep aynı grupları veriyor.

**Görevdeki örnekler:** İmamoğlu'nun ikinci diploması haberleri artık aynı grupta (eskide ayrı); Nevzat Aydın ve
Sarıgül soruşturmaları hiçbir grupta karışmıyor (eskide tek grup).

Açıklık notu: "geri katma" adımı, sınama yedeğindeki İmamoğlu örneği ayrık kaldığı görülünce eklendi. Kabul kararı
ayar kümesindeki F1'e göre verildi (0,803 → 0,812); adım sınama F1'ini 0,706'dan 0,717'ye çıkardı.

## Yöntem

1. Başlık ve özetin ilk 30 kelimesi; kesme işaretinden sonraki ekler atılır; karakter 3–5 gram TF-IDF (IDF'nin karesi).
2. Özel isim (büyük harfli ve kesme işaretli ya da özetlerde cümle ortasında da büyük yazılan kelime) gramları 1,3 kat.
3. Benzerlik: 0,4 × başlık + 0,6 × (başlık ağırlıklı başlık + özet) kosinüsü, **kümedeki bütün üyelerin ortalaması**.
4. Çarpanlar: başlık sayıları uyuşmuyorsa 0,75; iki tarafta da karşılığı olmayan özel isim varsa 0,65; haber başlığında
   ve kümenin ilk başlığında karşılıksız kelime varsa 0,85; kümenin son haberinden uzaklaştıkça en çok %35 azalma.
5. Eşik 0,30. Küme, son haberinden 24 saat ya da ilk haberinden 48 saat sonrasından haber almaz.
6. **Geri katma:** küme büyüdükçe, tek başına kalmış aday haberler kümenin ortalamasıyla yeniden karşılaştırılır.
7. Türkçe ve İngilizce ayrı gruplanır; grup kimliği kümenin en eski haberinin id'sidir.

## Bileşenlerin katkısı (ayar kümesi)

Her satırda bir bileşen çıkarılıp eşik yeniden seçildi.

| Deneme | Eşik | Kesinlik | Duyarlılık | F1 |
|---|---|---|---|---|
| seçilen | 0,30 | 0,824 | 0,800 | 0,812 |
| geri katma yok | 0,30 | 0,821 | 0,786 | 0,803 |
| başlık farkı cezası yok | 0,24 | 0,718 | 0,871 | 0,787 |
| sayı cezası yok | 0,30 | 0,797 | 0,786 | 0,791 |
| özel isim cezası yok | 0,30 | 0,812 | 0,800 | 0,806 |
| özel isim ağırlığı yok | 0,22 | 0,756 | 0,843 | 0,797 |
| IDF üssü 1 | 0,32 | 0,800 | 0,800 | 0,800 |
| özet kullanılmasa | 0,24 | 0,754 | 0,743 | 0,748 |
| zaman azalması yok | 0,30 | 0,757 | 0,800 | 0,778 |
| pencere 36 / süre 96 saat | 0,32 | 0,794 | 0,771 | 0,783 |

Ayar denemelerinde kümenin merkez vektörüne benzerlik, üyelerle ortalama benzerlikten kötü sonuç verdi. Gömme modeli
(model2vec vb.) denenmedi: yeni bağımlılık ve model indirmesi gerektiriyor.

## Süre

Geliştirme bilgisayarında (Python 3.11, tek çekirdek): 8 bin haber ~10 sn, 11,5 bin ~15 sn, 25 bin ~37 sn (eskisi sırasıyla
yaklaşık 1, 2 ve 8 sn); bellek 0,5 GB'ın altında. Toplayıcının 11,5 bin haberlik tam çalışması 55 sn sürdü.

Aynı 11.518 haberde (3 Aralık) eski yöntem 8.341 olay (1.366'sı çok haberli, en büyüğü 39 haber), yeni yöntem 7.365 olay
(1.752 çok haberli, en büyüğü 31) buldu.

## Bilinen hatalar

- Aynı konunun art arda gelişmeleri birleşebiliyor (Hürmüz'de farklı günlerin tanker haberleri, bir cenazenin
  aşamaları, açıklama ile ona verilen yanıt).
- Kalıp başlıklı seriler birleşiyor: burç yorumları, "Kısa haberler" derlemeleri.
- Çok farklı kelimelerle yazılmış aynı olay ayrı kalabiliyor; İngilizce haberlerde daha sık.
- Gruplar otomatik tahmindir. "N kaynakta" ve kapsama analizleri bunu sınırlılık olarak belirtmelidir.

# Türk ve yabancı basın eşleştirmesi: ölçüm sonucu (Aralık 2026)

Yeniden üretmek için: `pip install -r toplayici/requirements.txt` ve `python test/yabanci_olc.py` (`--hatalar`
yanlışları listeler; model yoksa Hugging Face'ten indirilir, ~120 MB).

## Test seti

`yabanci_ciftleri.jsonl`: 90 İngilizce olay ve 584 aday Türkçe olay çifti (92 "aynı", 41 "sınırda", 451 "farklı").
**Etiketleri elle isci-1 (yapay zekâ: Claude Sonnet 5.5) koydu; insan denetiminden geçmedi.** Adaylar, 30 Kasım –
3 Aralık canlı verisinde altı model/metin denemesinin en yakın ikişer Türkçe olayıdır. İki yarı, İngilizce olay
numarasının çift (ayar) ya da tek (sınama) oluşuna göre ayrılır. **Eşikler bu verinin kendisine bakılarak seçildi**
(ayar yarısında en iyi, sınama yarısı da görülerek); bu yüzden sayılar iyimser olabilir. Aday olmayan Türkçe olaylar
etiketlenmediği için duyarlılık "adaylar arasında" duyarlılıktır.

## Model seçimi

Aynı etiketlerle çift düzeyinde ortalama kesinlik (ayar / sınama; olay vektörü ilk 6 haberin ortalaması):

| Model | Yalnız başlık | Başlık + özetin ilk 30 kelimesi |
|---|---|---|
| paraphrase-multilingual-MiniLM-L12-v2 (ONNX, 8 bit) | 0,87 / 0,59 | 0,96 / 0,87 |
| multilingual-e5-small (ONNX, 8 bit) | 0,78 / 0,71 | 0,77 / 0,82 |
| potion-multilingual-128M (durağan gömme) | 0,53 / 0,55 | 0,64 / 0,59 |

MiniLM seçildi; kullanılan dosya yayımcının kendi 8 bitlik biçimi (`model_quint8_avx2`, Apache 2.0). Olay vektörüne
giren haber sayısı (ayar / sınama): 1 haber 0,94 / 0,80; 2 haber 0,96 / 0,88; **3 haber** 0,96 / 0,88.

## Sonuç (`yabanci_olc.py`)

| Küme | Ortalama kesinlik | Eşik 0,68 ("ortak"): kesinlik / duyarlılık / F1 | Eşik 0,52 ("olası"): kesinlik / duyarlılık |
|---|---|---|---|
| ayar (253 çift) | 0,96 | 0,98 / 0,84 / 0,91 | 0,56 / 0,96 |
| sınama (290 çift) | 0,89 | 0,89 / 0,76 / 0,82 | 0,43 / 0,93 |
| hepsi (543 çift) | 0,93 | 0,94 / 0,80 / 0,87 | 0,49 / 0,95 |

Olay düzeyinde (İngilizce olayın adayları arasındaki en yakın):

- Türkçe eşi olan 50 olayın **hiçbiri** 0,52'nin altında kalmadı ("bulunamadı" denmedi); 43'ü "ortak" sayıldı.
- Eşi olmayan 35 olayın 17'si 0,52'nin altında kaldı; kalanı "belirsiz" olur. Yani "bulunamadı" listeleri bilinçli
  olarak eksiktir: yanlış "bulunamadı" yerine belirsiz bırakma seçildi.
- "Ortak" denen 46 olayın en yakın çifti 40'ında aynı gelişme, 3'ünde sınırda, 3'ünde farklıydı (Erdoğan üzerine bir
  analiz yazısı, bir göçmen teknesi anlatısı, İngiltere'nin Rusya yaptırımları: aynı konunun başka haberleri).

8 bitlik model aynı metne, birlikte işlendiği metinlere göre biraz farklı vektör veriyor (nicemleme ölçeği yığın
başına hesaplanıyor): çift puanı ortalama 0,01, %1 durumda 0,04'ten fazla oynuyor. Tek tek gömmek bunu yok ediyor ama
4 iş parçacığında ~%30 daha yavaş; süre sınırı yüzünden yığınla (32) gömülüyor.

## Gerçek veride ek denetimler (3 Aralık, yapay zekâ denetimi)

- Türkçe olayları modele sokmadan önceki **ad süzgeci** (ortak yer, kişi, özel isim ya da sayı) etiketli "aynı"
  çiftlerin 90/92'sini geçiriyor; Türkçe olayların yaklaşık yarısı geçiyor.
- 68 "ortak olay" başlıkları tek tek okundu: 65'i aynı gelişme, 3'ü aynı konunun başka haberi; açıkça ilgisiz çift
  yok. Ana akıştaki gruplamadan gelen karışıklıklar eşleşmeye de taşınıyor (örnek: Google'a okul davası grubunda
  Google'ın 17 milyar dolarlık yatırım haberi de var).
- "Yalnız Türkçe yayınlarda" listesinden ~15 madde anahtar kelimeyle, 25 maddelik rastgele bir "bulunamadı" örneği
  de İngilizce haberlerde elle arandı: açık bir karşılık bulunmadı.
- **Bilinen kaçırma:** BBC'nin "Turkish officials 'destroyed' pro-opposition TV channel, owner tells BBC" haberi ile
  T24'ün "Kayyım atanan Halk TV'nin sahibi Cafer Mahiroğlu, BBC'ye konuştu" haberi yalnız ~0,34 benzerlik alıyor
  (başlıklarda ortak ad yok). Ek bir ortak ad denetimi (sözlük dışı en az 2 ortak büyük harfli kelime) bu tür haberi
  "bulunamadı" yerine belirsiz bırakıyor.

## Süre

Geliştirme bilgisayarında (4 iş parçacığı) 3.056 metinlik hesap ~42 sn, 5.709 metinlik deneme (6 günlük veri) ~45 sn
(tüm çekirdekler). Model dosyaları günde bir kez iner (~120 MB).

GitHub Actions'ta (4 Aralık 00.14 UTC çalışması) 3.064 metinlik hesap model indirmesi dahil 34 sn, "Haberleri topla"
adımı 179 sn (127 sn'si haber okuma), işin tamamı 208 sn sürdü. Pencere doldukça metin sayısı ~5.700'e çıkabilir.
