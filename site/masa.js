// NewsESF araştırma masası (masa.html): arşivden süzme, CSV, veri seti atfı ve elle kodlama.
// Haberler "arsiv" dalının günlük dosyalarından okunur; hesap kuralları masa-cekirdek.js'tedir.
// Kullanıcının süzgeci ve kodlaması yalnızca tarayıcıda (localStorage) saklanır.
(() => {
  "use strict";

  const A = ANALIZ, M = MASA, el = A.el;
  const $ = (secici) => document.querySelector(secici);

  const VARSAYILAN_DEPO = "emirhankskn/NewsESF"; // veri/analiz/masa.json depo adını veremezse
  const ES_ZAMANLI = 4;       // Aynı anda indirilen arşiv dosyası
  const SAYFA = 50;           // Önizlemede bir seferde gösterilen haber
  const EN_BUYUK_ORNEK = 500;
  const AZ_ORNEK = 30;        // Bundan az kodlamada uyum ölçüleri "az örnek" diye işaretlenir
  const DIGER = "Hiçbiri / diğer";

  function oku(anahtar, varsayilan) {
    try {
      const deger = localStorage.getItem(`newsesf.${anahtar}`);
      return deger == null ? varsayilan : JSON.parse(deger);
    } catch (e) {
      return varsayilan;
    }
  }
  function yaz(anahtar, deger) {
    try { localStorage.setItem(`newsesf.${anahtar}`, JSON.stringify(deger)); return true; } catch (e) { return false; }
  }

  const D = {
    bilgi: null,              // veri/analiz/masa.json
    siniflar: [],             // Otomatik sınıflandırıcılar (M.siniflandiricilar)
    otoBellek: new WeakMap(), // haber -> { "sınıf|özetli": etiketler }
    dosyalar: new Map(),      // "sürüm/gün" -> haberler (yalnız sabit sürümde)
    yuklu: null,              // { bas, son, surum, haberler, dosya }
    sonuc: [],
    gosterilen: SAYFA,
    suzgec: Object.assign({ bas: "", son: "", kelime: "", kip: "biri", yer: "ozet", tur: "", kategoriler: [], kaynaklar: null, kendi: false },
      oku("masa.suzgec", {})),
    calisma: gecerliCalisma(oku("masa.calisma", null)),
    kurulum: null,            // Henüz oluşturulmamış çalışmanın formu
    uyumAcik: false,
    kaynakGoster: false,
  };

  const bugun = () => M.trGun(new Date().toISOString());
  const kaynak = (id) => (D.bilgi && D.bilgi.kaynaklar.find((k) => k.id === id)) || { id, ad: id, dil: "tr", sahiplik: "belirsiz", kapsam: "" };
  const guvenliLink = (url) => (/^https?:\/\//i.test(url) ? url : null);
  const baglanti = (url, metin) => (guvenliLink(url) ? el("a", { href: url, target: "_blank", rel: "noopener noreferrer", metin }) : el("span", { metin }));
  const secenekler = (liste, deger) => liste.map(([d, ad]) => el("option", { value: d, metin: ad, selected: d === deger }));
  const dugme = (metin, tikla, ozellikler) => el("button", { type: "button", class: "metin-dugme", metin, onclick: tikla, ...ozellikler });
  const alan = (etiket, girdi, sinif) => el("label", { class: `masa-alan ${sinif || ""}`.trim() }, `${etiket} `, girdi);

  function depoAdi() {
    if (D.bilgi && D.bilgi.depo) return D.bilgi.depo;
    if (location.hostname.endsWith(".github.io")) {
      const ilk = location.pathname.split("/").filter(Boolean)[0];
      return `${location.hostname.split(".")[0]}/${ilk && !ilk.includes(".") ? ilk : location.hostname}`;
    }
    return VARSAYILAN_DEPO;
  }

  function indirt(ad, icerik, tur) {
    const adres = URL.createObjectURL(new Blob([icerik], { type: tur }));
    const bag = el("a", { href: adres, download: ad });
    document.body.append(bag);
    bag.click();
    bag.remove();
    setTimeout(() => URL.revokeObjectURL(adres), 10000);
  }

  // ---------------------------------------------------------------- sınıflandırıcılar ve süzgeç

  function siniflariKur() {
    const kayitli = oku("filtreler", null);
    const kendiVar = !!(kayitli && Array.isArray(kayitli.kategoriler));
    $("#kendiSatiri").hidden = !kendiVar;
    $("#kendi").checked = kendiVar && D.suzgec.kendi;
    D.siniflar = M.siniflandiricilar(kendiVar && D.suzgec.kendi ? kayitli : VARSAYILAN_FILTRELER, D.bilgi);
    D.otoBellek = new WeakMap();
  }

  const sinifBul = (id) => D.siniflar.find((s) => s.id === id);
  const etiketAdi = (etiketler, id) => (etiketler.find((e) => e.id === id) || { ad: id }).ad;

  function oto(haber, sinifId, ozetli) {
    const sinif = sinifBul(sinifId);
    if (!sinif) return [];
    let bellek = D.otoBellek.get(haber);
    if (!bellek) D.otoBellek.set(haber, bellek = {});
    return (bellek[`${sinifId}|${ozetli}`] ||= sinif.bul(haber, kaynak(haber.kaynak).dil, ozetli));
  }

  const otoAdlari = (haber, sinifId) => oto(haber, sinifId, !!sinifBul(sinifId)?.ozet).map((e) => etiketAdi(sinifBul(sinifId).etiketler, e));

  function suzgecKaydet() {
    yaz("masa.suzgec", D.suzgec);
  }

  function kategorileriCiz() {
    const liste = D.siniflar[0].etiketler.filter((e) => e.id !== M.YOK);
    // Artık listede olmayan (silinmiş ya da kapatılmış) kayıtlı kategori görünmeden süzmesin.
    D.suzgec.kategoriler = D.suzgec.kategoriler.filter((id) => liste.some((e) => e.id === id));
    const secili = new Set(D.suzgec.kategoriler);
    $("#kategoriler").replaceChildren(...liste.map((e) => el("label", { class: "kutucuk" },
      el("input", {
        type: "checkbox", value: e.id, checked: secili.has(e.id),
        onchange() {
          D.suzgec.kategoriler = [...$("#kategoriler").querySelectorAll("input:checked")].map((i) => i.value);
          suzgecKaydet();
          suzUygula();
        },
      }), e.ad)));
  }

  // Süzgeçte listelenecek kaynaklar: masa.json'dakiler; yoksa getirilen haberlerde görülenler.
  function kaynakListesi() {
    if (D.bilgi) return D.bilgi.kaynaklar;
    return [...new Set((D.yuklu ? D.yuklu.haberler : []).map((h) => h.kaynak))].sort().map(kaynak);
  }

  function kaynakSec(kimlikler) {
    D.suzgec.kaynaklar = kimlikler;
    suzgecKaydet();
    kaynaklariCiz();
    suzUygula();
  }

  function kaynaklariCiz() {
    const liste = kaynakListesi();
    const secili = D.suzgec.kaynaklar && new Set(D.suzgec.kaynaklar);
    $("#kaynaklar").replaceChildren(...liste.map((k) => el("label", { class: "kutucuk", title: A.SAHIPLIK[k.sahiplik] || k.sahiplik },
      el("input", {
        type: "checkbox", value: k.id, checked: !secili || secili.has(k.id),
        onchange() {
          const isaretli = [...$("#kaynaklar").querySelectorAll("input:checked")].map((i) => i.value);
          kaynakSec(isaretli.length === liste.length ? null : isaretli);
        },
      }), k.ad)));
    const dilde = (dil) => liste.filter((k) => k.dil === dil).map((k) => k.id);
    $("#kaynakHizli").replaceChildren(
      dugme("Hepsi", () => kaynakSec(null)), dugme("Hiçbiri", () => kaynakSec([])),
      dugme("Yalnız Türkçe", () => kaynakSec(dilde("tr"))), dugme("Yalnız İngilizce", () => kaynakSec(dilde("en"))));
    const adet = secili ? liste.filter((k) => secili.has(k.id)).length : liste.length;
    $("#kaynakOzet").textContent = !secili ? "hepsi" : adet ? `${adet} kaynak seçili` : "hiçbiri";
  }

  function arsivBilgisiniYaz() {
    const b = D.bilgi;
    if (!b || !b.gunler.length) {
      $("#arsivBilgi").textContent = "Arşivin gün listesi ve konu sözlükleri henüz yayında değil; haberler yine de getirilebilir, otomatik sınıflama yalnız site kategorileriyle yapılır.";
      return;
    }
    const toplam = b.gunler.reduce((t, g) => t + g[1], 0);
    const eksik = b.eksik.map(([x, y]) => (x === y ? A.tarih(x) : `${A.tarih(x)} – ${A.tarih(y)}`)).join("; ");
    $("#arsivBilgi").textContent = `Arşiv: ${A.tarih(b.gunler[0][0])} tarihinden bu yana ${A.sayi(toplam)} kayıt (${A.zaman(b.uretim)} itibarıyla).`
      + (eksik ? ` Verisi olmayan dönem: ${eksik}.` : "") + " Tarihler haberin yayın zamanıdır (Türkiye saati).";
  }

  const arsivGunleri = () => (D.bilgi ? D.bilgi.gunler.map((g) => g[0]) : null);
  const istenenDosyalar = () => M.dosyaGunleri(D.suzgec.bas, D.suzgec.son, arsivGunleri(), new Date().toISOString().slice(0, 10));

  function indirmeTahmini() {
    const s = D.suzgec, y = D.yuklu;
    if (!s.bas || !s.son || s.bas > s.son) return "";
    if (y && y.bas === s.bas && y.son === s.son) return `${A.sayi(y.haberler.length)} haber getirildi (${y.dosya} dosya).`;
    const parcalar = y ? ["Tarih aralığı değişti; yeniden getirin."] : [];
    if (D.bilgi) {
      const boy = new Map(D.bilgi.gunler.map((g) => [g[0], g[2]]));
      const bayt = istenenDosyalar().reduce((t, g) => t + (boy.get(g) || 0), 0);
      if (bayt) parcalar.push(`En çok ${A.sayi(bayt / 1e6, 1)} MB okunacak (sunucu sıkıştırarak gönderir).`);
    }
    return parcalar.join(" ");
  }

  function tarihleriYaz() {
    $("#bas").value = D.suzgec.bas;
    $("#son").value = D.suzgec.son;
    $("#durum").textContent = indirmeTahmini();
  }

  function formuKur() {
    const s = D.suzgec;
    if (!s.bas || !s.son) { s.son = bugun(); s.bas = M.gunEkle(s.son, -2); }
    $("#bas").max = $("#son").max = bugun();
    tarihleriYaz();
    for (const [id, ad] of [["kelime", "kelime"], ["kip", "kip"], ["yer", "yer"], ["tur", "tur"]]) $(`#${id}`).value = s[ad];
    for (const id of ["bas", "son"]) {
      $(`#${id}`).addEventListener("change", (e) => { s[id] = e.target.value; suzgecKaydet(); $("#durum").textContent = indirmeTahmini(); });
    }
    $("#hazirAraliklar").addEventListener("click", (e) => {
      const n = Number(e.target.dataset.gun);
      if (!n) return;
      s.son = bugun();
      s.bas = M.gunEkle(s.son, 1 - n);
      suzgecKaydet();
      tarihleriYaz();
    });
    let bekleyen;
    $("#kelime").addEventListener("input", (e) => {
      s.kelime = e.target.value;
      suzgecKaydet();
      clearTimeout(bekleyen);
      bekleyen = setTimeout(suzUygula, 300);
    });
    for (const id of ["kip", "yer", "tur"]) $(`#${id}`).addEventListener("change", (e) => { s[id] = e.target.value; suzgecKaydet(); suzUygula(); });
    $("#kendi").addEventListener("change", (e) => {
      s.kendi = e.target.checked;
      s.kategoriler = [];
      suzgecKaydet();
      siniflariKur();
      kategorileriCiz();
      D.kurulum = null;
      suzUygula();
      kodlamaCiz();
    });
    $("#suzgecFormu").addEventListener("submit", (e) => { e.preventDefault(); getir(); });
  }

  // ---------------------------------------------------------------- arşivden okuma

  // "arsiv" dalının o anki commit'i: bütün dosyalar aynı sürümden okunur ve atıfta gösterilir.
  async function surumBul() {
    try {
      const yanit = await fetch(`https://api.github.com/repos/${depoAdi()}/commits/arsiv`, { headers: { Accept: "application/vnd.github.sha" } });
      const metin = yanit.ok ? (await yanit.text()).trim() : "";
      return /^[0-9a-f]{40}$/.test(metin) ? metin : null;
    } catch (e) {
      return null;
    }
  }

  // O günün haberleri; dosya yoksa null.
  async function dosyaOku(surum, gun) {
    const anahtar = `${surum}/${gun}`;
    if (D.dosyalar.has(anahtar)) return D.dosyalar.get(anahtar);
    const yanit = await fetch(`https://raw.githubusercontent.com/${depoAdi()}/${surum || "arsiv"}/haberler/${gun}.jsonl`,
      surum ? {} : { cache: "no-cache" });
    if (!yanit.ok && yanit.status !== 404) throw new Error(`${gun} dosyası indirilemedi (HTTP ${yanit.status}).`);
    let haberler = null;
    if (yanit.ok) {
      haberler = [];
      for (const satir of (await yanit.text()).split("\n")) {
        if (!satir.trim()) continue;
        try {
          const h = JSON.parse(satir);
          if (h.id && h.baslik && h.tarih) haberler.push(h);
        } catch (e) { console.warn(`${gun}: okunamayan satır atlandı.`); }
      }
    }
    if (surum) D.dosyalar.set(anahtar, haberler);
    return haberler;
  }

  async function getir() {
    const { bas, son } = D.suzgec;
    const durum = $("#durum"), dugmesi = $("#getir");
    if (!bas || !son || bas > son) { durum.textContent = "Başlangıç tarihi bitişten sonra olamaz."; return; }
    dugmesi.disabled = true;
    try {
      durum.textContent = "Arşiv sürümü soruluyor…";
      const surum = await surumBul();
      const gunler = istenenDosyalar();
      const okunan = new Array(gunler.length);
      let sira = 0, biten = 0, iptal = false;
      const isci = async () => {
        while (!iptal && sira < gunler.length) {
          const i = sira++;
          try { okunan[i] = await dosyaOku(surum, gunler[i]); } catch (hata) { iptal = true; throw hata; }
          if (!iptal) durum.textContent = `İndiriliyor: ${++biten} / ${gunler.length} dosya…`;
        }
      };
      await Promise.all(Array.from({ length: ES_ZAMANLI }, isci));
      const bulunan = new Map();
      for (const h of okunan.flatMap((d) => d || [])) {
        if (bulunan.has(h.id)) continue;
        const gun = M.trGun(h.tarih);
        if (gun >= bas && gun <= son) bulunan.set(h.id, h);
      }
      D.yuklu = {
        bas, son, surum, dosya: okunan.filter(Boolean).length,
        haberler: [...bulunan.values()].sort((a, b) => (a.tarih < b.tarih ? 1 : a.tarih > b.tarih ? -1 : a.id < b.id ? -1 : 1)),
      };
      durum.textContent = indirmeTahmini();
      if (!D.bilgi) kaynaklariCiz();
      suzUygula();
    } catch (hata) {
      console.error(hata);
      durum.textContent = `Getirilemedi: ${hata.message || "bağlantı hatası"}. Biraz sonra yeniden deneyin.`;
    } finally {
      dugmesi.disabled = false;
    }
  }

  function suzUygula() {
    if (!D.yuklu) return;
    const s = D.suzgec;
    const terimler = M.kelimeListesi(s.kelime).map(M.kelimeDerle).filter(Boolean);
    const kaynaklar = s.kaynaklar && new Set(s.kaynaklar);
    const kategoriler = new Set(s.kategoriler);
    D.sonuc = D.yuklu.haberler.filter((h) => {
      if (kaynaklar && !kaynaklar.has(h.kaynak)) return false;
      if (s.tur && (h.tur || "haber") !== s.tur) return false;
      if (terimler.length) {
        h._b ??= M.aramaMetni(h.baslik);
        h._o ??= M.aramaMetni(h.ozet);
        const gecer = (t) => h._b.includes(t.aranan) || (s.yer === "ozet" && h._o.includes(t.aranan));
        if (!(s.kip === "hepsi" ? terimler.every(gecer) : terimler.some(gecer))) return false;
      }
      return !kategoriler.size || oto(h, "kategori", true).some((k) => kategoriler.has(k));
    });
    D.gosterilen = SAYFA;
    sonucCiz();
    atifCiz();
    kurulumBilgisi();
  }

  // ---------------------------------------------------------------- sonuç ve CSV

  function uyarilar() {
    const { bas, son } = D.yuklu, liste = [];
    const kirilma = D.bilgi ? Object.values(D.bilgi.kirilma).sort().pop() : null;
    if (kirilma && bas < kirilma) {
      liste.push(`${A.tarih(kirilma)} tarihinde birçok kaynak eklendi ve bazı kaynakların taranan listeleri genişletildi. Öncesi ile sonrasının haber sayılarını karşılaştırmayın.`);
    }
    const eksik = (D.bilgi ? D.bilgi.eksik : []).filter(([a, b]) => a <= son && b >= bas);
    if (eksik.length) liste.push(`Seçilen aralıkta arşivde verisi olmayan dönem var: ${eksik.map(([a, b]) => `${A.tarih(a)} – ${A.tarih(b)}`).join("; ")}.`);
    return liste;
  }

  function csvIndir(ayirici) {
    const siniflar = D.siniflar.filter((s) => s.id !== "kategori");
    const basliklar = ["id", "tarih", "saat", "yayin_zamani_utc", "ilk_gorulme_utc", "tarih_kaynagi", "kaynak_id", "kaynak", "sahiplik",
      "kapsam", "dil", "tur", "yazar", "baslik_ilk_gorulen", "ozet", "link", "ana_kategori", "kategoriler",
      ...siniflar.flatMap((s) => [`ana_${s.id}`, `tum_${s.id}`])];
    const satirlar = D.sonuc.map((h) => {
      const k = kaynak(h.kaynak), z = M.trZaman(h.tarih);
      return [h.id, z.slice(0, 10), z.slice(11, 16), h.tarih, h.ilk, h.tarih_kaynagi, h.kaynak, k.ad, k.sahiplik, k.kapsam, k.dil,
        h.tur || "haber", h.yazar, h.baslik, h.ozet, h.link,
        ...D.siniflar.flatMap((s) => { const adlar = otoAdlari(h, s.id); return [adlar[0] || "", adlar.join(" | ")]; })];
    });
    indirt(`newsesf_${D.yuklu.bas}_${D.yuklu.son}.csv`, M.csv([basliklar, ...satirlar], ayirici), "text/csv;charset=utf-8");
  }

  function sonucCiz() {
    const kutu = $("#sonuc");
    kutu.replaceChildren();
    for (const metin of uyarilar()) kutu.append(el("p", { class: "uyari-notu", metin }));
    const liste = D.sonuc;
    if (!liste.length) {
      A.bos(kutu, "Eşleşen haber yok", D.yuklu.haberler.length ? "Süzgeçleri gevşetin." : "Bu tarih aralığında arşivde haber bulunamadı.");
      return;
    }
    const sayim = new Map();
    for (const h of liste) sayim.set(h.kaynak, (sayim.get(h.kaynak) || 0) + 1);
    A.istatistikler(kutu, [
      { etiket: "Süzülen haber", deger: A.sayi(liste.length), not: `Aralıktaki ${A.sayi(D.yuklu.haberler.length)} haberden` },
      { etiket: "Kaynak", deger: A.sayi(sayim.size) },
      { etiket: "Yayın aralığı", deger: `${A.gun(liste[liste.length - 1].tarih)} – ${A.gun(liste[0].tarih)}` },
      { etiket: "Arşiv sürümü", deger: D.yuklu.surum ? D.yuklu.surum.slice(0, 7) : "—", not: D.yuklu.surum ? "Bütün dosyalar bu sürümden" : "Sürüm sorulamadı; güncel dal okundu" },
    ]);
    const ayirici = el("select", null, secenekler([[";", "noktalı virgül (Türkçe Excel)"], [",", "virgül"]], oku("masa.ayirici", ";")));
    ayirici.addEventListener("change", () => yaz("masa.ayirici", ayirici.value));
    kutu.append(el("div", { class: "masa-satir" }, alan("CSV ayırıcısı", ayirici),
      dugme(`CSV indir (${A.sayi(liste.length)} haber)`, () => csvIndir(ayirici.value), { class: "metin-dugme birincil", id: "csvIndir" })));
    kutu.append(el("p", { class: "dipnot", metin: "UTF-8 (BOM’lu); Excel ve SPSS açabilir. Başlık, arşivde ilk görülen başlıktır. Kategori, konu ve çerçeveleme sütunları otomatik sözlük eşleşmesidir." }));

    const dagilim = el("details", { class: "tablo-ikizi" }, el("summary", { metin: "Kaynaklara göre dağılım" }));
    A.tablo(dagilim, {
      aciklama: "Süzülen haberlerin kaynaklara göre dağılımı",
      sutunlar: [{ ad: "Kaynak" }, { ad: "Sahiplik" }, { ad: "Haber", sayi: true }, { ad: "Pay (%)", sayi: true }],
      satirlar: [...sayim].sort((a, b) => b[1] - a[1]).map(([id, n]) => [kaynak(id).ad, A.SAHIPLIK[kaynak(id).sahiplik] || kaynak(id).sahiplik, n, (100 * n) / liste.length]),
    });
    kutu.append(dagilim);

    const onizleme = el("div", { class: "masa-onizleme" });
    const ciz = () => {
      onizleme.replaceChildren();
      A.tablo(onizleme, {
        aciklama: "Süzülen haberler",
        sutunlar: [{ ad: "Yayın" }, { ad: "Kaynak" }, { ad: "Başlık" }, { ad: "Kategori (otomatik)" }],
        satirlar: liste.slice(0, D.gosterilen).map((h) => [
          { metin: A.zaman(h.tarih), deger: h.tarih }, kaynak(h.kaynak).ad,
          { dugum: baglanti(h.link, h.baslik), deger: h.baslik, sinif: "uzun-metin" }, otoAdlari(h, "kategori").slice(0, 2).join(", "),
        ]),
      });
      if (liste.length > D.gosterilen) {
        onizleme.append(dugme(`Daha fazla göster (${A.sayi(D.gosterilen)} / ${A.sayi(liste.length)})`, () => { D.gosterilen += 4 * SAYFA; ciz(); }));
      }
    };
    ciz();
    kutu.append(onizleme);
  }

  // ---------------------------------------------------------------- atıf

  function altKumeMetni() {
    const s = D.suzgec, y = D.yuklu;
    const adlar = (kimlikler, bul) => kimlikler.map(bul).join(", ");
    const kelimeler = M.kelimeListesi(s.kelime);
    return [
      `Veri, NewsESF haber arşivinin${y.surum ? ` ${y.surum.slice(0, 7)} sürümünden` : ""}, yayın zamanı (Türkiye saati) ${A.tarih(y.bas)} – ${A.tarih(y.son)} olan kayıtlar süzülerek elde edildi.`,
      `Kaynaklar: ${!s.kaynaklar ? "tümü" : adlar(s.kaynaklar, (k) => kaynak(k).ad) || "hiçbiri"}.`,
      `Kategoriler: ${s.kategoriler.length ? `${adlar(s.kategoriler, (k) => etiketAdi(D.siniflar[0].etiketler, k))} (${s.kendi ? "okurun kendi filtreleri" : "sitenin varsayılan filtreleri"})` : "süzülmedi"}.`,
      `Anahtar kelimeler: ${kelimeler.length ? `${kelimeler.join(", ")} (${s.kip === "hepsi" ? "hepsi birden" : "herhangi biri"}; ${s.yer === "ozet" ? "başlık ve özette" : "yalnız başlıkta"})` : "yok"}.`,
      `Tür: ${s.tur === "haber" ? "yalnız haber" : s.tur === "kose" ? "yalnız köşe yazısı" : "haber ve köşe yazısı"}.`,
      `Sonuç: ${A.sayi(D.sonuc.length)} kayıt (${A.tarih(bugun())}).`,
    ].join(" ");
  }

  async function kopyala(kaynakDugum, dugmesi) {
    const duz = kaynakDugum.textContent;
    let oldu = true;
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([duz], { type: "text/plain" }),
        "text/html": new Blob([kaynakDugum.innerHTML], { type: "text/html" }), // İtalik başlık korunur
      })]);
    } catch (e) {
      try { await navigator.clipboard.writeText(duz); } catch (e2) { oldu = false; getSelection().selectAllChildren(kaynakDugum); }
    }
    const eski = "Kopyala";
    dugmesi.textContent = oldu ? "Kopyalandı" : "Seçildi; elle kopyalayın";
    setTimeout(() => { dugmesi.textContent = eski; }, 2500);
  }

  function atifCiz() {
    const kutu = $("#atif");
    kutu.replaceChildren();
    const surum = D.yuklu.surum, yil = bugun().slice(0, 4);
    const adres = `https://github.com/${depoAdi()}/tree/${surum || "arsiv"}/haberler`;
    const ingilizce = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Europe/Istanbul" }).format(new Date());
    const metinler = [
      ["Kaynakça girdisi (APA 7, Türkçe)", ["NewsESF. (", yil, "). ", el("i", { metin: "NewsESF haber arşivi" }),
        surum ? ` (Sürüm ${surum.slice(0, 7)})` : "", " [Veri seti]. GitHub. ", `${A.tarih(bugun())} tarihinde ${adres} adresinden erişildi.`]],
      ["Kaynakça girdisi (APA 7, İngilizce)", ["NewsESF. (", yil, "). ", el("i", { metin: "NewsESF news archive" }),
        surum ? ` (Version ${surum.slice(0, 7)})` : "", ` [Data set]. GitHub. Retrieved ${ingilizce}, from ${adres}`]],
      ["Metin içi atıf", [`(NewsESF, ${yil})`]],
      ["Alt kümenin tanımı (yöntem bölümü için)", [altKumeMetni()]],
    ];
    for (const [ad, icerik] of metinler) {
      const p = el("p", { class: "atif-metni" }, icerik);
      kutu.append(el("div", { class: "atif-kutu" }, el("h3", { metin: ad }), p, dugme("Kopyala", (e) => kopyala(p, e.currentTarget))));
    }
    if (!surum) kutu.append(el("p", { class: "uyari-notu", metin: "Arşivin sürümü sorulamadı (GitHub saatlik istek sınırı olabilir). Atıf güncel dalı gösterir; sürümlü atıf için daha sonra yeniden getirin." }));
    kutu.append(el("p", { class: "dipnot", metin: "Haber metinleri veri setinin yazarına değil kaynaklarına aittir; tek bir haberi alıntılarken haberin kendisine atıf verin." }));
  }

  // ---------------------------------------------------------------- elle kodlama: kurulum

  function gecerliCalisma(c) {
    const metin = (x) => typeof x === "string";
    const gecerli = c && c.surum === 1 && metin(c.olusturma) && Array.isArray(c.ogeler) && c.ogeler.length > 0
      && c.ogeler.every((o) => o && metin(o.id) && metin(o.baslik) && metin(o.tarih) && Array.isArray(o.oto))
      && Array.isArray(c.kategoriler) && c.kategoriler.length > 0 && c.kategoriler.every((k) => k && metin(k.id) && metin(k.ad))
      && Array.isArray(c.etiketler) && c.etiketler.every((e) => e && metin(e.id) && metin(e.ad))
      && c.esleme && typeof c.esleme === "object" && c.kodlar && typeof c.kodlar === "object";
    if (!gecerli) return null;
    c.sira = Math.min(Math.max(Number(c.sira) || 0, 0), c.ogeler.length - 1);
    return c;
  }

  function calismaKaydet() {
    if (!yaz("masa.calisma", D.calisma)) alert("Çalışma tarayıcıya kaydedilemedi (depolama dolu ya da kapalı). Sayfayı kapatmadan yedek indirin.");
  }

  const satirlar = (metin) => {
    const gorulen = new Set();
    return metin.split("\n").map((s) => s.trim()).filter((s) => s && !gorulen.has(s.toLocaleLowerCase("tr")) && gorulen.add(s.toLocaleLowerCase("tr")));
  };

  function kurulumSifirla(temel) {
    const sinif = sinifBul(temel) || sinifBul("konu") || D.siniflar[0];
    D.kurulum = Object.assign({ boyut: 50, yontem: "basit", tohum: 1 + Math.floor(Math.random() * 99999), birim: "baslik" }, D.kurulum, {
      temel: sinif.id, birim: sinif.ozet ? (D.kurulum?.birim || "baslik") : "baslik",
      metin: [...sinif.etiketler.filter((e) => e.id !== M.YOK).map((e) => e.ad), DIGER].join("\n"), esleme: {},
    });
  }

  // Otomatik etiketin karşılığı: kullanıcının seçtiği, yoksa aynı adlı, o da yoksa son kategori.
  function karsilik(etiket, adlar) {
    const secilen = D.kurulum.esleme[etiket.id];
    if (adlar.includes(secilen)) return secilen;
    return adlar.find((a) => a.toLocaleLowerCase("tr") === etiket.ad.toLocaleLowerCase("tr")) || adlar[adlar.length - 1];
  }

  function eslemeTablosu(etiketler, secimler, secili, degisince) {
    return el("div", { class: "esleme-izgara" }, etiketler.map((e) => el("label", null,
      el("span", { metin: e.ad }),
      el("select", { onchange: (olay) => degisince(e.id, olay.target.value) }, secenekler(secimler, secili(e))))));
  }

  function kurulumBilgisi() {
    const bilgi = $("#kurulumBilgi");
    if (!bilgi) return;
    const n = D.sonuc.length;
    bilgi.textContent = !D.yuklu ? "Örneklem alınacak haberler için önce 1. adımda “Haberleri getir”e basın."
      : `Örneklem, şu an süzülü ${A.sayi(n)} haberden alınacak.`;
    // Otomatik kategoriyle süzülmüş örneklem, yöntemin kaçırdığı haberleri hiç içermez.
    if (D.suzgec.kategoriler.length && D.kurulum.temel === "kategori") {
      bilgi.textContent += " Dikkat: haberler kategoriye göre süzülü; aynı sınıflamayla karşılaştırırsanız yöntemin kaçırdıkları görünmez. Kategori süzgecini kaldırın.";
    }
    $("#olustur").disabled = !n;
  }

  function kurulumCiz(kutu) {
    if (!D.kurulum || !sinifBul(D.kurulum.temel)) kurulumSifirla(D.kurulum?.temel);
    const k = D.kurulum, sinif = sinifBul(k.temel);
    const girdi = (ozellikler, ad) => el("input", { ...ozellikler, value: k[ad], oninput: (e) => { k[ad] = e.target.value; } });
    const esleme = el("div");
    const eslemeCiz = () => {
      const adlar = satirlar(k.metin);
      esleme.replaceChildren(adlar.length < 2 ? el("p", { class: "uyari-notu", metin: "En az iki kategori yazın." })
        : eslemeTablosu(sinif.etiketler, adlar.map((a) => [a, a]), (e) => karsilik(e, adlar), (id, ad) => { k.esleme[id] = ad; }));
    };
    kutu.append(
      el("div", { class: "masa-satir" },
        alan("Karşılaştırılacak otomatik sınıflama", el("select", { id: "temel", onchange: (e) => { kurulumSifirla(e.target.value); kodlamaCiz(); } },
          secenekler(D.siniflar.map((s) => [s.id, s.ad]), k.temel)), "genis"),
        alan("Kodlanacak metin", el("select", { disabled: !sinif.ozet, onchange: (e) => { k.birim = e.target.value; } },
          secenekler([["baslik", "Yalnız başlık"], ["ozet", "Başlık ve özet"]], k.birim))),
        alan("Örneklem büyüklüğü", girdi({ type: "number", min: 1, max: EN_BUYUK_ORNEK, id: "boyut" }, "boyut")),
        alan("Dağılım", el("select", { onchange: (e) => { k.yontem = e.target.value; } },
          secenekler([["basit", "Basit rastgele"], ["esit", "Kaynaklara eşit"]], k.yontem))),
        alan("Tohum", girdi({ type: "number", min: 0, id: "tohum" }, "tohum"))),
      el("p", { class: "dipnot", metin: `${sinif.aciklama} Kodlarken de yalnızca bu metni görürsünüz; otomatik sonuç ve (istemedikçe) kaynak adı gizlidir. Bağımsız kodlama için önce 2. adımdaki otomatik kategori sütununa ve CSV’ye bakmayın.` }),
      el("div", { class: "kurulum-izgara" },
        el("label", { class: "masa-alan" }, "Kategorileriniz (her satıra bir tane) ",
          el("textarea", { id: "kategoriMetni", rows: 10, spellcheck: "false", oninput: (e) => { k.metin = e.target.value; eslemeCiz(); } }, k.metin)),
        el("div", null, el("p", { class: "alt-baslik", metin: "Otomatik etiket → sizin kategoriniz" }), esleme)),
      el("p", { class: "kunye", id: "kurulumBilgi", role: "status" }),
      el("div", { class: "dugme-satiri" }, dugme("Örneklemi oluştur", olustur, { class: "metin-dugme birincil", id: "olustur" }), yedekYukleDugmesi()));
    eslemeCiz();
    kurulumBilgisi();
  }

  function olustur() {
    const k = D.kurulum, sinif = sinifBul(k.temel), adlar = satirlar(k.metin);
    if (!D.sonuc.length) return;
    if (adlar.length < 2) { alert("En az iki kategori yazın."); return; }
    const kategoriler = adlar.map((ad, i) => ({ id: `k${i + 1}`, ad }));
    const kimlik = (ad) => kategoriler.find((x) => x.ad === ad).id;
    const ozetli = k.birim === "ozet" && sinif.ozet;
    const n = Math.min(Math.max(Math.round(Number(k.boyut)) || 1, 1), EN_BUYUK_ORNEK, D.sonuc.length);
    const tohum = Math.round(Number(k.tohum)) || 0;
    D.calisma = {
      surum: 1, olusturma: new Date().toISOString(), tohum, yontem: k.yontem, birim: ozetli ? "ozet" : "baslik",
      temel: sinif.id, temelAd: sinif.ad, evren: D.sonuc.length, altKume: altKumeMetni(), veriSurumu: D.yuklu.surum,
      etiketler: sinif.etiketler, kategoriler, esleme: Object.fromEntries(sinif.etiketler.map((e) => [e.id, kimlik(karsilik(e, adlar))])),
      ogeler: M.orneklem(D.sonuc, n, tohum, k.yontem).map((h) => ({
        id: h.id, kaynak: h.kaynak, kaynakAd: kaynak(h.kaynak).ad, dil: kaynak(h.kaynak).dil, tarih: h.tarih,
        baslik: h.baslik, ozet: ozetli ? h.ozet || "" : "", link: h.link, oto: oto(h, sinif.id, ozetli),
      })),
      kodlar: {}, sira: 0, bakis: null,
    };
    D.uyumAcik = false;
    D.kaynakGoster = false;
    calismaKaydet();
    kodlamaCiz(true);
  }

  // ---------------------------------------------------------------- elle kodlama: çalışma

  const kodu = (c, oge) => {
    const k = c.kodlar[oge.id];
    return k && c.kategoriler.some((x) => x.id === k.k) ? k.k : null;
  };
  const kodlanan = (c) => c.ogeler.filter((o) => kodu(c, o)).length;
  const kategoriAdi = (c, id) => etiketAdi(c.kategoriler, id);
  const anaEtiket = (oge) => oge.oto[0] || M.YOK;
  const karsiligi = (c, etiket) => (c.kategoriler.some((k) => k.id === c.esleme[etiket]) ? c.esleme[etiket] : c.kategoriler[c.kategoriler.length - 1].id);

  function gitSira(i) {
    const c = D.calisma;
    c.sira = Math.min(Math.max(i, 0), c.ogeler.length - 1);
    calismaKaydet();
    kodlamaCiz(true);
  }

  function siradakiBos(c, den) {
    for (let adim = 1; adim <= c.ogeler.length; adim++) {
      const i = (den + adim) % c.ogeler.length;
      if (!kodu(c, c.ogeler[i])) return i;
    }
    return null;
  }

  function kodla(kategori) {
    const c = D.calisma, oge = c.ogeler[c.sira];
    c.kodlar[oge.id] = { k: kategori, z: new Date().toISOString(), ...(c.bakis ? { sonra: true } : {}) };
    gitSira(siradakiBos(c, c.sira) ?? c.sira);
  }

  function kategoriEkle(ad) {
    const c = D.calisma;
    ad = ad.trim();
    if (!ad || c.kategoriler.some((k) => k.ad.toLocaleLowerCase("tr") === ad.toLocaleLowerCase("tr"))) return;
    const no = Math.max(0, ...c.kategoriler.map((k) => Number(k.id.slice(1)) || 0)) + 1;
    c.kategoriler.push({ id: `k${no}`, ad });
    calismaKaydet();
    kodlamaCiz(true);
  }

  function kodlariIndir() {
    const c = D.calisma;
    const basliklar = ["sira", "id", "tarih", "kaynak_id", "kaynak", "dil", "baslik", "ozet", "link", "kodum", "otomatik_ana_etiket",
      "otomatik_karsiligi", "uyum", "otomatik_tum_etiketler", "kodlama_zamani", "sonuclara_baktiktan_sonra"];
    const veri = c.ogeler.map((o, i) => {
      const benim = kodu(c, o), otomatik = karsiligi(c, anaEtiket(o));
      return [i + 1, o.id, M.trGun(o.tarih), o.kaynak, o.kaynakAd, o.dil, o.baslik, o.ozet, o.link,
        benim ? kategoriAdi(c, benim) : "", etiketAdi(c.etiketler, anaEtiket(o)), kategoriAdi(c, otomatik),
        benim ? Number(benim === otomatik) : "", o.oto.map((e) => etiketAdi(c.etiketler, e)).join(" | "),
        benim ? c.kodlar[o.id].z : "", benim ? Number(!!c.kodlar[o.id].sonra) : ""];
    });
    indirt(`newsesf_kodlama_${c.olusturma.slice(0, 10)}_${c.tohum}.csv`, M.csv([basliklar, ...veri], oku("masa.ayirici", ";")), "text/csv;charset=utf-8");
  }

  function yedekYukleDugmesi() {
    const dosya = el("input", {
      type: "file", accept: "application/json,.json", hidden: true,
      async onchange(e) {
        const secilen = e.target.files[0];
        if (!secilen) return;
        let c = null;
        try { c = gecerliCalisma(JSON.parse(await secilen.text())); } catch (hata) { console.warn(hata); }
        e.target.value = "";
        if (!c) { alert("Bu dosya bir araştırma masası yedeği değil."); return; }
        if (D.calisma && !confirm("Şu anki çalışma yedektekiyle değiştirilecek. Devam edilsin mi?")) return;
        D.calisma = c;
        D.uyumAcik = false;
        calismaKaydet();
        kodlamaCiz();
      },
    });
    return el("label", { class: "metin-dugme" }, "Yedekten yükle", dosya);
  }

  function sil() {
    if (!confirm("Örneklem ve kodlarınız bu tarayıcıdan silinecek. Yedek indirmediyseniz geri getirilemez. Silinsin mi?")) return;
    D.calisma = null;
    D.kurulum = null;
    D.uyumAcik = false;
    yaz("masa.calisma", null);
    kodlamaCiz();
  }

  function uyumDugmesi() {
    const c = D.calisma, n = kodlanan(c);
    if (D.uyumAcik) { D.uyumAcik = false; kodlamaCiz(); return; }
    if (n < c.ogeler.length && !c.bakis
      && !confirm(`Henüz ${n} / ${c.ogeler.length} haber kodlandı. Otomatik sonuçları şimdi görmek kalan kodlamalarınızı etkileyebilir. Yine de gösterilsin mi?`)) return;
    c.bakis ||= { zaman: new Date().toISOString(), kodlanan: n };
    D.uyumAcik = true;
    calismaKaydet();
    kodlamaCiz();
  }

  function calismaCiz(kutu) {
    const c = D.calisma, oge = c.ogeler[c.sira], n = c.ogeler.length, biten = kodlanan(c), benim = kodu(c, oge);
    kutu.append(
      el("p", { class: "kunye", metin: `${A.sayi(n)} haberlik örneklem (${A.sayi(c.evren)} haberden, ${c.yontem === "esit" ? "kaynaklara eşit" : "basit rastgele"}, tohum ${c.tohum}) · ${c.temelAd} · ${c.birim === "ozet" ? "başlık ve özet" : "yalnız başlık"} · ${A.zaman(c.olusturma)}` }),
      c.altKume && el("details", { class: "tablo-ikizi" }, el("summary", { metin: "Örneklemin alındığı küme" }), el("p", { class: "dipnot", metin: c.altKume })),
      el("div", { class: "ilerleme" }, el("progress", { max: n, value: biten, "aria-label": "Kodlama ilerlemesi" }),
        el("span", { metin: `${biten} / ${n} kodlandı` })));

    const kart = el("div", { class: "kod-karti", tabindex: "-1", "aria-label": "Kodlanacak haber" },
      el("p", { class: "kunye", metin: [`Haber ${c.sira + 1} / ${n}`, A.zaman(oge.tarih), D.kaynakGoster ? oge.kaynakAd : "kaynak gizli"].join(" · ") }),
      el("h3", { lang: oge.dil === "tr" ? null : oge.dil, metin: oge.baslik }),
      oge.ozet && el("p", { class: "kod-ozet", lang: oge.dil === "tr" ? null : oge.dil, metin: oge.ozet }),
      el("div", { class: "kod-dugmeler", role: "group", "aria-label": "Kategorileriniz" }, c.kategoriler.map((k, i) => el("button", {
        type: "button", class: "kod-dugme", "aria-pressed": String(benim === k.id), onclick: () => kodla(k.id),
      }, i < 9 && el("kbd", { metin: String(i + 1) }), k.ad))),
      el("div", { class: "dugme-satiri" },
        dugme("← Önceki", () => gitSira(c.sira - 1), { disabled: c.sira === 0 }),
        dugme("Sonraki →", () => gitSira(c.sira + 1), { disabled: c.sira === n - 1 }),
        dugme("Sıradaki kodlanmamış", () => gitSira(siradakiBos(c, c.sira) ?? c.sira), { disabled: biten === n }),
        dugme("Kodu kaldır", () => { delete c.kodlar[oge.id]; calismaKaydet(); kodlamaCiz(true); }, { disabled: !benim }),
        el("label", { class: "anahtar" }, el("input", { type: "checkbox", checked: D.kaynakGoster, onchange: (e) => { D.kaynakGoster = e.target.checked; kodlamaCiz(true); } }), "Kaynağı göster"),
        D.kaynakGoster && baglanti(oge.link, "Haberi aç")));
    kutu.append(kart, el("p", { class: "dipnot", metin: "Klavye: haber kartı seçiliyken 1–9 kategori verir, sol ve sağ ok haberler arasında gezer. Emin olmadığınız haberi boş bırakabilirsiniz; hesaba girmez." }));

    const yeni = el("input", { type: "text", maxlength: 60, placeholder: "Yeni kategori adı", "aria-label": "Yeni kategori adı", onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); kategoriEkle(yeni.value); } } });
    kutu.append(el("div", { class: "masa-satir ek-kategori" }, yeni, dugme("Kategori ekle", () => kategoriEkle(yeni.value))));

    kutu.append(el("div", { class: "dugme-satiri" },
      dugme(D.uyumAcik ? "Sonuçları gizle" : "Uyumu hesapla", uyumDugmesi, { class: "metin-dugme birincil", disabled: !biten, id: "uyumDugme" }),
      dugme("Kodları CSV indir", kodlariIndir),
      dugme("Yedek indir (JSON)", () => indirt(`newsesf_kodlama_${c.olusturma.slice(0, 10)}_${c.tohum}.json`, JSON.stringify(c, null, 1), "application/json")),
      yedekYukleDugmesi(),
      dugme("Çalışmayı sil", sil, { class: "metin-dugme tehlike" })));
    if (D.uyumAcik) uyumCiz(kutu);
  }

  function uyumCiz(ust) {
    const c = D.calisma;
    const kodlu = c.ogeler.filter((o) => kodu(c, o));
    const u = M.uyum(kodlu.map((o) => [kodu(c, o), karsiligi(c, anaEtiket(o))]));
    const genis = kodlu.filter((o) => (o.oto.length ? o.oto : [M.YOK]).some((e) => karsiligi(c, e) === kodu(c, o))).length;
    const kutu = el("div", { class: "uyum", id: "uyum" }, el("h3", { metin: "Sizin kodlamanız ve otomatik sınıflama" }));
    ust.append(kutu);
    if (!u.n) { A.bos(kutu, "Kodlanmış haber yok"); return; }
    const yuzde = (x) => `%${A.sayi(100 * x, 1)}`;
    const ondalik = (x) => x.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    A.istatistikler(kutu, [
      { etiket: "Yüzde uyum", deger: yuzde(u.po), not: `${u.ayni} / ${u.n} haberde aynı kategori` },
      { etiket: "Cohen’in kappası", deger: u.kappa == null ? "—" : ondalik(u.kappa), not: u.kappa == null ? "Hesaplanamaz: iki taraf da tek kategori kullandı" : `${M.kappaAdi(u.kappa)}${u.alt == null ? "" : ` · yaklaşık %95 aralık ${ondalik(u.alt)} – ${ondalik(u.ust)}`}` },
      { etiket: "Rastlantıyla beklenen uyum", deger: u.pe == null ? "—" : yuzde(u.pe) },
      { etiket: "Etiketlerden herhangi biriyle", deger: yuzde(genis / u.n), not: "Kodunuz, ana ya da yan otomatik etiketlerden birine denk" },
    ]);
    const uyari = (metin) => kutu.append(el("p", { class: "uyari-notu", metin }));
    if (u.n < AZ_ORNEK) uyari(`Az örnek: ${u.n} kodlama. ${AZ_ORNEK}’un altında ölçüler çok oynaktır; sonuç diye aktarmayın.`);
    if (u.n < c.ogeler.length) uyari(`Örneklemin ${u.n} / ${c.ogeler.length} haberi kodlandı; boş bırakılanlar hesaba girmiyor.`);
    const sonra = kodlu.filter((o) => c.kodlar[o.id].sonra).length;
    if (sonra) uyari(`${sonra} kod, otomatik sonuçlar ilk görüldükten sonra verildi ya da değiştirildi; bunlar bağımsız kodlama sayılmaz.`);
    kutu.append(el("p", { class: "dipnot" }, "Uyum, kimin haklı olduğunu söylemez: yalnız sizin kodlamanızla sözlük eşleşmesinin ne kadar örtüştüğünü ölçer. Adlandırma Landis ve Koch’un (1977) yaygın aralıklarıdır, kesin eşik değildir. ",
      el("a", { href: "metodoloji.html#masa", metin: "Yöntem" })));

    const satir = new Map(u.kategoriler.map((k) => [k.id, k]));
    const kullanilan = c.kategoriler.filter((k) => satir.has(k.id));
    kutu.append(el("h3", { metin: "Kategorilere göre" }));
    A.tablo(kutu, {
      aciklama: "Kategorilere göre kodlama sayıları",
      sutunlar: [{ ad: "Kategori" }, { ad: "Siz", sayi: true }, { ad: "Otomatik", sayi: true }, { ad: "Ortak", sayi: true }, { ad: "Özgül uyum (%)", sayi: true }],
      satirlar: kullanilan.map((k) => { const s = satir.get(k.id); return [k.ad, s.bir, s.iki, s.ortak, (200 * s.ortak) / (s.bir + s.iki)]; }),
    });

    const matris = new Map();
    for (const o of kodlu) { const a = `${kodu(c, o)}|${karsiligi(c, anaEtiket(o))}`; matris.set(a, (matris.get(a) || 0) + 1); }
    kutu.append(el("h3", { metin: "Karışıklık tablosu (satır: siz, sütun: otomatik)" }), A.kayanTablo(
      el("table", { class: "veri-tablo karisiklik", "aria-label": "Karışıklık tablosu" },
        el("thead", null, el("tr", null, el("th", { scope: "col", metin: "" }), kullanilan.map((k) => el("th", { scope: "col", class: "sayi-hucre", metin: k.ad })))),
        el("tbody", null, kullanilan.map((s) => el("tr", null, el("th", { scope: "row", metin: s.ad }),
          kullanilan.map((k) => el("td", { class: `sayi-hucre${s.id === k.id ? " kosegen" : ""}`, metin: matris.get(`${s.id}|${k.id}`) || "·" }))))))));

    const farkli = kodlu.filter((o) => kodu(c, o) !== karsiligi(c, anaEtiket(o)));
    const farklar = el("details", { class: "tablo-ikizi" }, el("summary", { metin: `Ayrışan haberler (${farkli.length})` }));
    if (farkli.length) {
      A.tablo(farklar, {
        aciklama: "Sizin kodunuzla otomatik etiketin ayrıştığı haberler",
        sutunlar: [{ ad: "Başlık" }, { ad: "Sizin" }, { ad: "Otomatik" }, { ad: "Kaynak" }],
        satirlar: farkli.map((o) => [
          { dugum: baglanti(o.link, o.baslik), deger: o.baslik, sinif: "uzun-metin" }, kategoriAdi(c, kodu(c, o)),
          { metin: kategoriAdi(c, karsiligi(c, anaEtiket(o))), baslik: `Otomatik etiketler: ${o.oto.map((e) => etiketAdi(c.etiketler, e)).join(", ") || "eşleşme yok"}` },
          o.kaynakAd,
        ]),
      });
    }
    const eslemeKutu = el("details", { class: "tablo-ikizi" }, el("summary", { metin: "Otomatik etiket → kategori eşlemesi" }),
      el("p", { class: "dipnot", metin: "Eşlemeyi sonuca bakarak değiştirmek uyumu yapay olarak yükseltir; değiştirdiyseniz çalışmanızda belirtin." }),
      eslemeTablosu(c.etiketler, c.kategoriler.map((k) => [k.id, k.ad]), (e) => karsiligi(c, e.id), (id, kategori) => { c.esleme[id] = kategori; calismaKaydet(); kodlamaCiz(); }));
    kutu.append(farklar, eslemeKutu);
  }

  // odakla: kodlama kartı yeniden çizildiğinde klavye kullanımı kesilmesin.
  function kodlamaCiz(odakla = false) {
    const kutu = $("#kodlama");
    kutu.replaceChildren();
    if (D.calisma) calismaCiz(kutu); else kurulumCiz(kutu);
    if (odakla) kutu.querySelector(".kod-karti")?.focus({ preventScroll: true });
  }

  $("#kodlama").addEventListener("keydown", (e) => {
    const c = D.calisma;
    if (!c || e.ctrlKey || e.metaKey || e.altKey || !e.target.closest(".kod-karti") || e.target.matches("input")) return;
    const no = Number(e.key);
    if (no >= 1 && no <= Math.min(9, c.kategoriler.length)) { e.preventDefault(); kodla(c.kategoriler[no - 1].id); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); gitSira(c.sira - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); gitSira(c.sira + 1); }
  });

  // ---------------------------------------------------------------- açılış

  (async () => {
    try { D.bilgi = await A.veri("masa"); } catch (hata) { console.warn(hata); }
    siniflariKur();
    formuKur();
    arsivBilgisiniYaz();
    kategorileriCiz();
    kaynaklariCiz();
    kodlamaCiz();
  })();
})();
