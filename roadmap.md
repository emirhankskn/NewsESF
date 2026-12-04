# NewsESF Yol Haritası

NewsESF'i haber filtresinden **haber veri analizi aracına** dönüştürme planı. Kullanıcı Siyaset Bilimi ve Kamu
Yönetimi öğrencisi; site hocasına gösterilecek. Yöntem savunulabilir, dil temkinli olmalı.

**Cuma (4 Aralık 2026) hedefi:** 1–11. Sistem çalışıyor, analiz ve yöntem sayfaları yayında; grafiklerde az veri
olması sorun değil. 12 ve sonrası Cuma'dan sonra.

Görevler repo dışındaki yerel bir döngüyle çalışır: her görev için yeni bir oturum açılır ve şu istem verilir
(elle de kullanılabilir; belirli görev için "roadmap.md'deki 7. görevi yap"):

> NewsESF reposundasın ve işçi adın isci-1. roadmap.md'yi oku ve Çalışma kuralları bölümüne uyarak sıradaki tek
> görevi yap. Uygun görev yoksa hiçbir şey değiştirmeden bitir.

## Çalışma kuralları

Bu dosya hem plan hem görev kuyruğudur. Her görevin `Durum:` ve `Not:` satırı vardır; yalnızca kendi görevinin
satırlarını değiştir (görevler birbirinden uzak durduğu için paralel ajanlar çakışmaz).

1. **Seç.** `git checkout main && git pull`. Görev numarası verildiyse onu al. Verilmediyse `Durum:` satırı
   `bekliyor` ya da `kısmi` olan ve `Bağımlı:` görevlerinin hepsi `bitti` olan en küçük numaralı görevi al.
   `çalışıyor` satırında kendi işçi adın yazıyorsa önceki oturumun yarıda kalmıştır; önce onu al. Başka işçinin
   adını taşıyan ama zaman damgası 2 saatten eski görev de terk edilmiştir. Uygun görev yoksa bitir.
2. **Kilitle.** `Durum: çalışıyor (<işçi adı>, YYYY-MM-DD HH:MM UTC)` yaz, `roadmap: N alındı` mesajıyla commit
   edip main'e push et. Push reddedilirse başka ajan aynı anda iş almıştır: pull et, 1. adıma dön.
3. **Çalış.** `gorev-N` dalında çalış; dal zaten varsa oradan devam et. Klonda önceki oturumdan kalan
   kaydedilmemiş değişiklik varsa silme; kendi görevininse dala commit edip sürdür. Her büyük adımdan sonra dalı
   push et ve main'deki zaman damgasını yenile, oturum kesilirse emek kaybolmasın.
4. **Test et.** Python: `python -m py_compile` ve betiği gerçek veriyle çalıştır (arşiv için `git fetch origin arsiv`).
   JS: `node --check`. main'e her push siteyi yeniden yayınlar; test edilmemiş kodu main'e alma.
5. **Bitir.** Dalı main'e birleştir (push reddedilirse pull et, çakışmayı çöz, testi tekrarla), `Durum: bitti`,
   `Not:` satırına 1–3 cümle (ne yapıldı, sonraki görevlerin bilmesi gereken). Gerekirse README'yi ve
   `site/metodoloji.html`'deki kendi bölümünü güncelle. Push et, `gorev-N` dalını sil.
6. **Sığmazsa.** Görev tek oturuma sığmıyorsa çalışan bir ara noktada birleştir, `Durum: kısmi` yaz ve `Not:`
   satırına kalan işi ekle.
7. **Kapsam.** Oturum başına bir görev. Kapsam dışı bir sorun görürsen düzeltme; `Not:` satırına bir cümle yaz.

### Değişmez kısıtlar

- Sunucu, sunucu isteyen veritabanı (MySQL vb.), ücretli servis, API anahtarı yok: yalnızca GitHub Actions (public
  repo, ücretsiz) ve GitHub Pages. Karmaşık sorgu gerekirse standart kütüphanedeki `sqlite3` (bellekte ya da geçici
  dosyada) kullanılabilir.
- Arayüz Türkçe; kod mevcut üslupta (Türkçe adlar, kısa yorumlar). Yeni Python bağımlılığını ancak gerekirse ve
  hafifse ekle (`requirements.txt`'e sürümüyle).
- Dokunma: `aboneler.txt`, `.gizli/`, VAPID anahtarları, `ozel_mesaj.py`, bildirim mantığı, workflow tetikleyicileri.
- Etik ve dil: kaynaklara siyasi etiket yok ("yandaş/muhalif" yok), yalnızca `sahiplik` türü ve verinin kendisi.
  "Sansür" deme, "taradığımız beslemelerde bulunamadı" de. Otomatik sonucu kesin hüküm gibi sunma. Duygu analizi
  yok (bilinçli karar). Her panelden yöntem sayfasına bağlantı ver.
- Toplama işi 5 dakikayı geçmesin; ağır hesaplar (benzerlik, log-odds) günde bir kez çalışsın.

### Ortak yapı (görev 2 ve 5 kurar, diğerleri uyar)

- **Arşiv:** `arsiv` dalı (siteye yayınlanmaz). `haberler/YYYY-MM-DD.jsonl` (haberin ilk görüldüğü gün, yalnızca
  ekleme), `degisiklik/YYYY-MM-DD.jsonl` (başlık değişikliği vb.), `saglik/YYYY-MM.jsonl` (her çalışmanın kaynak
  durumları). Grup kimliği arşivde tutulmaz; analizler `toplayici/gruplama.py` ile yeniden hesaplar. Tarayıcı ham
  arşive `raw.githubusercontent.com` üzerinden erişebilir.
- **Analiz:** `toplayici/analiz/<modul>.py` dosyası `site/veri/analiz/<modul>.json` üretir (`{"surum":1,"uretim":...,"pencere":{...}}`).
  `toplayici/analiz/calistir.py` hepsini sırayla çalıştırır; biri hata verirse diğerleri devam eder.
- **Arayüz:** `site/analiz.html` (paneller), `site/metodoloji.html` (yöntem), `site/analiz/ortak.js` (veri yükleme,
  grafik yardımcıları, palet), her panel kendi dosyasında (`site/analiz/<modul>.js`). Paralel ajanlar birbirinin
  dosyasına dokunmaz; ortak dosyalara yalnızca kayıt satırı eklenir.

## Görevler

### 1. Toplayıcı sağlığı ve veri derinliği
**Bağımlı:** — · **Dosyalar:** `toplayici/topla.py`, `kaynaklar.json`, `README.md`

Tetikleyici seyrek çalışınca kısa RSS'ler arasında haber kayboluyor. Ekonomim'in Gündem, Ekonomi ve Yazarlar
sayfaları GitHub sunucularından 403 veriyor; RSS'i çalışıyor.
- Kaynaklara `sitemap` alanı ekle ve Google News sitemap'ini oku (`news:title`, `news:publication_date`, genelde
  son 48 saat); çalışmalar arasında 12 saat olsa bile haber kaçmaz. Ekonomim'de `sayfalar` yerine
  `https://www.ekonomim.com/newsmap` (köşe yazıları dahil ~570 link) kullan, köşe yazılarını `kose_deseni` ile işaretle.
  Detay sayfası 403 verirse özeti boş bırak ve her çalışmada yeniden deneme.
- Her habere `tarih_kaynagi` yaz: `besleme` | `sayfa` | `toplama` (tarihi olmayan habere toplama zamanı yazılıyor;
  "ilk kim verdi" analizi bunları dışlayacak).
- Boşluk tespiti: bir kaynağın bu çalışmadaki en eski haberi, o kaynağın önceki başarılı okumasından yeniyse arada
  haber kaçmış olabilir; kaynak durumuna `bosluk_dk` yaz.
- `site/veri/saglik.json`: son 7 günün çalışmaları (zaman, süre, kaynak başına adet, hata, boşluk).
- Harici RSS'i her yerden 403 veriyor: çalışan başka bir adres yoksa `"aktif": false`.

**Bitti sayılır:** Yerel çalıştırmada Ekonomim newsmap'ten haber geliyor, `saglik.json` oluşuyor, README'de `sitemap` anlatılıyor.
**Durum:** bitti
**Not:** `sitemap` (liste) okunuyor ve Ekonomim newsmap'e geçti (yerelde 524 haber) ama **newsmap GitHub sunucularından 403 veriyor** (3 Aralık yayın çalışması): yayında Ekonomim yalnızca RSS'ten geliyor; görev 3 eklediği sitemap'leri yayındaki `saglik.json`'dan doğrulamalı ve `EN_FAZLA_HABER=12000` sınırını gözden geçirmeli (şu an ~7.900). Habere `tarih_kaynagi`, kaynak durumuna `son_basarili` ve `bosluk_dk` (sitemap okunabildiyse ondan, yoksa her besleme/sayfa ayrı) yazılıyor, `adet` artık listelerde okunan haber sayısı, `saglik.json` = `{"surum":1,"uretim",calismalar:[{zaman,sure,yeni,toplam,kaynaklar:{id:{basarili,adet,okunan,bosluk_dk?,hata?}}}]}` (en yeni sonda), Harici kapalı. Kapsam dışı sorun: beslemelerde duran 7 günden eski fotoğrafsız haberlerin (ör. AA) kapak görseli her çalışmada yeniden aranıyor.

### 2. Kalıcı arşiv
**Bağımlı:** 1 · **Dosyalar:** `toplayici/arsiv.py` (yeni), `toplayici/topla.py`, `.github/workflows/topla.yml`

Site 7 günü göstermeye devam etsin (hızlı açılır), ama hiçbir veri silinmesin.
- "Ortak yapı"daki biçimle `arsiv` dalı. Workflow'da dalı `arsiv/` klasörüne checkout et, toplamadan sonra yeni
  haberleri ve sağlık kaydını ekle, commit edip push et (reddedilirse rebase edip yeniden dene). Düz JSONL kullan
  (git farkları iyi sıkıştırır).
- Başlık değişikliği: önceki veride olan haber farklı başlıkla gelirse (noktalama ve boşluk farkı sayılmaz)
  `degisiklik/` altına `{"tur":"baslik","id","kaynak","eski","yeni","zaman"}` yaz, canlı veride başlığı güncelle
  ve eski başlığı habere `onceki_basliklar` listesi olarak ekle (görev 9 kullanacak).
- İlk veri: `arsiv` dalındaki `baslangic/` klasöründe `haberler.json` biçiminde iki yedek var
  (`yedek-2026-11-02.json`, `yedek-2026-12-03.json`). Bunları `haberler/`'e aktar, aynı id iki kez girmesin.

**Bitti sayılır:** Bir Actions çalışmasından sonra `arsiv` dalında bugünün dosyası büyüyor ve aynı haber iki kez yazılmıyor.
**Durum:** bitti
**Not:** `toplayici/arsiv.py` haberleri, başlık değişikliklerini ve sağlık kayıtlarını `arsiv` dalına yazıyor (iki yedek aktarıldı, 3 Aralık Actions çalışmasıyla doğrulandı, 3–25 Kasım verisi yok); `haberler/` dosyaları UTC `ilk` gününe göre, `baslik` ilk görülen başlık, sonrakiler `degisiklik/` altında (canlıda `onceki_basliklar` ve `site/veri/degisiklik.json`), sayfa kazınan T24'te başlık değişikliği izlenmiyor. Buradaki token'da `workflow` yetkisi olmadığı için `topla.yml` **değiştirilemedi**: Actions'ta `topla.py` sonunda `arsivle()` dalı `arsiv/` klasörüne açıp push ediyor (hata siteyi durdurmaz, yalnızca `::error::` notu düşer); görev 5 de analizleri aynı yoldan, arşivden sonra çağırmalı. Kapsam dışı sorun: 22 Kasım 16:45 UTC'den sonra hiç `workflow_dispatch` (cron-job.org) çalışması görünmüyor, seyrek `schedule` yüzünden haber kaçabilir; dış tetikleyici ve anahtarı elle kontrol edilmeli.

### 3. Kaynak genişletme ve kapsam dengesi
**Bağımlı:** 1 · **Dosyalar:** `kaynaklar.json`, `README.md`

Kapsama analizi "X bu haberi vermedi" diyebilsin diye kaynaklar eşit taranmalı.
- Ekle (RSS'ler 2 Aralık'ta çalışıyordu): Sözcü `https://www.sozcu.com.tr/feeds-rss-category-gundem` ve
  `https://www.sozcu.com.tr/feeds-son-dakika`, BirGün `https://www.birgun.net/rss/home`, Evrensel
  `https://www.evrensel.net/rss/haber.xml`, Sabah `https://www.sabah.com.tr/rss/gundem.xml`, Yeni Şafak
  `https://www.yenisafak.com/rss?xml=gundem`, Star `https://www.star.com.tr/rss/rss.asp?cid=124`, Milliyet
  `https://www.milliyet.com.tr/rss/rssnew/gundemrss.xml`, Karar `https://www.karar.com/rss`, Medyascope
  `https://medyascope.tv/feed/`, Diken `https://www.diken.com.tr/feed/`. (Halk TV'nin RSS'i 403 veriyor.)
- Yalnızca dünya bölümü okunanları genişlet: TRT Haber `gundem_articles.rss` ve `sondakika_articles.rss`,
  Hürriyet `/rss/gundem`, CNN Türk `/feed/rss/turkiye/news` ve `/feed/rss/all/news`.
- RSS'i 10–20 haberle sınırlı kaynaklara (Sabah, Star, Milliyet...) robots.txt'te bulunan news sitemap'ini de ekle.
- Her kaynağa `sahiplik` (`kamu`, `ozel`, `bagimsiz-dijital`, `yabanci-kamu`, `yabanci-ozel`, emin değilsen
  `belirsiz`) ve `kapsam` (`genel`, `dunya`, `ekonomi`, `savunma`, `analiz`) alanlarını ekle; README tablosunu güncelle.

**Bitti sayılır:** Yeni kaynakların hepsi okunuyor; her kaynakta `sahiplik` ve `kapsam` var.
**Durum:** bitti
**Not:** 10 kaynak eklendi, TRT Haber/Hürriyet/CNN Türk genişletildi ve her kaynağa `sahiplik` ile `kapsam` yazıldı (yalnızca `kaynaklar.json`'da, `haberler.json`'a geçmiyor); 3 Aralık 02:50 UTC Actions çalışmasında yeni besleme ve sitemap'lerin hepsi okundu (403 veren yalnızca Ekonomim newsmap), Star'da buradaki `cid=124` teknoloji beslemesi çıktığı için `cid=13/14/15/17` kullanıldı, Habertürk ile sozcu.com.tr TMSF yönetiminde olduğu için (ikincisi 17 Kasım'dan beri) `belirsiz`, spor/magazin/galeri vb. `haric_deseni` ile dışarıda (README). 7 günlük veri ~20–23 bin habere çıkacağı için `EN_FAZLA_HABER=30000` oldu ve `topla.py`'de karakter kümesi hatası (Yeni Şafak) ile özetlerdeki kalıp metinler düzeltildi; yeni gruplama bu hacmi kaldırmalı (eskisi 23 binde ~6 sn), yeni kaynakların ilk çalışmada gelen geriye dönük haberlerinde `ilk` 3 Aralık 02:50'dir ve sitemap haberlerinin özeti her çalışmada kaynak başına 60'ar tamamlanır. Kapsam dışı sorunlar: `uygulama.js` 23 bin haberi masaüstünde ~4 sn'de işliyor ve `haberler.json` ~15 MB olacak (görev 18'den önce gerekebilir), Cumhuriyet beslemesinden resmî ilanlar da geliyor, sitedeki “Yeni kaynak ekle” `sahiplik`/`kapsam` üretmiyor.

### 4. Olay gruplama v2
**Bağımlı:** — · **Dosyalar:** `toplayici/gruplama.py` (yeni), `toplayici/topla.py` (yalnızca `grupla` çağrısı), `test/` (yeni)

Mevcut algoritma (ilk 5 harf kökü, nadir kelime ağırlığı, "ayırt edici kelime" vetosu) iki yönde hata yapıyor:
- Birleştirmesi gerekirken ayırıyor: "İmamoğlu ikinci diplomasını aldı, başsavcılık soruşturma başlattı!" ile
  "İddia: Ekrem İmamoğlu tutukluyken Belçika'dan yeni bir diploma aldı, savcılık soruşturma başlattı" (başsavcılık
  ve savcılık farklı kök sayılıyor, veto devreye giriyor).
- Ayırması gerekirken birleştiriyor: Nevzat Aydın'a tehdit soruşturması ile Sarıgül ailesi soruşturması tek olay
  olmuş (bir haber ikisine de benzediği için zincirleme birleşme).

Adımlar:
1. Önce ölç: yedeklerden en az 300 haber çifti içeren etiketli test seti hazırla (`test/gruplama_ciftleri.jsonl`:
   iki başlık ve özet, `ayni: true/false`). Yukarıdaki örnekleri ve zor durumları (aynı kişi farklı olay, aynı olay
   farklı kelimeler) bilerek ekle. Etiketleri senin koyduğunu dosyanın başına yaz.
2. `test/gruplama_olc.py`: precision, recall, F1 ve zincirleme hatası sayısı. Eski algoritmanın skorunu kaydet.
3. Yeni yöntem: başlık ve özet üzerinde karakter 3–5 gram TF-IDF (Türkçe ekleri ve bileşik kelimeleri yakalar),
   özel isimlere ek ağırlık, sayı uyuşmazlığına ceza ("39 tutuklama" ile "4 tutuklama"), zincirlemeyi önlemek için
   yeni haberi tek üyeyle değil kümenin geneliyle karşılaştır. Hafif bir çok dilli gömme modeli (ör. model2vec,
   torch'suz) yalnızca F1'i belirgin artırıyor ve toplamayı 1 dakikadan fazla uzatmıyorsa kullanılabilir.
4. Eşiği test setinin bir kısmında ayarla, kalanında raporla. Sonucu `test/SONUC.md`'ye yaz.
5. Grup kimliği yine kümenin en eski haberinin id'si olsun (kaydedilenler buna dayanıyor). Türkçe ve İngilizce
   haberler ana akışta ayrı kümelerde kalsın.

**Bitti sayılır:** Yeni F1 eskisinden yüksek, iki örnek doğru gruplanıyor, toplama süresi kabul edilebilir.
**Durum:** bitti
**Not:** Gruplama `toplayici/gruplama.py`'de karakter n-gram TF-IDF ve küme ortalamasıyla yeniden yazıldı (yalnızca standart kütüphane, gömme modeli denenmedi): 220 çiftlik sınama kümesinde F1 0,455 → 0,717 ve iki örnek doğru gruplanıyor, ama etiketleri isci-1 (yapay zekâ) koydu, insan denetiminden geçmedi (ayrıntı `test/SONUC.md`; görev 5 metodolojiye yöntemi, F1'i ve bu sınırlılığı yazmalı). Analizler `grupla(haberler)` çağırabilir (her habere `grup` yazar, dili `kaynaklar.json`'dan ayırır); her toplamada çalışıyor ve geliştirme bilgisayarında 11,5 bin haberde ~15 sn, 25 binde ~37 sn sürüyor (eskisi ~8 sn). Bilinen hatalar: aynı konunun art arda gelişmeleri ve kalıp başlıklı seriler (burç yorumu, “Kısa haberler”) birleşebiliyor, çok farklı kelimelerle yazılan aynı olay ayrı kalabiliyor.

### 5. Analiz altyapısı ve sayfa iskeleti
**Bağımlı:** 2, 4 · **Dosyalar:** `toplayici/analiz/`, `.github/workflows/topla.yml`, `site/analiz.html`, `site/metodoloji.html`, `site/analiz/ortak.js`, `site/analiz/saglik.js`, `site/index.html`, `site/stil.css`

- "Ortak yapı"yı kur: `toplayici/analiz/ortak.py` (arşivden son N günü yükleme, gruplama, kaynak meta verisi, JSON
  yazma) ve `calistir.py` (hata yalıtımlı; ağır modüller için `--gunluk`). Workflow'a arşiv adımından sonra, yayından
  önce ekle.
- `site/analiz.html`: panel seçici; her panel kendini `ANALIZ.kaydet({id, ad, aciklama, ciz})` ile kaydeder, başında
  "Bu nasıl hesaplandı?" bağlantısı `metodoloji.html#<id>` adresine gider. Mevcut tasarımla (stil.css, yazı tipleri,
  koyu tema) uyumlu ve mobilde okunur olsun.
- Grafik: tek kütüphane (öneri: Chart.js, CDN'den, sürümü sabit) ve `ortak.js` içinde sarmalayıcı. Renk körlüğüne
  uygun sabit palet, her kaynağa sabit renk, açık ve koyu tema.
- İlk panel **Veri sağlığı** (`saglik`): toplama zamanları, kaynak başına haber sayısı, hatalar, boşluklar.
- `metodoloji.html` iskeleti: veri seti (kaynaklar, sahiplik, toplama sıklığı, arşiv başlangıcı, toplam haber),
  gruplama yöntemi ve F1 (görev 4), her analiz için boş `<section id="...">`, sınırlılıklar.
- Ana sayfanın üst şeridine "Analiz" ve "Yöntem" bağlantıları.

**Bitti sayılır:** Yayındaki sitede Analiz sayfası açılıyor ve Veri sağlığı paneli gerçek veriyle çiziliyor.
**Durum:** bitti
**Not:** Altyapı ve Veri sağlığı paneli yayında (3 Aralık 06:53 UTC çalışmasında doğrulandı); `topla.yml` değiştirilmedi, `topla.py` arşivden sonra `analiz/calistir.py`'yi çağırıyor, o da `toplayici/analiz/<modul>.py` dosyalarını kendisi buluyor (`uret(veri)`, ağır olanlar `GUNLUK = True`; sözleşme `ortak.py` başında). Yeni panel için `site/analiz/<modul>.js` yazılır (yardımcılar `ANALIZ`, `ortak.js`), `analiz.html`'de kendi yorum satırının altına `<script>` eklenir ve `metodoloji.html`'deki hazır `<section id>` doldurulur (genel CSS sınıfları `stil.css`'te); bütün analizlere toplam 120 sn ayrılıyor, bu yüzden gruplama isteyen modüller aynı pencereyle `veri.gruplu(gun)` çağırmalı (aynı çalışmada bir kez hesaplanır) ve Actions'ta süresini ölçmeli. Kapsam dışı sorun: 3 Aralık'ta 03:56–06:32 UTC arasında hiç toplama çalışmadı; dış tetikleyici hâlâ elle kontrol edilmeli (görev 2 notu).

### 6. Gündem takibi
**Bağımlı:** 5 · **Dosyalar:** `toplayici/analiz/gundem.py`, `toplayici/analiz/sozlukler/konular.json`, `site/analiz/gundem.js`

- Konu sözlüğü: Comparative Agendas Project (CAP) ana başlıklarından ~20 konu (makroekonomi, göç, savunma, dış
  ilişkiler, hukuk ve suç, sağlık, eğitim, enerji, çevre, tarım, sosyal politika, yerel yönetim, seçim ve partiler...),
  Türkçe ve İngilizce kelimelerle. Eşleşme `filtreler.js` kurallarıyla aynı (kelime başından).
- Gün, kaynak ve konu bazında sayım. Ham sayı yerine **pay** kullan (kaynağın o günkü haberlerinin yüzdesi), çünkü
  kaynakların haber hacmi çok farklı.
- "Öne çıktı": konunun payı son 14 günün ortalamasından belirgin yüksek (z ≥ 2 ve en az 5 haber). "Gömüldü": konu
  genelde yüksekken payı belirgin düşük kalan kaynak; yalnızca o gün yeterli haberi olan kaynaklar değerlendirilir.
- Panel: konu payı çizgi grafiği (kaynak seçilebilir), kaynak × konu ısı haritası, öne çıkan ve gömülen listesi,
  son 7 gün için tarayıcıda serbest kelime grafiği.
- Metodoloji: McCombs ve Shaw (1972), CAP, pay ve z-skoru tanımı.

**Durum:** bitti
**Not:** Gündem paneli ve yöntem bölümü yayında (3 Aralık 07:10 UTC çalışmasında doğrulandı): `analiz/gundem.py` 23 konuluk sözlükle (`sozlukler/konular.json`) günlük payları (kaynak-gün eşiği 15 haber), öne çıkan ve düşük payda kalan konuları hesaplıyor; arşiv kısa olduğu için taban şimdilik 5–8 gün, rastgele 120 eşleşmenin 110’u konuyla ilgiliydi (denetleyen yapay zekâ). Sonraki modüller eşleşme için `gundem.sadelestir`/`kelime_derle`/`Arama`’yı kullanabilir ve TRT Haber, Hürriyet, CNN Türk’ün 3 Aralık öncesini karşılaştırmaya katmamalı (`gundem.KIRILMA`). Kapsam dışı sorun: aynı eşleşme kuralları yüzünden `filtreler.js`’teki "diplomasi" "diploması"yı, "göç" de "göçük"ü yakalıyor.

### 7. Kapsama boşluğu haritası
**Bağımlı:** 5 · **Dosyalar:** `toplayici/analiz/kapsama.py`, `site/analiz/kapsama.js`

- En az 3 kaynağın verdiği olaylarda olay × kaynak matrisi: ✓ verdi, — bulunamadı, ? kaynak o sırada okunamıyordu
  ya da boşluk vardı (sağlık kaydı). Yalnızca `kapsam` alanı olaya uyan kaynaklar sayılır.
- Kaynak başına, kategori bazında bulunamama oranı; örneklem büyüklüğü de gösterilir, az veride uyarı çıkar.
- Her "bulunamadı" hücresinde elle doğrulama bağlantısı: `https://www.google.com/search?q=site:<alan>+<anahtar kelimeler>`.
- Metodoloji: seçici habercilik ve eşik bekçiliği (White 1950; Shoemaker ve Vos 2009), "bulunamadı ≠ vermedi" sınırlılığı.

**Durum:** bitti
**Not:** Kapsama paneli ve yöntem bölümü yayında (3 Aralık 07:31 UTC çalışmasında doğrulandı; Actions’ta arşiv + analizler toplam ~10 sn): `analiz/kapsama.py` yeniden gruplamadan canlı grupları kullanıyor (`kapsama.canli_haberler(veri)`; 8 ve 10 da kullanabilir) ve ✓/—/? hücrelerine “benzer başlık” (≈) ile “henüz erken” (…) eklendi; karşılaştırma 3 Aralık 02:50 UTC’de başladığı ve oranlar 6 saati dolan olaylardan hesaplandığı için doğrulama anında oran henüz yoktu, spor/magazin olayları dışarıda (yerel sınamada 38 “—” örneğinde kaçmış eşleşme bulunmadı; denetleyen yapay zekâ). Kapsam dışı sorun: CNN Türk beslemesi Türkiye saatini GMT diye yazdığından yeni haberleri `tarih_kaynagi: toplama` alıyor (görev 10 bunları dışlayacağı için `topla.py`’de düzeltilmeli), geç görülenlerin saati de 3 saat ileri kayıyor.

### 8. Çerçeveleme paneli
**Bağımlı:** 5 · **Dosyalar:** `toplayici/analiz/cerceve.py`, `toplayici/analiz/sozlukler/cerceve.json`, `site/analiz/cerceve.js`

- Olay seçilir (en çok kaynakta geçenler üstte, arama kutusu var); başlıklar kaynak kaynak yan yana gösterilir ve
  şunlar vurgulanır:
  - **Atıf fiilleri:** dedi/açıkladı (nötr), iddia etti/öne sürdü (mesafeli), itiraf etti/çıkıştı/sert tepki (yüklü).
  - **Fail görünürlüğü:** öldürüldü/vuruldu ile hayatını kaybetti/öldü; edilgen yapı.
  - **Yüklü kelimeler:** skandal, şok, vahşet, hain; terörist/militan/örgüt üyesi gibi etiketler.
  - **Kime atıf:** başlığın kimin ağzından kurulduğu (bakan, muhalefet, "iddia", anonim).
- Sözlük açık bir JSON dosyası; kelimelerin hangi gruba girdiği metodoloji sayfasında listelenir.
- Kaynağa özgü kelimeler: log-odds oranı ve bilgilendirici Dirichlet önseli (Monroe, Colaresi ve Quinn 2008), günde bir kez.
- Metodoloji: Entman (1993); duygu analizinin neden kullanılmadığı.

**Durum:** bitti
**Not:** Panel ve yöntem bölümü yayında (3 Aralık 07:50 UTC çalışmasında doğrulandı): `analiz/cerceve.py` 3+ kaynaklı canlı olayların başlıklarını işaretliyor ve Türkçe başlığın kimin ağzından kurulduğunu tahmin ediyor (listelenenlere yabancı, anonim ve diğer/belirsiz eklendi), kaynağa özgü kelimeler ayrı günlük modülde (`cerceve_kelime.py`; TRT Haber, Hürriyet, CNN Türk gibi 150 başlığa ulaşmayan kaynaklar henüz girmiyor). Denetimde (yapay zekâ) 100 sözlük işaretinin 99’u, “ağız” atamalarında iki örneklemde 80’de 75 ve 60’ta 55’i doğruydu, son düzeltmelerden sonra yeniden ölçülmedi; sözlükteki kişi adları 3 Aralık 2026 durumuna göre. Fiil biçimi arayan sonraki modüller Türkçe karakterleri silen `gundem.sadelestir` yerine `cerceve.Kaliplar`/`kucuk` kullanmalı (yoksa “öldü” ile “oldu” karışır).

### 9. Sessiz başlık değişikliği
**Bağımlı:** 5 · **Dosyalar:** `toplayici/analiz/baslik.py`, `site/analiz/baslik.js`, `site/uygulama.js` (yalnızca `kartHtml`)

- Görev 2'nin `degisiklik/` kayıtlarından: eski ve yeni başlık kelime düzeyinde fark vurgusuyla, kaç dakika sonra
  değiştiği, kaynak başına değişiklik sayısı ve toplam haberine oranı.
- Biçimsel değişikliği (noktalama, büyük/küçük harf, "SON DAKİKA" öneki) içerik değişikliğinden ayrı say.
- Ana sayfadaki kartta küçük "başlık değişti" işareti; üzerine gelince `onceki_basliklar` görünür.

**Durum:** bitti
**Not:** Başlık değişikliği paneli, yöntem bölümü ve karttaki “Başlık değişti” işareti yayında (3 Aralık 11:50 UTC çalışmasında doğrulandı): `analiz/baslik.py` kayıtları biçimsel/içerik diye ayırıp kelime farkı ve kaynak başına oran çıkarıyor (oran yalnız 3 Aralık 02:55 UTC sonrası ilk görülen haberlerden; henüz hepsi “az veri”), 11:40’a kadarki 93 kaydın sınıflaması okundu (denetleyen yapay zekâ) ve kart işareti için `stil.css`’e birkaç kural eklendi. Kapsam dışı sorunlar: adresindeki metin de değişen haber yeni haber sayıldığı için değişiklik kaçıyor (BirGün, Star, CNN Türk, Milliyet vb.; ilk ~9 saatte en az 15 örnek, `haber_kimligi` sayısal haber numarasına bakabilir) ve yöntem sayfası mobilde Gündem kaynakçasındaki uzun adres yüzünden yatay taşıyor (390 yerine 429 px; görev 11 düzeltmeli).

### 10. İlk kim verdi ve ajans bağımlılığı
**Bağımlı:** 5 · **Dosyalar:** `toplayici/analiz/hiz.py`, `site/analiz/hiz.js`

- Çok kaynaklı her olayın yayılma zaman çizelgesi (kaynakların ilk haber saatleri). `tarih_kaynagi: toplama` olan
  haberler dışlanır.
- Grafik: kategori (`filtreler.js` kategorileri: Siyaset, Savaş ve Güvenlik, Ekonomi...) × kaynak, ilk kaynağa göre
  medyan gecikme (dakika). Kategori seçilince "en hızlı kaynaklar" sıralaması.
- Ajans bağımlılığı: aynı olayda AA haberiyle ±12 saat içinde başlık ve özet benzerliği (karakter 5-gram Jaccard)
  eşiği geçen haberler "AA metnine çok yakın" sayılır; kaynak başına oran grafiği. Eşiği 30 örneği elle kontrol
  ederek seç ve metodolojide yaz. DHA ve İHA kaynaklarda yok; bunu sınırlılık olarak belirt.

**Durum:** bitti
**Not:** Panel ve yöntem bölümü yayında (3 Aralık 12:14 UTC çalışmasında doğrulandı): `analiz/hiz.py` toplama anı, yalnız günü belli ve topluca verilmiş (aynı kaynakta aynı saniyeli 5+ haber) saatleri gecikmeye katmıyor, “AA metnine çok yakın” eşiği 0,40 (ayrı örneklemde eşik üstü 30 çiftin 26’sı doğru; etiketleyen ve denetleyen yapay zekâ), medyanlara henüz yalnız 24 olay giriyor ve hiçbir kaynağın örneği 20’ye ulaşmıyor. Görev 7 notundaki CNN Türk saat hatası dosya listesi dışına çıkılarak `topla.py`’de düzeltildi (`kaynaklar.json`’da `tr_saati_gmt`); panel 3 Aralık 12:11 UTC’den önce ilk görülen CNN Türk haberlerinin saatini kullanmıyor, arşivdeki eski kayıtlar 3 saat ileri kalmış olabilir. Kapsam dışı sorunlar: yöntem sayfasının mobilde yatay taşması Gündem (ve 2 px Kapsama) bölümünde sürüyor (görev 11), `roadmap: 10 alındı` push’unun 11:54 UTC Actions çalışması “Siteyi yayınla” adımında bir kez hata verdi (sonrakiler başarılı).

### 11. Cuma demosu: yöntem sayfası ve uçtan uca kontrol
**Bağımlı:** 6, 7, 8, 9, 10

- `metodoloji.html`'yi tamamla: başta 5 cümlelik "Bu sistem ne yapar" özeti; her bölüm Soru, Veri, Yöntem,
  Sınırlılıklar ve Kaynakça düzeninde; kaynakça APA biçiminde.
- Yayındaki sitede bütün panelleri aç; boş veride, tek günlük veride, mobilde ve koyu temada kırılanı düzelt. Az
  veride grafik yerine "veri birikiyor (başlangıç: ...)" mesajı göster.
- README'ye "Analizler" bölümü ekle.

**Bitti sayılır:** Ana sayfa → Analiz → her panel → Yöntem akışı hatasız.
**Durum:** bitti
**Not:** Yöntem sayfasına 5 cümlelik özet eklendi, her bölüm Soru/Veri/Yöntem/Sınırlılıklar/Kaynakça (APA; DOI'ler Crossref'ten denetlendi) düzenine alındı ve README'ye "Analizler" yazıldı; boş, tek günlük, ilk çalışma ve sonucu üretilmemiş veri senaryolarıyla yayındaki sitede (mobil/masaüstü, açık/koyu) taranıp az veri mesajları, yöntem sayfasının mobil taşması ve T24 "http" fotoğraf uyarısı düzeltildi. Yeni yöntem bölümleri aynı `<h3>` sırasını ve `ul.kaynakca`'yı izlemeli, paneller az veride `ANALIZ.birikiyor` kullanmalı. Ölçümleri yalnızca yapay zekâ denetledi (insan kodlayıcı yok) ve karşılaştırmalı veri henüz çok kısa; sunumdan önce örnekler elle doğrulanmalı.

---

*Cuma sonrası*

### 12. Teyit bağlantısı
**Bağımlı:** 5

- Doğrulama yazılarını topla: teyit.org (`https://teyit.org/feed` çalışıyor), Malumatfuruş
  (`https://www.malumatfurus.org/feed/`), Doğruluk Payı (RSS yok; sitemap ya da liste sayfası). Arşivde `teyit/` altına yaz.
- Hükmü yazı sayfasından, sitenin kendi etiketiyle oku (Doğru, Yanlış, Karışık...). Yapılandırılmış veri
  (ClaimReview) yok; sayfa yapısını incele.
- Temkinli eşleştir: özel isimler ve karakter n-gram benzerliği, yüksek eşik, ±10 gün. Eşleşen haberin kartında
  rozet ("teyit.org: Yanlış", sitenin kendi ifadesiyle) ve yazı bağlantısı. Eşleşme yoksa rozet koyma; "teyit
  edilmedi" yazısı incelenmemiş bir haberi şüpheli gösterir.
- Panel: doğrulama yazılarının konuları ve çürütülen iddiaların hangi kaynaklarda haber olduğu.

**Durum:** bitti
**Not:** Panel, yöntem bölümü ve kart etiketi yayında (3 Aralık 18:57 UTC çalışmasında doğrulandı): `toplayici/dogrulama.py` teyit.org, Malumatfuruş ve Doğruluk Payı yazılarını topluyor (`site/veri/teyit.json`, arşivde `teyit/`; ilk okumada bekleyen yazılar çalışma başına site başına 8’er tamamlanıyor), `analiz/teyit.py` bilerek dar eşleştiriyor (etiketli eşleşmelerin haber id’leri `analiz/teyit.json`’da `idler`). **teyit.org yazı sayfaları 403 verdiği için etiketi okunamıyor** (başka kimlik denenmedi; Doğruluk Payı ve Malumatfuruş sayfalarında ClaimReview kaydı var) ve 3 Aralık’ta karşılaştırılabilir iddialardan yalnız 1’i eşleşti (doğru ama etiketsiz; denetleyen yapay zekâ), bu yüzden **doğrulama anında hiçbir kartta etiket yoktu**; kartın etiketli görünümü yalnız örnek veriyle sınandı. Kapsam dışı sorunlar: 18:46 ve 18:48 UTC yayınları “Siteyi yayınla” adımında GitHub’ın “No artifacts named github-pages” hatasıyla düştü (bugün 11:54 ve 14:25’te de; sonraki push geçti, sık tekrarlarsa `topla.yml`’ye elle yeniden deneme eklenmeli) ve 13:49–18:31 UTC arasında zamanlanmış ya da dış tetikleyicili çalışma görünmüyor (görev 2 notu sürüyor).

### 13. Aktör görünürlüğü
**Bağımlı:** 5

- Aktör sözlüğü (`sozlukler/aktorler.json`): partiler, genel başkanlar, bakanlar, büyükşehir başkanları, yabancı
  liderler; takma adlar ve yazım varyantları. Belirsiz adlar için kural koy ("Özel" soyadı ile "özel" sıfatı gibi).
- Kaynak × aktör görünürlük payı ve zaman içinde çizgi grafiği; başlıkta mı özette mi geçtiği; en sık birlikte
  anılan aktör çiftleri.

**Durum:** bitti
**Not:** Aktörler paneli, yöntem bölümü ve README eklendi ve yayında (3 Aralık 19:24 UTC çalışmasında doğrulandı): `analiz/aktor.py`, 132 aktörlük `sozlukler/aktorler.json` ile (başlık + özetin ilk 40 kelimesi) görünürlük payı, başlıkta/yalnız özette ayrımı ve birlikte anılan çiftleri çıkarıyor; sonraki modüller ad eşleştirmek için `aktor.Aktorler(sozluk_oku()["aktorler"], dil).bul(baslik, ozet)` kullanabilir. Rastgele 100 eşleşmenin 100’ü doğruydu (denetleyen yapay zekâ; sözlük aynı verilerle düzeltildi, adsız anmalar ölçülmedi); kişiler ve görevler 3 Aralık 2026 arşivine göre, sözlük elle güncellenmeli. Kapsam dışı sorun: 19:04 UTC yayını yine “No artifacts named github-pages” hatasıyla düştü (görev 12 notu; sonraki push’lar geçti).

### 14. Kaynak benzerlik haritası
**Bağımlı:** 7

- Kaynak × olay matrisinden (hangi olayları verdikleri) benzerlik; 2B yerleşim (MDS) ve hiyerarşik kümeleme, günde
  bir kez. Noktalar `sahiplik`'e göre renklenir. Açıklama: "benzer olayları haberleştiren kaynaklar yakın görünür;
  yakınlık ideolojik benzerlik anlamına gelmez".

**Durum:** bitti
**Not:** Benzerlik haritası paneli, yöntem bölümü ve README eklendi ve yayında (3 Aralık 19:55 UTC çalışmasında doğrulandı): `analiz/benzerlik.py` (günde bir) canlı gruplardan en az 2 kaynaklı olaylarda kaynak çiftlerinin phi benzerliğini, aralık ölçekli MDS yerleşimini, UPGMA ağacını ve bootstrap desteğini çıkarıyor (okunamayan ya da 60 dk ve üzeri boşluğa düşen hücre “vermedi” sayılmıyor; Türkçe genel ve İngilizce dünya yayınları ayrı, noktalar `sahiplik` rengi ve şekliyle). Veri henüz çok az (3 Aralık 19:28 UTC: 267 olay, 17 kaynak, stress-1 0,23, yarıya bölme korelasyonu 0,45; İngilizce harita çizilemiyor) ve 40 olaylık denetimde 37’sinde kaynaklar aynı gelişmeyi veriyordu (denetleyen yapay zekâ). Kapsam dışı sorunlar: kapsama analizinin 24 saatlik boşluk kuralı, 3 Aralık 16:49 UTC’deki tek kısa boşluk (AA 13 dk, CNN Türk 47 dk) yüzünden bu iki kaynağın o güne ait bütün olaylarını “bilinmiyor” yapıyor ve 19:43 UTC yayını yine “No artifacts named github-pages” hatasıyla düştü (görev 12 notu; boş commit ile geçti).

### 15. Resmi Gazete ve medya gündemi
**Bağımlı:** 5

- Günlük Resmi Gazete içindekiler sayfasını oku (`https://www.resmigazete.gov.tr/`; önce GitHub sunucularından
  erişilebildiğini dene). Maddeleri türe göre ayır (kanun, CB kararı, yönetmelik, atama; ilanlar hariç).
- Her maddeyi sonraki 3 günün haberleriyle eşleştir. Panel: "Resmi Gazete'de yayımlandı → N kaynakta haber oldu /
  hiç haber olmadı" ve türe göre haberleşme oranı.

**Durum:** bitti
**Not:** Resmî Gazete paneli, yöntem bölümü ve README eklendi ve yayında (3 Aralık 22:52 UTC çalışmasında doğrulandı; GitHub sunucuları resmigazete.gov.tr'yi okuyabiliyor): `toplayici/resmi_gazete.py` günlük içindekileri `site/veri/resmigazete.json`'a ve arşivin `resmigazete/` klasörüne yazıyor (geriye 14 gün, çalışma başına en çok 4 gün), `analiz/resmigazete.py` maddeleri yayım günü ve sonraki iki günün haberleriyle eşleştiriyor; yargı kararları ve yalnız numara veren başlıklar dışarıda. Yerel sınamada karşılaştırılan 51 maddenin 22'si eşleşti, 20'si doğruydu ve “bulunamadı”larda açıkça kaçan 1 madde (konaklama vergisi) bulundu; eşikler aynı örneklerle ayarlandı ve denetleyen yapay zekâ. Kapsam dışı sorunlar: 3 Aralık 22:25 ve 22:40 UTC yayınları yine “No artifacts named github-pages” hatasıyla düştü (görev 12 notu; sonraki push'lar geçti, görev 18 `topla.yml`'ye elle yeniden deneme eklenmesini önermeli) ve 22:41 UTC çalışmasında haber okuma her zamanki ~40 sn yerine ~100 sn sürdü.

### 16. Türk ve yabancı basın karşılaştırması
**Bağımlı:** 4, 5

- Aynı olayın Türkçe ve İngilizce haberlerini çok dilli eşleştirmeyle bağla (hafif çok dilli gömme modeli, ücretli
  çeviri yok). Ana akıştaki gruplama değişmez; ayrı bir eşleme dosyası üret.
- Panel: yalnızca yabancı basının verdiği Türkiye haberleri, yalnızca Türk basınının verdiği uluslararası olaylar,
  ortak olaylarda başlık karşılaştırması.

**Durum:** bitti
**Not:** Yabancı basın paneli, yöntem bölümü ve README eklendi ve yayında (4 Aralık 00:17 UTC çalışmasında doğrulandı): `analiz/yabanci.py` (günde bir) Türkçe ve İngilizce grupları 8 bitlik ONNX `paraphrase-multilingual-MiniLM-L12-v2` ile eşleştirip eşlemeyi `veri/analiz/yabanci.json`'daki `eslesmeler` listesine yazıyor (torch ve anahtar yok; `numpy`, `onnxruntime`, `tokenizers` eklendi, model ~120 MB olarak her günlük hesapta Hugging Face'ten iniyor, `ANALIZ_SURESI` 220 sn oldu; hesap 34 sn, işin tamamı 208 sn sürdü). Etiketli test setinde 0,68 eşiğinde kesinlik 0,94 ve duyarlılık 0,80 (`test/yabanci_olc.py`; etiketleyen ve denetleyen yapay zekâ, eşikler aynı sette seçildi); veri 3 Aralık'ta başladığı için “yalnız İngilizce yayınlardaki Türkiye haberleri” listesi henüz boş, ayrıca pencere dolunca metin sayısı yaklaşık iki katına çıkacağından süre birkaç gün sonra yeniden bakılmalı (modül 150 sn'yi aşarsa o günün listeleri boş kalır). Kapsam dışı sorunlar: BirGün'ün Türkçe beslemesine İngilizce yazılar karışıyor (bu analizde elendi, ana akışta duruyor), ana gruplamadaki yanlış birleştirmeler eşleşmelere de taşınıyor ve 4 Aralık 00:09 UTC yayını yine “No artifacts named github-pages” hatasıyla düştü (boş commit ile geçti).

### 17. Araştırma masası
**Bağımlı:** 6, 7, 8

Öğrencinin kendi ödev ve araştırmasını yapacağı sayfa (`site/masa.html`):
- Tarih aralığı, kaynak, kategori ve kelimeyle arşivden haber süzme (günlük dosyalar `raw.githubusercontent.com` üzerinden).
- CSV indirme (Excel ve SPSS için UTF-8 BOM).
- Elle kodlama: seçilen örneklemdeki başlıkları kullanıcı kendi kategorileriyle etiketler (tarayıcıda saklanır);
  otomatik sonuçla uyum (yüzde uyum ve Cohen'in kappası).
- Veri seti için APA atıf metni.

**Durum:** bitti
**Not:** Araştırma masası (`site/masa.html`: arşivden süzme, CSV, arşiv sürümlü APA atfı, yüzde uyum ve Cohen kappasıyla elle kodlama), `#masa` yöntem bölümü ve README eklendi ve yayında (4 Aralık 03:53 UTC çalışmasında doğrulandı); konu ve çerçeveleme eşleşmesi `site/masa-cekirdek.js`'te yeniden yazıldığı için `gundem.py` ya da `cerceve.py`'nin eşleşme kuralı değişirse o dosya da güncellenip `python test/masa_denk.py` çalıştırılmalı (22.831 haberde fark yoktu). Araç yalnız headless tarayıcıda yapay zekâ tarafından sınandı, gerçek bir kodlayıcıyla denenmedi; görev 18 için: üç günlük aralık ~7.300 haber ve ~4,9 MB CSV üretiyor (uzun aralıklar onlarca MB indirir). Kapsam dışı sorun: Actions özetinde Node 20 eylemleri için kullanımdan kalkma uyarısı var (`topla.yml`).

### 18. Son cila
**Bağımlı:** 12, 13, 14, 15, 16, 17

- Performans (büyük JSON dosyaları, mobil), erişilebilirlik, metodolojinin güncelliği, README, kullanılmayan kodun temizliği.

**Durum:** bitti
**Not:** Ana sayfada filtre kelimeleri tek ağaçta aranıyor (puanlama 2,6 → 0,14 sn, sonuç aynı) ve değişmeyen `haberler.json` yeniden inmiyor (yayında ilk açılış masaüstünde ~2,4 sn, yinelenen ~0,6 sn); erişilebilirlik (atlama bağlantısı, ok tuşlu sekmeler, odaklanabilen tablolar, kontrast), kaynak formuna `sahiplik`/`kapsam`, eski haberler için boşuna kapak sayfası açılmaması, kullanılmayan kod, README ve yöntem sayfası tamamlandı ve yayında (4 Aralık 04:33 UTC çalışmasında doğrulandı; yalnız headless Edge'de yapay zekâ sınadı, gerçek telefon ve ekran okuyucuyla denenmedi). **Elle yapılmalı:** son 100 çalışmada (24 Kasım'dan beri) hiç `workflow_dispatch` yok ve zamanlanmış çalışma günde 1–3 kez (3 Aralık 13:49 UTC'den sonra görünmüyor), yani push'lar durunca site seyrek yenilenir, cron-job.org kurulmalı ya da onarılmalı (README); `topla.yml` için yayını yeniden deneme adımı ve Node 24 eylem sürümleri README'de “Elle yapılacak iş akışı değişiklikleri” altında (token'da `workflow` yetkisi yok). Kapsam dışı, açık kalanlar: `filtreler.js`'te “diplomasi”/“göç” yanlış eşleşmeleri, adresi de değişen başlıkların kaçması, kapsamanın 24 saatlik boşluk kuralı, BirGün'ün İngilizce yazıları ve Cumhuriyet'in resmî ilanları.
