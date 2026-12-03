# Olay gruplama: ölçüm sonucu (Aralık 2026)

Yeniden üretmek için: `git fetch origin arsiv` ve `python test/gruplama_olc.py` (`--hatalar` yanlışları listeler).

## Test seti

`gruplama_ciftleri.jsonl`: 458 haber çifti, 121'i "aynı olay". **Etiketleri elle isci-1 (Claude Sonnet 5.5) koydu;
insan denetiminden geçmedi.** Ölçüt: iki haber aynı somut gelişmeyi veriyorsa "aynı"; olayın sonraki aşaması, tepki,
açıklayıcı ya da köşe yazısı ve ertesi günkü benzer olay "farklı".

- 377 çift (`ornek`): arşivdeki iki yedekten benzerlik katmanlarına göre rastgele çekildi; kararsız kalınan yaklaşık
  30 aday sete alınmadı.
- 81 çift (`zor`): bilerek seçildi (aynı kişi farklı olay, sayı farkı, farklı kelimelerle aynı olay, görevdeki örnekler).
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
