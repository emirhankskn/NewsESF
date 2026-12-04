# NewsESF

Siyaset Bilimi ve Kamu Yönetimi öğrencileri için **filtrelenmiş haber takibi**. NewsESF haber yayınlamaz:
Türk ve uluslararası haber sitelerinden güncel haberleri toplar, aynı olayı anlatan haberleri tek kartta
birleştirir, sizin belirlediğiniz filtrelere göre puanlar ve önemli olanları öne çıkarır.

- Sunucu ve veritabanı yok, ücret yok: tamamen **GitHub Pages + GitHub Actions** üzerinde çalışır.
- Haberler **her 30 dakikada** bir otomatik güncellenir.
- Filtreler, okunanlar ve kaydedilenler **sizin tarayıcınızda** saklanır; siteyi kullanan herkesin ayarı kendinedir.
- Toplanan veriden gündem, kapsama, çerçeveleme gibi [analiz panelleri](#analizler) üretilir.
- [Araştırma masasında](#araştırma-masası) arşiv süzülüp CSV olarak indirilir ve başlıklar elle kodlanır.

## Nasıl çalışır?

```
GitHub Actions (her 30 dk)
  └─ toplayici/topla.py
       1. kaynaklar.json'daki RSS beslemelerini, news sitemap'lerini ve sayfaları okur
       2. Yeni haberleri önceki haberlerle birleştirir (aynı link iki kez girmez), başlığı değişenleri kaydeder
       3. Haber fotoğraflarını bulur (RSS'ten ya da, saklama süresindeki haberler için, haber sayfasının kapak görselinden)
       4. Aynı olayı anlatan haberleri gruplar ("5 kaynakta"; bkz. Olay gruplama)
       5. site/veri/ altına haberler.json, saglik.json ve degisiklik.json dosyalarını yazar
       6. Doğrulama sitelerinin yeni yazılarını toplar (toplayici/dogrulama.py, site/veri/teyit.json)
       7. Resmî Gazete'nin yeni sayılarını toplar (toplayici/resmi_gazete.py, site/veri/resmigazete.json)
       8. Yeni kayıtları kalıcı arşive ("arsiv" dalı) ekler
       9. Analizleri (toplayici/analiz/) site/veri/analiz/ altına yazar; ardından site yayınlanır

GitHub Pages (site/ klasörü)
  └─ Tarayıcı haberler.json'u indirir (değişmediyse yeniden indirmez), filtreleri uygular, puanlar ve listeler
```

Site hızlı açılsın diye yalnızca son 7 günü gösterir: her çalışmada yayındaki sitenin kendi `haberler.json`
dosyası okunur, yeni haberler eklenir. Hiçbir veri silinmez; her haber siteye yayınlanmayan `arsiv` dalındaki
[kalıcı arşive](#kalıcı-arşiv) de yazılır. `main` dalı büyümez.

## Kaynaklar

| Kaynak | `sahiplik` | `kapsam` | Okunan |
|---|---|---|---|
| Anadolu Ajansı | `kamu` | `genel` | RSS: güncel, politika, ekonomi, dünya, analiz |
| TRT Haber | `kamu` | `genel` | RSS: gündem, son dakika, dünya + news sitemap |
| NTV | `ozel` | `genel` | RSS: Türkiye, ekonomi, dünya |
| Cumhuriyet | `ozel` | `genel` | RSS: son dakika |
| Hürriyet | `ozel` | `genel` | RSS: gündem, dünya |
| CNN Türk | `ozel` | `genel` | RSS: Türkiye, tüm haberler, dünya |
| BirGün | `ozel` | `genel` | RSS + news sitemap (haber, makale) |
| Evrensel | `ozel` | `genel` | RSS + news sitemap |
| Sabah | `ozel` | `genel` | RSS: gündem + news sitemap |
| Yeni Şafak | `ozel` | `genel` | RSS: gündem + news sitemap |
| Star | `ozel` | `genel` | RSS: güncel, politika, ekonomi, dünya + news sitemap |
| Milliyet | `ozel` | `genel` | RSS: son haberler, gündem, dünya, ekonomi |
| Karar | `ozel` | `genel` | RSS |
| Ekonomim | `ozel` | `ekonomi` | RSS + news sitemap (köşe yazıları dahil) |
| T24 | `bagimsiz-dijital` | `genel` | RSS'i olmadığı için Politika, Gündem, ana sayfa ve Son Yazılar sayfalarının kazınması |
| Bianet | `bagimsiz-dijital` | `genel` | RSS |
| Medyascope | `bagimsiz-dijital` | `genel` | RSS'in ilk üç sayfası |
| Diken | `bagimsiz-dijital` | `genel` | RSS + news sitemap |
| Habertürk | `belirsiz` | `genel` | RSS |
| Sözcü | `belirsiz` | `genel` | RSS: gündem, son dakika + news sitemap |
| BBC Türkçe | `yabanci-kamu` | `genel` | RSS |
| DW Türkçe | `yabanci-kamu` | `genel` | RSS |
| Euronews Türkçe | `yabanci-ozel` | `genel` | RSS |
| Independent Türkçe | `yabanci-ozel` | `genel` | RSS |
| DefenceTurk, SavunmaSanayiST | `belirsiz` | `savunma` | RSS |
| Harici (kapalı) | `belirsiz` | `analiz` | — |
| BBC World *(İngilizce)* | `yabanci-kamu` | `dunya` | RSS |
| Al Jazeera *(İng.)* | `yabanci-kamu` | `dunya` | RSS |
| The New York Times, The Guardian, Al-Monitor, Kyiv Independent *(İng.)* | `yabanci-ozel` | `dunya` | RSS |
| Politico Europe (Savunma), Defense News, Breaking Defense *(İng.)* | `yabanci-ozel` | `savunma` | RSS |
| Foreign Policy, War on the Rocks *(İng.)* | `yabanci-ozel` | `analiz` | RSS |

**`sahiplik`** yayıncının sahiplik türüdür; yayın çizgisi hakkında bir değerlendirme değildir: `kamu` (devlete ait
yayıncı), `ozel` (özel şirket ya da vakıf), `bagimsiz-dijital` (büyük bir medya grubuna bağlı olmayan internet yayını),
`yabanci-kamu` (başka bir devletin kamu kaynağıyla yürüyen yayıncı), `yabanci-ozel`, `belirsiz` (doğrulanamayan ya da
bu sınıflara uymayan). Değerler 3 Aralık 2026 durumuna göre elle yazılmıştır; atıf vermeden önce doğrulayın.
Habertürk (Eylül 2025'ten beri) ve Sözcü'nün internet sitesi (17 Kasım 2026'dan beri)
[TMSF yönetiminde](https://www.cumhuriyet.com.tr/siyaset/son-iki-yilda-kac-medya-kurulusuna-kayyim-atandi-iste-tmsf-yonetimine-gecen-kanallarin-tam-listesi-2556807)
olduğu için `belirsiz` yazılmıştır; bu kaynakların verisi karşılaştırılırken yönetim değişikliği tarihi dikkate alınmalıdır.

**`kapsam`** kaynağın hangi haberleri vermesinin beklendiğini söyler: `genel`, `dunya`, `ekonomi`, `savunma`, `analiz`.
Kapsama karşılaştırmaları bir olayda yalnızca kapsamı uyan kaynakları saymalıdır.

**Taranmayanlar ve eşitsizlikler:**

- Adresinden ayırt edilebildiği yerde spor, magazin, galeri ve resmî ilan sayfaları ile gazete sitelerinin video
  sayfaları yeni eklenen ya da genişletilen kaynaklarda alınmaz (`haric_deseni`; CNN Türk'ün video haberleri alınır,
  TRT Haber'de yalnızca spor dışarıdadır). Sözcü, BirGün, Evrensel, Diken ve Medyascope adreslerinden bu ayrım
  yapılamaz. Yalnızca dışarıda bırakılan biçimde verilen bir haber o kaynakta “bulunamadı” görünür.
- News sitemap'i olmayan ya da okunamayan kaynaklarda (Milliyet, Karar, Medyascope, Habertürk, Cumhuriyet vb.) liste
  kısadır; toplayıcı seyrek çalışırsa haber kaçabilir (aşağıda **Boşluk**). Milliyet'in siyaset haberleri yalnızca
  20 haberlik “son haberler” beslemesinden gelir.
- BirGün aynı listelerde İngilizce “BirGün Daily” yazıları da yayınlar; adresinden ayırt edilemediği için alınır.

Ekonomim'in sitemap'i GitHub sunucularından 403 veriyor (3 Aralık 2026): sitemap bilgisayarda çalıştırınca okunuyor,
yayındaki sitede ise Ekonomim haberleri yalnızca RSS'ten geliyor.

Harici geçici olarak kapalıdır (`"aktif": false`): sitenin RSS'i dahil bütün adresleri 403 veriyor.

Her kaynağın son okuma durumu sitede **Ayarlar → Kaynaklar** bölümünde görünür (✓ sorunsuz, ⚠ kısmen, ✗ okunamadı).

İngilizce haberler başlıklarıyla listelenir. Kartın altındaki **EN | TR** düğmesine basınca başlık ve özet Türkçeye
çevrilir, tekrar basınca İngilizce aslına döner. Çeviri Google Çeviri'nin anahtar istemeyen (resmî olmayan) adresiyle
tarayıcıda yapılır, ücret ya da kayıt gerekmez. Google bu adresi bir gün kapatırsa düğme “Çeviri şu an yapılamadı”
der; haberler İngilizce okunmaya devam eder. İngilizce haberler, aynı olayın Türkçe haberleriyle aynı kartta
birleşmez ve manşete çıkmaz.

## Kurulum (bir kerelik, ~5 dakika)

1. GitHub'da yeni bir **public** repo oluşturun, örneğin `NewsESF`. README, .gitignore vb. **eklemeyin**.
2. Bu klasörde terminali açıp kodu gönderin (`KULLANICI` yerine GitHub kullanıcı adınızı yazın):
   ```bash
   git remote add origin https://github.com/KULLANICI/NewsESF.git
   git push -u origin main
   ```
3. Repo'da **Settings → Pages → Build and deployment → Source** alanını **GitHub Actions** yapın.
4. Kalıcı arşiv için boş bir `arsiv` dalı oluşturun (fork'ta bu dal zaten geldiyse atlayın):
   ```bash
   git switch --orphan arsiv
   git commit --allow-empty -m "Arşiv dalı"
   git push -u origin arsiv
   git switch main
   ```
5. **Actions** sekmesine gidin, soldan **Haberleri topla ve yayınla** iş akışını seçip **Run workflow** düğmesine basın.
   (Adım 2'deki push iş akışını zaten başlatmış ve Pages henüz açık olmadığı için hata vermiş olabilir; bu normaldir.)
6. Yaklaşık 1–2 dakika sonra site şu adreste açılır: `https://KULLANICI.github.io/NewsESF/`

Bundan sonra hiçbir şey yapmanıza gerek yok. Haberler her 30 dakikada bir kendiliğinden güncellenir.

> **Not:** GitHub, 60 gün boyunca hiç commit almayan public repolarda zamanlanmış işleri durdurur. İş akışı bunu
> önlemek için gerektiğinde `.github/canli-tut.txt` dosyasına küçük bir commit atar. Yine de iş akışı bir gün
> durursa Actions sekmesinden tekrar etkinleştirmeniz yeterlidir.

## Kullanım

- **Önemli:** puanı önem eşiğini geçen haberler (varsayılan eşik 15).
- **İlgili:** en az bir filtre kategorisiyle eşleşen tüm haberler.
- **Tümü:** hariç tutulanlar dışındaki her şey.
- Liste fotoğraflı en önemli üç haberle (manşet) başlar; masaüstünde sağdaki kenar çubuğundan kategoriye ve kaynağa göre süzebilirsiniz.
- **Kaydedilenler:** yer imi düğmesiyle sakladıklarınız. Haber 7 gün sonra listeden düşse bile burada kalır.

Bir habere tıkladığınızda ya da ✓ düğmesine bastığınızda haber **okundu** sayılır ve (“Okunanları gizle” açıksa)
bir daha karşınıza çıkmaz. Aynı olayı sonradan başka bir site verirse o da gelmez, çünkü olay zaten okunmuştur.
Son ziyaretinizden beri gelen haberlerde **YENİ** etiketi görünür. Sayfa açıkken yeni haberler gelirse üstte
“N yeni haber geldi · Göster” bildirimi çıkar.

Etiketlerin üzerine gelince o haberin hangi kelimelerle eşleştiğini ve kaç puan aldığını görebilirsiniz.
Klavyeyle: sayfadaki ilk **Tab** “İçeriğe geç” bağlantısını gösterir; sekmeler arasında ok tuşlarıyla geçilir.

### Filtreler

Sağ üstteki **Ayarlar** düğmesinden:

- Kategorileri açıp kapatabilir, ağırlıklarını (1–5) değiştirebilir, kelime ekleyip çıkarabilir, yeni kategori ekleyebilirsiniz.
- **Önem eşiğini** ayarlayabilirsiniz. Ekranda o eşikte kaç haberin önemli sayılacağı anında görünür.
- **Hariç tutulan kelimeleri** düzenleyebilirsiniz. Başlığında bunlardan biri geçen haber hiç gösterilmez.
- İstemediğiniz kaynakları kapatabilirsiniz.

**Puanlama:** Başlıkta geçen her kelime 3, özette geçen 1 puan getirir. Bir kategorinin puanı en fazla
6 × ağırlıktır. Haberi birden çok kaynak verdiyse her ek kaynak için +3 (en fazla +9) eklenir.

Varsayılan kategoriler: Siyaset ve Seçimler, Kamu Yönetimi, Anayasa ve Yargı, Yerel Yönetimler, Uluslararası
İlişkiler, **Savaş ve Güvenlik**, Ekonomi Politikası, Toplum ve Sosyal Politika. İngilizce kaynaklar için
kelimelerin İngilizce karşılıkları da listelerde yer alır (ör. `nükleer` ve `nuclear`).

Varsayılan filtreler güncellendiğinde (`site/filtreler.js` içindeki `surum` artırılınca) filtrelerini daha önce
kaydetmiş kullanıcılara yeni kategoriler ve yeni kelimeler siteyi ilk açışlarında otomatik eklenir. Kendi
eşikleri, ağırlıkları ve eklediği kategoriler değişmez. Push aboneliği olan cihazlarda ise yeni kodun
`aboneler.txt`'ye eklenmesi gerekir (bkz. Bildirimler).

**Eşleşme kuralları:**

| Yazım | Anlamı | Örnek |
|---|---|---|
| `seçim` | Kelime başından eşleşir | “seçimde”, “seçimlerin” yakalanır |
| `kanun teklifi` | Kelime öbeği | “kanun teklifini” yakalanır |
| `AB` | Büyük harfli kısa kısaltma, tam eşleşir | “AB'nin” yakalanır, “ABD” yakalanmaz |
| `"Bahçeli"` | Tırnak içi, tam eşleşir | “Bahçeli'nin” yakalanır, “Bahçelievler” yakalanmaz |

Büyük/küçük harf ve Türkçe karakter farkı önemsizdir (`Resmî Gazete` = `resmi gazete`).

### Bildirimler

Üst şeritteki **zil** düğmesinden (ya da **Ayarlar → Bildirimler**) hangi haberler için bildirim almak istediğinizi seçin:

| Seçenek | Bildirim gelir |
|---|---|
| Önemli haberler | Önem eşiğini geçen yeni haberler |
| Seçtiklerim | İşaretlediğiniz kategorilerden ya da kaynaklardan **herhangi birine** uyan (isterseniz önemli olanlar da) |
| Tüm yeni haberler | Hariç tutulanlar dışındaki her yeni haber |

Aynı olay için ikinci bildirim gelmez. Bir seferde 3'ten fazla haber varsa tek bir özet bildirim gelir.

**Site açıkken:** “Bildirimlere izin ver” demeniz yeterli. Sekme arka planda olsa bile yeni haberler için
bildirim çıkar.

**Site kapalıyken (telefon dahil):** Bildirimleri GitHub Actions 30 dakikada bir gönderir. Sunucu filtrelerinizi
bilmediği için her cihazın bir **abonelik kodu** repo'daki `aboneler.txt` dosyasına eklenir.

Bir kerelik kurulum (repo sahibi yapar):

1. Bilgisayardaki `.gizli/vapid-ozel-anahtar.txt` dosyasının içeriğini kopyalayın. Bu dosya git'e gönderilmez;
   güvenli bir yere yedekleyin.
2. GitHub'da **Settings → Secrets and variables → Actions → New repository secret**:
   Name `VAPID_PRIVATE_KEY`, Secret olarak kopyaladığınız metin.

Her cihaz için:

1. **iPhone:** Siteyi Safari'de açın → **Paylaş → Ana Ekrana Ekle**, ardından siteyi ana ekrandaki NewsESF
   simgesinden açın (iOS 16.4+). Android ve bilgisayarda bu adım gerekmez.
2. Zil düğmesi → bildirim türünü seçin → izin verin → cihaza bir ad yazıp **Abonelik kodu oluştur**.
3. **Kodu kopyala** ya da **Paylaş** (ör. WhatsApp ile repo sahibine gönderin).
4. GitHub'da `aboneler.txt` dosyasının sonuna **yeni bir satır** olarak yapıştırıp kaydedin. Kod `NEWSESF1.` ile
   başlayan uzun, tek parça bir metindir; yalnızca `https://...` ile başlayan bir adres geldiyse kod eksik kopyalanmıştır.
   Bir sonraki toplama çalışmasında bildirimler başlar (GitHub zamanlayıcısı gecikebilir, bkz. “GitHub zamanlayıcısı gecikiyorsa”).

Bildirim ayarlarını ya da filtreleri sonradan değiştirirseniz site “Yeni kodu aboneler.txt'ye eklemeniz
gerekiyor” uyarısı gösterir; yeni kodu yine yeni satır olarak ekleyin, aynı cihazın eski satırının yerine geçer.
Bir cihaza bildirim gitmesini durdurmak için o cihazın satırlarını silin.

> Abonelik kodu filtrelerinizi ve cihazın push adresini içerir; repo public olduğu için görülebilir. Push adresi
> tek başına bildirim göndermeye yaramaz, gönderim için sizdeki özel anahtar gerekir. Actions çıktısında
> “abonelik artık geçerli değil” yazarsa o cihazın satırını silin.

### Özel mesaj

Bildirimler bölümünün altındaki **privateKey** alanına repo sahibinin GitHub erişim anahtarı girilirse özel mesaj
paneli açılır. Buradan yazılan başlık ve mesaj, yalnızca işaretlenen cihazlara (`aboneler.txt`'deki cihaz adları)
bildirim olarak gider. Varsayılan olarak hiçbir cihaz seçili değildir. Mesaj yaklaşık 1 dakikada ulaşır.

Anahtarı oluşturmak (bir kerelik):

1. GitHub → sağ üstte profil → **Settings → Developer settings → Personal access tokens → Fine-grained tokens →
   Generate new token**.
2. **Repository access:** *Only select repositories* → `NewsESF`.
3. **Permissions → Repository permissions:** **Actions: Read and write**, **Contents: Read-only**.
4. Oluşan anahtarı (`github_pat_...`) sitedeki privateKey alanına yapıştırıp **Aç**'a basın. Anahtar yalnızca o
   tarayıcıda saklanır; **Kilitle** ile silinir.

Anahtar yalnızca bu repodaki iş akışlarını tetikleyebilir; kodu değiştiremez. Kaybolursa ya da sızarsa GitHub'dan
silip yenisini oluşturun. Mesajın içeriği Actions loglarında görünmez.

Haber bildirimi istemeyen biri de “Kapalı” seçiliyken abonelik kodu oluşturabilir; o cihaz yalnızca özel mesajları alır.

### Başka bir cihaza taşıma

Ayarlar her tarayıcıda ayrı saklanır. **Ayarlar → Yedekleme → Dışa aktar** ile bir dosya indirip diğer cihazda
**İçe aktar** ile yükleyin. Filtreler, kaydedilenler ve okunanlar birlikte taşınır.

## Yeni kaynak eklemek

Kaynaklar `kaynaklar.json` dosyasındadır ve tüm kullanıcılar için ortaktır. GitHub'da dosyayı açıp kalem
simgesine tıklayın, `kaynaklar` listesine yeni bir öğe ekleyip **Commit changes** deyin. Sitedeki
**Ayarlar → Yeni kaynak ekle** bölümü sizin için hazır metni üretir ve GitHub'daki düzenleme sayfasını açar.

### RSS'i olan site

```json
{
  "id": "ornek-haber",
  "ad": "Örnek Haber",
  "site": "https://www.ornekhaber.com",
  "sahiplik": "belirsiz",
  "kapsam": "genel",
  "rss": ["https://www.ornekhaber.com/rss"]
}
```

`sahiplik` ve `kapsam` her kaynakta bulunmalıdır (değerler yukarıdaki [Kaynaklar](#kaynaklar) bölümünde); sitedeki
**Yeni kaynak ekle** bölümünün ürettiği metin bu iki alanı seçtiğiniz değerlerle içerir.

RSS adresini bulmak için genellikle sitenin altında “RSS” bağlantısı olur ya da `site.com/rss` denenebilir.

Bir besleme Türkiye saatini yanlışlıkla “GMT” diye yazıyorsa (CNN Türk) kaynağa `"tr_saati_gmt": true` ekleyin:
okunan tarihlerden biri gelecekte kalıyorsa o beslemedeki bütün tarihler 3 saat geri alınır.

### Google News sitemap'i olan site

Birçok haber sitesi, son iki günün bütün haberlerini listeleyen bir **Google News sitemap'i** yayınlar. RSS'ler çoğu
zaman yalnızca son 10–100 haberi tuttuğu için, toplayıcı seyrek çalıştığında arada haber kaybolabilir; sitemap bunu
önler. Adres genellikle `site.com/robots.txt` içindeki `Sitemap:` satırlarında bulunur.

```json
{
  "id": "ekonomim",
  "ad": "Ekonomim",
  "site": "https://www.ekonomim.com",
  "sahiplik": "ozel",
  "kapsam": "ekonomi",
  "kose_deseni": "/kose-yazisi/",
  "haric_deseni": "/(foto-galeri|video-galeri|resmi-ilanlar)/",
  "rss": ["https://www.ekonomim.com/export/rss"],
  "sitemap": ["https://www.ekonomim.com/newsmap"]
}
```

Toplayıcı sitemap'teki `news:title` ve `news:publication_date` alanlarını okur (`news:title` içermeyen düz sitemap ve
sitemap dizini desteklenmez). Sitemap'te özet olmadığı için, RSS'ten özeti gelmeyen yeni haberlerin özeti, yazarı ve
fotoğrafı haber sayfasından, kaynak başına her çalışmada en fazla 60 haber olarak tamamlanır. Haber sayfası 403, 404
ya da 410 verirse haber özetsiz kalır ve sayfa bir daha denenmez.

### RSS'i olmayan site (sayfa kazıma)

Haber listesi olan sayfaların adresini ve haber linklerinin biçimini (düzenli ifade olarak) verirsiniz. Toplayıcı
o sayfadaki eşleşen linkleri toplar, her haberin sayfasını açıp başlık, özet, tarih ve yazarı okur.

```json
{
  "id": "t24",
  "ad": "T24",
  "site": "https://t24.com.tr",
  "sahiplik": "bagimsiz-dijital",
  "kapsam": "genel",
  "kose_deseni": "/yazarlar/",
  "haric_deseni": "/(foto-haber|video|spor)/",
  "sayfalar": [
    { "url": "https://t24.com.tr/politika", "link_deseni": "^https://t24\\.com\\.tr/[a-z-]+/[^/]+,\\d{5,}$" }
  ]
}
```

| Alan | Açıklama |
|---|---|
| `sahiplik` | `kamu`, `ozel`, `bagimsiz-dijital`, `yabanci-kamu`, `yabanci-ozel` ya da `belirsiz` |
| `kapsam` | `genel`, `dunya`, `ekonomi`, `savunma` ya da `analiz` |
| `rss` | RSS adresleri listesi (isteğe bağlı) |
| `sitemap` | Google News sitemap adresleri listesi (isteğe bağlı) |
| `sayfalar` | Kazınacak sayfalar. `link_deseni` haber linklerini seçen düzenli ifadedir; `en_fazla` (varsayılan 40) sayfa başına alınacak link sayısı |
| `kose_deseni` | Linki bu desene uyan haberler “Köşe yazısı” olarak işaretlenir |
| `haric_deseni` | Linki bu desene uyan haberler hiç alınmaz (galeri, video vb.) |
| `dil` | Kaynağın dili, ör. `"en"` (varsayılan `"tr"`). Türkçe olmayan kaynakların haberlerinde çeviri düğmesi çıkar |
| `aktif` | `false` yapılırsa kaynak geçici olarak kapanır |

Kaydettikten sonra Actions sekmesinden iş akışını elle çalıştırıp çıktıda kaynağın kaç haber getirdiğine bakabilirsiniz.

## Veri kalitesi

Her haberde yayın tarihinin nereden geldiği `tarih_kaynagi` alanında yazar:

| Değer | Anlamı |
|---|---|
| `besleme` | RSS ya da news sitemap'inde verilen tarih |
| `sayfa` | Haber sayfasındaki yayın tarihi |
| `toplama` | Tarih bulunamadı (ya da gelecekteydi); haberin toplandığı an yazıldı. Hız karşılaştırmalarında kullanılmamalıdır |

**Boşluk (`bosluk_dk`):** Bir kaynağın listesindeki en eski haber bile o kaynağın önceki başarılı okumasından yeniyse,
aradaki bazı haberler listeden düşmüş olabilir; kaynağın durumuna olası boşluk dakika olarak yazılır. News sitemap'i
okunabilen kaynaklarda sitemap, diğerlerinde her besleme ve sayfa ayrı ayrı değerlendirilir. Bu bir belirtidir, kesin
kayıp ölçümü değildir; boşluk görünmemesi de hiç haber kaçmadığını garanti etmez.

**`site/veri/saglik.json`:** Son 7 günün toplama çalışmaları (`calismalar`): zaman, süre (saniye), yeni ve toplam haber
sayısı; kaynak başına okunan haber adedi, okunabilen adres sayısı, hata ve boşluk.

**Başlık değişikliği:** Daha önce toplanmış bir haber aynı beslemede ya da sitemap'te farklı başlıkla görülürse
canlı veride başlık güncellenir, eskisi haberin `onceki_basliklar` listesine eklenir (ilk başlık ve en fazla 9
yenisi) ve değişiklik arşive yazılır. Noktalama ve boşluk farkı sayılmaz; büyük/küçük harf farkı sayılır. Aynı haber
farklı beslemelerde farklı başlıkla durabildiği için her başlık yalnızca aynı listenin önceki okumasıyla
karşılaştırılır. Sınırlılıklar: iki okuma arasında yapılıp geri alınan değişiklik görülmez; listeden düşmüş haberin
başlığı izlenemez; adresi de değişen haber yeni haber sayılır; sayfa kazıma kaynaklarında (T24) başlık değişikliği
izlenmez, dolayısıyla bu kaynakta kayıt olmaması başlık değişmediği anlamına gelmez.

**`site/veri/degisiklik.json`:** Son 7 günün başlık değişiklikleri (`degisiklikler`) ve toplayıcının karşılaştırma
için tuttuğu başlık parmak izleri (`izler`).

## Doğrulama (teyit) yazıları

`toplayici/dogrulama.py`, [teyit.org](https://teyit.org) (RSS), [Malumatfuruş](https://www.malumatfurus.org) (RSS) ve
[Doğruluk Payı](https://www.dogrulukpayi.com) (doğrulama sitemap'i) yazılarını toplar; hükmü yazı sayfasından sitenin
kendi etiketiyle okur. Etiket okunamazsa boş kalır, metinden hüküm çıkarılmaz.

- Listeler en çok 3 saatte bir (okunmayı bekleyen yazı varsa daha sık), yazı sayfaları site başına bir çalışmada en
  çok 8 tane okunur. İstekler toplayıcıyı tanıtan kimlikle yapılır; bir site sayfayı reddederse başka kimlik denenmez
  ve 24 saat beklenir. 3 Aralık 2026'da teyit.org yazı sayfaları 403 veriyordu: yazıları beslemeden, etiketsiz listelenir.
- **`site/veri/teyit.json`:** son 45 günün yazıları (`yazilar`) ve site başına okuma durumu (`durum`); alanlar
  betiğin başında.
- Eşleştirme `toplayici/analiz/teyit.py` içindedir ve bilerek dardır (±10 gün, nadir özel isim, iddianın hemen hemen
  bütün kelimeleri, karakter n-gram benzerliği; eşikler `AYAR`). Görsel ve video iddiaları eşleştirilmez.
- Ana sayfada yalnızca eşleşen **ve** etiketi okunmuş yazı için kartta “site: etiket”, incelenen iddia ve yazı
  bağlantısı görünür. Eşleşme yoksa hiçbir işaret konmaz.
- Elle çalıştırmak: `python toplayici/dogrulama.py`, ardından `python toplayici/analiz/calistir.py --sadece teyit`.

## Resmî Gazete

`toplayici/resmi_gazete.py`, [resmigazete.gov.tr](https://www.resmigazete.gov.tr) günlük içindekiler sayfasını okur,
maddeleri sitenin alt başlığına göre türlere ayırır (ilan bölümü hariç); web sayfası olan maddelerin kurumunu ve
metninin başını da alır.

- Bir çalışmada en fazla 4 eksik gün ve 15 madde sayfası okunur (geriye 14 gün tamamlanır); eksik yoksa içindekiler en
  çok 3 saatte bir okunur. Site isteği reddederse başka kimlik denenmez ve 24 saat beklenir.
- **`site/veri/resmigazete.json`:** son 45 günün sayıları (`sayilar`) ve okuma durumu (`durum`); alanlar betiğin başında.
- Haber eşleştirmesi `toplayici/analiz/resmigazete.py` içindedir (yayım günü ve sonraki iki gün; eşikler `AYAR`).
  Eşikleri ya da kalıp kelimeleri değiştirirseniz örnek eşleşmeleri yeniden okuyup yöntem sayfasını güncelleyin.
- Elle çalıştırmak: `python toplayici/resmi_gazete.py`, ardından
  `python toplayici/analiz/calistir.py --sadece resmigazete`.

## Olay gruplama

`toplayici/gruplama.py` başlık ve özetleri karakter 3–5 gram TF-IDF ile karşılaştırır; özel isimlere ağırlık verir,
sayıları ya da özel isimleri uyuşmayan haberleri ayırır ve yeni haberi tek bir habere değil kümenin bütününe benzetir.
Türkçe ve İngilizce haberler ayrı gruplanır; grup kimliği en eski haberin `id`'sidir. Gruplar otomatik tahmindir:
aynı konunun art arda gelişmeleri birleşebilir, çok farklı yazılmış aynı olay ayrı kalabilir.

Elle etiketlenmiş çiftlerde (etiketler yapay zekâ asistanınındır) sınama kümesi F1'i 0,72'dir; ayrıntı ve sınırlılıklar
[`test/SONUC.md`](test/SONUC.md) dosyasında. Ayarları (`gruplama.py` içinde `AYAR`) değiştirirseniz ölçümü yineleyin:

```bash
git fetch origin arsiv
python test/gruplama_olc.py
```

## Kalıcı arşiv

`arsiv` dalında, satır başına bir JSON kaydı olan düz JSONL dosyaları durur (tarihler UTC):

| Dosya | İçerik |
|---|---|
| `haberler/YYYY-MM-DD.jsonl` | Haberin **ilk görüldüğü** gün (`ilk`). `haberler.json`'daki alanlar; grup kimliği yoktur, `baslik` ilk görülen başlıktır |
| `degisiklik/YYYY-MM-DD.jsonl` | `{"tur":"baslik","id","kaynak","eski","yeni","zaman"}` |
| `saglik/YYYY-MM.jsonl` | Her çalışmanın kaydı (`saglik.json`'daki `calismalar` öğeleri) |
| `teyit/YYYY-MM.jsonl` | Doğrulama yazıları, yayın ayına göre; hükmü sonradan okunan yazı yeniden eklenir, aynı `id`'nin sonuncusu geçerlidir |
| `resmigazete/YYYY-MM.jsonl` | Resmî Gazete sayıları, sayı ayına göre; madde metinleri tamamlanınca bir kez yazılır |
| `baslangic/` | Arşivden önce alınmış iki `haberler.json` yedeği (içerikleri `haberler/`'e aktarılmıştır) |

- Dosyalara yalnızca ekleme yapılır; aynı haber (`id`) iki kez yazılmaz.
- Özeti henüz haber sayfasından tamamlanmamış haber 24 saate kadar bekletilir.
- Arşiv 27 Ekim – 2 Kasım 2026 ve 26 Kasım 2026 sonrasını kapsar; aradaki günlerin verisi yoktur.
  Eski yedeklerdeki `tarih_kaynagi` alanı sonradan tahmin edilmiştir.
- Arşivleme `topla.py` içinden yalnızca GitHub Actions'ta çalışır (`arsiv.py --gonder`). Başarısız olursa site yine
  yayınlanır, çalışma özetinde hata notu görünür; eksikler canlı veride durdukları sürece sonraki çalışmada tamamlanır.
- Tarayıcıdan ya da betikten okumak için:
  `https://raw.githubusercontent.com/KULLANICI/NewsESF/arsiv/haberler/2026-12-02.jsonl`

## Analizler

Sitedeki **Analiz** sayfası (`analiz.html`) on bir panel gösterir. Sayılar toplama işinde arşivden yeniden hesaplanır
(`site/veri/analiz/<modul>.json`). Her paneldeki “Bu nasıl hesaplandı?” bağlantısı **Yöntem** sayfasının
(`metodoloji.html`) ilgili bölümüne gider; orada soru, veri, yöntem, sınırlılıklar ve APA biçiminde kaynakça yazar.
Sonuçlar otomatik tahmindir, kesin hüküm değildir; kaynaklara siyasi etiket verilmez (yalnızca sahiplik türü) ve
duygu analizi yapılmaz.

| Panel | Soru | Modül (`toplayici/analiz/`) | Yöntem bölümü |
|---|---|---|---|
| Gündem | Hangi konular öne çıkıyor, hangi kaynak hangi konuya ne kadar yer ayırıyor? | `gundem.py` | `#gundem` |
| Kapsama boşluğu | Birçok kaynağın verdiği olay hangi kaynakların taranan listelerinde bulunamadı? | `kapsama.py` | `#kapsama` |
| Çerçeveleme | Aynı olayın başlığı farklı kaynaklarda nasıl kuruluyor? | `cerceve.py`, `cerceve_kelime.py` | `#cerceve` |
| Başlık değişikliği | Yayımlanan başlıklar sonradan nasıl değişiyor? | `baslik.py` | `#baslik` |
| İlk kim verdi | Olay hangi sırayla yayılıyor, hangi haberler ajans metnine çok yakın? | `hiz.py` | `#hiz` |
| Teyit | Doğrulama siteleri neyi inceliyor, aynı iddiayı anlatan haber başlığı var mı? | `teyit.py` | `#teyit` |
| Aktörler | Hangi partiler ve siyasetçiler ne sıklıkla, başlıkta mı özette mi, kimlerle birlikte anılıyor? | `aktor.py` | `#aktor` |
| Benzerlik haritası | Hangi kaynaklar aynı olayları haberleştiriyor? | `benzerlik.py` (günde bir) | `#benzerlik` |
| Resmî Gazete | Yayımlanan maddeler haber oluyor mu, hangi türdekiler daha sık? | `resmigazete.py` | `#resmigazete` |
| Yabancı basın | Hangi Türkiye haberleri yalnız İngilizce, hangi uluslararası olaylar yalnız Türkçe yayınlarda; ortak olayların başlıkları nasıl? | `yabanci.py` (günde bir) | `#yabanci` |
| Veri sağlığı | Veri ne kadar eksiksiz? | `saglik.py` | `#saglik` |

Karşılaştırmaya yetecek veri yokken grafik yerine “Veri birikiyor” notu (başlangıç tarihi ya da eksik olanın
açıklamasıyla) görünür; sonucu henüz hiç üretilmemiş panel de hata değil aynı notu gösterir.

**Veri sağlığı** paneli toplama zamanlarını, kaynak başına haber sayısını, okunamayan kaynakları ve olası boşlukları
gösterir; diğer panelleri okurken önce buraya bakın.

**Gündem** paneli haberleri `toplayici/analiz/sozlukler/konular.json` sözlüğüyle (Comparative Agendas Project'ten
uyarlanan konular; eşleşme kuralları filtrelerle aynı) konulara ayırır ve kaynak başına günlük **payı** hesaplar:
öne çıkan konular, payı düşük kalan kaynaklar, kaynak × konu ısı haritası ve son 7 gün için serbest kelime grafiği.
Sözlüğe kelime eklerken dikkat: sadeleştirmede Türkçe karakter farkı kaybolur (`diploması` ile `diplomasi`,
`uydu` ile `uydurma` aynı başlar); yanıltan ifadeleri konunun `cikar` listesine yazın. Listeleri sonradan genişletilen
kaynaklar `gundem.py` içindeki `KIRILMA` tarihinden itibaren sayılır.

**Kapsama boşluğu** paneli en az 3 kaynağın verdiği olaylar için olay × kaynak matrisi ve kaynak başına, konu bazında
“taradığımız beslemelerde bulunamadı” oranını çıkarır. Sağlık kaydına göre kaynak o sırada okunamıyorsa hücre
bilinmiyor, gruba girmemiş benzer bir başlığı varsa “benzer başlık” olur; her “bulunamadı” hücresi elle doğrulama
araması açar. Spor, magazin ve arama kalıbı içerikler `toplayici/analiz/sozlukler/kapsama.json` listesiyle dışarıda
bırakılır. Karşılaştırma `kapsama.py` içindeki `BASLANGIC` anından önceye gitmez; kaynak listelerini köklü biçimde
değiştirirseniz bu tarihi ilerletin.

**Çerçeveleme** paneli bir olayın başlıklarını kaynak kaynak yan yana gösterir; atıf fiillerini, fail anlatımını,
yüklü kelimeleri ve etiketleri `toplayici/analiz/sozlukler/cerceve.json` sözlüğüyle işaretler ve Türkçe başlığın
kimin ağzından kurulduğunu kalıplarla tahmin eder. `cerceve_kelime.py` günde bir kez kaynağa özgü başlık
kelimelerini (log-odds, Dirichlet önseli) hesaplar. Sözlük `konular.json`'dan farklı eşleşir (Türkçe karakterler
korunur; yazım kuralları dosyanın başında). Kişi adları görev değişikliklerinde güncellenmelidir. Duygu analizi
bilerek yapılmaz.

**Başlık değişikliği** paneli `degisiklik/` kayıtlarını biçimsel (büyük/küçük harf, noktalama, “son dakika” etiketi) ve
içerik değişikliği diye ayırır; eski ve yeni başlığı kelime farkıyla, ne kadar sonra görüldüğüyle ve kaynak başına
sayı ve oranla gösterir. Ana sayfadaki kartta “Başlık değişti” işareti önceki başlıkları açar. Başlıkla birlikte adresi
de değişen haber yeni haber sayıldığı için sayılar alt sınırdır. `baslik.py` içindeki `BASLANGIC`, orana giren
haberlerin başlangıcıdır.

**İlk kim verdi** paneli çok kaynaklı olayların yayılma zaman çizelgesini, konu (`site/filtreler.js` kategorileri) ve
kaynak bazında ilk habere göre medyan gecikmeyi ve kaynak başına “AA metnine çok yakın” haber oranını (aynı olayda ±12
saat içinde başlık + özet karakter 5-gram Jaccard ≥ 0,40) gösterir. Toplama anı yazılmış, yalnız günü belli ya da
topluca verilmiş saatler gecikmeye girmez. Eşik `hiz.py` içindeki `AJANS_ESIK`'tir; değiştirirseniz örnek çiftleri
yeniden okuyup yöntem sayfasını güncelleyin. DHA ve İHA taranmadığı için bu ajanslara yakınlık ölçülmez.

**Teyit** paneli [doğrulama yazılarının](#doğrulama-teyit-yazıları) konularını, etiketlerini, eşleşen haber başlıklarını
ve bu iddiaların hangi kaynakların listelerinde bulunduğunu gösterir. Eşleşme, haberin iddiayı doğru diye verdiği
anlamına gelmez; eşleşme olmaması da haberin doğrulandığını göstermez.

**Aktörler** paneli parti, siyasetçi ve yabancı lider adlarını `toplayici/analiz/sozlukler/aktorler.json` sözlüğüyle
başlıkta ve özetin ilk 40 kelimesinde arar; kaynak başına görünürlük payını, zaman içindeki değişimi, adın başlıkta mı
yalnız özette mi geçtiğini ve en sık birlikte anılan çiftleri gösterir. Kişiler ve görevler 3 Aralık 2026 durumuna
göredir; seçim, atama ve istifalarda sözlük elle güncellenmelidir. Yeni bir ad eklerken başka anlama ya da başka kişiye
gelen soyadını `zayif` katmanına, karışan adları `baska` listesine yazın (kurallar dosyanın başında) ve eklediğiniz
kalıbın eşleşmelerinden örnek okuyun. Anılma sayılır; ton ya da destek ölçülmez.

**Benzerlik haritası** paneli günde bir kez, kaynakların hangi olayları verdiğinden (olay grupları) kaynak çiftlerinin
phi benzerliğini hesaplar; Türkçe genel ve İngilizce dünya yayınları için iki boyutlu yerleşim (MDS), küme ağacı,
en benzer kaynaklar ve benzerlik tablosu gösterir. Noktalar `sahiplik` türüne göre renklenir. Benzer olayları
haberleştiren kaynaklar yakın görünür; **yakınlık ideolojik benzerlik anlamına gelmez**. Okunamayan kaynak “vermedi”
sayılmaz; en az 100 olay yokken harita çizilmez.

**Resmî Gazete** paneli [günlük sayıların](#resmî-gazete) maddelerini sonraki üç günün haberleriyle eşleştirir: hangi
madde kaç kaynakta haber oldu, hangisi taradığımız beslemelerde bulunamadı, türe göre haberleşme oranı. Yargı kararları
ve yalnız numara veren başlıklar eşleştirilmez; farklı kelimelerle yazılan haber kaçabilir.

**Yabancı basın** paneli Türkçe ve İngilizce olayları küçük bir çok dilli cümle gömme modeliyle
(`paraphrase-multilingual-MiniLM-L12-v2`, 8 bitlik ONNX; çeviri, API anahtarı ve ücretli servis yok) günde bir kez
eşleştirir. Ana akıştaki gruplama değişmez; eşleşmeler `veri/analiz/yabanci.json` içindeki `eslesmeler` listesindedir.
Model (~120 MB) Hugging Face'ten sabit sürümle indirilir, SHA-256 özeti denetlenir ve `NEWSESF_MODEL` klasöründe
(yoksa geçici klasörde) saklanır; Actions'ta her günlük hesapta yeniden iner. Kodu `yabanci.py` ve `_gomme.py`, yer
adları ve Türkiye kalıpları `sozlukler/yabanci.json`. Eşikleri ya da modeli değiştirirseniz `python test/yabanci_olc.py`
ile yeniden ölçün (`test/SONUC.md`). “Bulunamadı” yalnız taranan beslemeler içindir.

Analizleri bilgisayarda çalıştırmak:

```bash
git fetch origin arsiv && git worktree add arsiv origin/arsiv   # bir kez
python toplayici/analiz/calistir.py             # topla.py de sonunda bunu çağırır
python toplayici/analiz/calistir.py --gunluk    # günde bir kez çalışan ağır analizleri de yeniden hesapla
```

### Yeni analiz eklemek

Yeni analiz üç parçadır:

1. `toplayici/analiz/<modul>.py`: `uret(veri)` fonksiyonu sonucu sözlük olarak döndürür (ayrıntı `ortak.py` başında);
   `GUNLUK = True` ise günde bir kez çalışır. `calistir.py` dosyayı kendisi bulur.
2. `site/analiz/<modul>.js`: `ANALIZ.kaydet({id, ad, aciklama, ciz})` (yardımcılar `ortak.js` içinde);
   `analiz.html`'e tek bir `<script>` satırı eklenir. Az veride `ANALIZ.birikiyor` kullanılır.
3. `metodoloji.html` içinde aynı kimlikli `<section id="<modul>">`: `<h3>` başlıkları sırasıyla Soru, Veri, Yöntem,
   Sınırlılıklar, Kaynakça (alt başlıklar `<h4>`); kaynakça `<ul class="kaynakca">` içinde APA biçiminde ve metinde
   atıflı olur.

Bir modül hata verirse diğerleri çalışmaya devam eder; yayındaki önceki sonucu korunur. Arşiv okunamayan çalışmada da
önceki sonuçlar korunur. Analizlere toplama işinde en fazla 220 saniye ayrılır (süreyi en çok, günde bir çalışan
yabancı basın eşleştirmesi alır; kendi sınırı 150 saniyedir). Grafikler
[Chart.js](https://www.chartjs.org) 4.5.1 ile çizilir (jsDelivr'den, sürümü ve bütünlük özeti sabit).

## Araştırma masası

`masa.html`, ödev ve araştırma için arşivle çalışma sayfasıdır (yöntemi: `metodoloji.html#masa`):

- **Süzme:** tarih aralığı (yayın zamanı, Türkiye saati), kaynak, kategori, tür ve kelime. Günlük dosyalar tarayıcıdan
  `raw.githubusercontent.com` üzerinden, arşiv dalının tek bir sürümünden okunur.
- **CSV:** UTF-8 BOM'lu (Excel ve SPSS), noktalı virgül ya da virgül ayırıcılı; her haberin otomatik kategori, konu ve
  çerçeveleme etiketleriyle.
- **Atıf:** APA biçiminde veri seti atfı (arşiv sürümüyle) ve alt kümeyi tanımlayan paragraf.
- **Elle kodlama:** tohumlu rastgele örneklemdeki başlıklar kendi kategorilerinizle kodlanır; otomatik sınıflamayla
  yüzde uyum, Cohen'in kappası, karışıklık tablosu ve ayrışan haberler gösterilir. Kodlama yalnızca tarayıcıda saklanır;
  JSON yedeği ve CSV olarak indirilebilir. Uyum doğruluk ya da kodlayıcılar arası güvenirlik ölçüsü değildir.

Sayfanın hesap kuralları `site/masa-cekirdek.js` içindedir; gün listesini ve sözlükleri `toplayici/analiz/masa.py` yazar.
Konu ve çerçeveleme eşleşmesi tarayıcıda yeniden yazıldığı için `gundem.py` ya da `cerceve.py`'nin eşleşme kuralını
değiştirirseniz `masa-cekirdek.js`'i de güncelleyip denkliği sınayın (Node gerekir; yukarıdaki gibi `arsiv/` kopyasıyla).
Aynı sınama, site kategorilerinin tarayıcıdaki toplu kelime aramasını tek tek aramayla da karşılaştırır:

```bash
python test/masa_denk.py
```

## Bilgisayarda çalıştırma

Python 3.11+ gerekir.

```bash
pip install -r toplayici/requirements.txt
python toplayici/topla.py              # site/veri/ altında haberler.json, saglik.json, degisiklik.json, teyit.json, resmigazete.json, analiz/ oluşur
python -m http.server 8000 -d site     # http://localhost:8000 adresinden açın
```

Arşivi bilgisayarda denemek için (push etmez):

```bash
git fetch origin arsiv
git worktree add arsiv origin/arsiv    # arsiv/ klasörü .gitignore'dadır
python toplayici/arsiv.py arsiv
```

Toplayıcıyı tekrar çalıştırdığınızda yerel `haberler.json` önceki veri olarak kullanılır.

## Dosya yapısı

```
kaynaklar.json                    Haber kaynakları
aboneler.txt                      Push bildirimi alacak cihazların abonelik kodları
toplayici/topla.py                Haberleri toplayan Python betiği
toplayici/gruplama.py             Aynı olayı anlatan haberleri gruplayan modül
toplayici/arsiv.py                Yeni kayıtları "arsiv" dalındaki kalıcı arşive ekleyen betik
toplayici/dogrulama.py            Doğrulama sitelerinin yazılarını ve etiketlerini toplayan betik
toplayici/resmi_gazete.py         Resmî Gazete'nin günlük sayılarını toplayan betik
toplayici/analiz/                 Analiz modülleri; calistir.py hepsini çalıştırır, ortak.py ortak altyapı
toplayici/bildir.py               Yeni haberler için abonelere push bildirimi gönderen betik
toplayici/ozel_mesaj.py           Özel mesajı seçilen cihazlara gönderen betik
site/sw.js                        Site kapalıyken bildirimleri gösteren servis çalışanı
site/index.html, stil.css         Arayüz
site/analiz.html, analiz/*.js     Analiz paneli sayfası; ortak.js ve panel başına bir dosya
site/masa.html, masa*.js          Araştırma masası: süzme, CSV, atıf, elle kodlama
site/metodoloji.html              Veri seti, yöntemler ve sınırlılıklar
site/uygulama.js                  Filtreleme, puanlama, okundu takibi, ayarlar
site/filtreler.js                 Varsayılan filtreler (Siyaset Bilimi ve Kamu Yönetimi)
.github/workflows/topla.yml       30 dakikada bir çalışan GitHub Actions iş akışı
.github/workflows/ozel-mesaj.yml  Sitedeki özel mesaj panelinin tetiklediği iş akışı
test/                             Gruplama ve yabancı basın eşleştirmesi: test setleri, ölçüm betikleri, sonuçlar; masa denklik sınaması
```

## Sınırlamalar

- Güncelleme anlık değildir. GitHub zamanlanmış işleri (cron) planlanan dakikada başlatmayabilir;
  yoğun dönemlerde çalışmalar saatlerce gecikebilir ya da bazı aralıklar atlanabilir. Bu nedenle
  haberlerin yenilenmesi ve site kapalıyken gelen push bildirimleri de gecikebilir; birden çok
  haber tek seferde (toplu) ulaşabilir. Dakikası dakikasına güvenilir bildirim için iş akışını dışarıdan
  bir zamanlayıcıyla tetikleyin (aşağıya bakın).
- Bir site tasarımını değiştirirse o sitenin kazıma ayarı (`link_deseni`) güncellenmelidir. RSS kaynakları bundan etkilenmez.
- Kaynaklar genişleyince 7 günlük veri yaklaşık 20 bin haberi aşabilir (`haberler.json` ~15 MB, sıkıştırılmış
  ~4,5 MB). Ana sayfa dosyanın tamamını indirip tarayıcıda işler; telefonda ya da yavaş bağlantıda ilk açılış
  birkaç saniye sürebilir. Dosya değişmediyse yeniden indirilmez.
- Yayın adımı (`deploy-pages`) ara sıra `No artifacts named "github-pages"` hatasıyla başarısız olur; site bir
  sonraki başarılı çalışmada güncellenir (bkz. [Elle yapılacak iş akışı değişiklikleri](#elle-yapılacak-iş-akışı-değişiklikleri)).
- Haber listesi herkese açıktır (zaten herkese açık haberlerdir). Kişisel ayarlar yalnızca sizin tarayıcınızda durur.

### Elle yapılacak iş akışı değişiklikleri

Aşağıdakiler henüz uygulanmadı ve denenmedi; `.github/workflows/` dosyaları elle (GitHub'da kalem simgesiyle)
düzenlenmelidir.

- **Yayını yeniden deneme:** `topla.yml`'deki “Siteyi yayınla” adımının yerine:

  ```yaml
        - name: Siteyi yayınla
          id: yayin
          continue-on-error: true
          uses: actions/deploy-pages@v4

        - name: Yayın düştüyse bekle
          if: steps.yayin.outcome == 'failure'
          run: sleep 60

        - name: Siteyi yayınla (yeniden deneme)
          id: yayin2
          if: steps.yayin.outcome == 'failure'
          uses: actions/deploy-pages@v4
  ```

  Aynı dosyada ortamın adresi `url: ${{ steps.yayin.outputs.page_url || steps.yayin2.outputs.page_url }}` olur.
- **Node 20 uyarısı:** eylemleri güncel ana sürümlerine yükseltin (4 Aralık 2026'da `checkout@v7`,
  `setup-python@v7`, `configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`; ilk ikisi
  `ozel-mesaj.yml`'de de var). Yükseltmeden sonra bir çalışmayı elle başlatıp sitenin yayınlandığını kontrol edin.

## GitHub zamanlayıcısı gecikiyorsa (cron-job.org ile dakik güncelleme)

GitHub'ın yerleşik `schedule` tetikleyicisi "en iyi çaba" ile çalışır ve ücretsiz hesaplarda sık sık
gecikir (saatte bir planlanan işin 3–8 saatte bir çalışması olağandır). Haberlerin gerçekten düzenli
aralıklarla (ör. 10–15 dakikada bir) yenilenmesini ve bildirimlerin gecikmeden gitmesini istiyorsanız,
iş akışını [cron-job.org](https://cron-job.org) (ücretsiz, açık kaynaklı) ile dışarıdan tetikleyin.

### 1. GitHub erişim anahtarı

İş akışını tetikleyebilmek için **Actions: Read and write** izni olan bir fine-grained token gerekir.
Özel mesaj bölümü için oluşturduğunuz `privateKey` anahtarının **aynısını kullanabilirsiniz** (zaten
Actions: Read and write izni vardır). Anahtarın bir **son kullanma tarihi** varsa, o tarihte hem özel
mesaj hem de bu tetikleyici sessizce durur; süresiz ya da uzun bir süre seçin.

### 2. cron-job.org'da iş oluşturma

1. [https://cron-job.org](https://cron-job.org) adresinde ücretsiz hesap açın (ya da giriş yapın).
2. **Create cronjob** düğmesine basın.
3. Alanları şöyle doldurun:

   | Alan | Değer |
   |---|---|
   | **Title** | `NewsESF topla` (isteğe bağlı) |
   | **Address (URL)** | `https://api.github.com/repos/emirhankskn/NewsESF/actions/workflows/topla.yml/dispatches` |
   | **Execution schedule** | **Every 15 minutes** (ya da `Every 10 minutes`; cron-job.org dakikada 1 isteğe kadar izin verir) |

4. **Advanced** bölümünü açın:
   - **Request method:** `POST`
   - **Request body:** `{"ref":"main"}`
   - **Request headers:** cron-job.org burada her başlık için ayrı birer **Key** ve **Value** kutusu gösterir.
     `Content-Type` zaten eklenmişse diğer ikisini ekleyin; her satırı aşağıdaki gibi bölün
     (`:` işaretinin solundaki Key, sağındaki Value olur; Authorization'ın değeri `Bearer ` ile başlar):

     | Key | Value |
     |---|---|
     | `Accept` | `application/vnd.github+json` |
     | `Authorization` | `Bearer github_pat_BURAYA_ANAHTARINIZ` |
     | `Content-Type` | `application/json` |

   - (İsteğe bağlı) **Send failure notifications** seçeneğini açıp e-postanıza hata bildirimi aldırın.
5. **Create** (ya da **Save**) deyin.

### 3. Çalıştığını doğrulama

- cron-job.org'da işin yanındaki **Test run** düğmesine basın; `200` yanıtı görürseniz bağlantı hazırdır.
- GitHub'da **Actions** sekmesinden birkaç dakika içinde `topla.yml` çalışmasının `workflow_dispatch`
  kaydıyla başladığını görmeniz gerekir.

### Notlar

- 15 dakika önerilir; 10 dakikaya da düşebilirsiniz. Haber sitelerini gereksiz yormamak ve üst üste binen
  çalışmaları azaltmak için 10–15 dakika iyi bir dengedir.
- İş akışındaki yerleşik `schedule` (30 dk) **yedek olarak** bırakılmıştır; cron-job.org bir gün çalışmazsa
  haberler yine de güncellenmeye devam eder.
- `concurrency` ayarı, dış tetikleyici ile gecikmiş bir `schedule` çalışması çakışırsa üst üste binmelerini
  engeller; çift bildirim ya da veri kaybı olmaz.
