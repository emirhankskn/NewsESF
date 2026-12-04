// NewsESF arayüzü. Haberleri veri/haberler.json'dan okur; filtreleme, puanlama,
// okundu takibi ve kaydetme tamamen tarayıcıda yapılır.
(() => {
  "use strict";

  const SAYFA_BOYU = 40;
  // Push bildirimleri için VAPID genel anahtarı. GitHub'daki VAPID_PRIVATE_KEY secret'ı ile çift oluşturur;
  // biri değişirse diğeri de değişmeli ve tüm abonelik kodları yeniden oluşturulmalıdır.
  const VAPID_GENEL_ANAHTAR = "BCzFGU7yE65o4txnpMLDE4nSrotPFt4w4VgXq7pl0Kv0JZqxzZ8cdVBH2n7NHCAGREbIKLgS0d134LT92fMLIW4";
  const KONTROL_ARALIGI = 5 * 60 * 1000;
  const ESKI_VERI_SAATI = 2;

  const IKON = {
    yenile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
    ayar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    gunes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    ay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    sistem: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>',
    zil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
    zilAcik: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" fill="currentColor"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><circle cx="18.5" cy="5.5" r="3.5" fill="#d61f3a" stroke="none"/></svg>',
    kapat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    tik: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    geri: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
    yerImi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
    yerImiDolu: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
  };

  const RENKLER = ["#c2410c", "#1d4ed8", "#7c3aed", "#0f766e", "#0369a1", "#b45309", "#be185d", "#4d7c0f"];

  const $ = (secici, kok = document) => kok.querySelector(secici);

  // ---------------------------------------------------------------- depolama

  const depo = {
    oku(anahtar, varsayilan) {
      try {
        const deger = localStorage.getItem("newsesf." + anahtar);
        return deger == null ? varsayilan : JSON.parse(deger);
      } catch (e) {
        return varsayilan;
      }
    },
    yaz(anahtar, deger) {
      try { localStorage.setItem("newsesf." + anahtar, JSON.stringify(deger)); } catch (e) { /* gizli sekme vb. */ }
    },
  };

  const kopya = (nesne) => JSON.parse(JSON.stringify(nesne));

  // ---------------------------------------------------------------- metin

  // toplayici/topla.py içindeki sadelestir() ile aynı sonucu vermelidir.
  function sadelestir(metin) {
    return String(metin || "")
      .replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase().replace(/ı/g, "i")
      .normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  const KACIS = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const k = (metin) => String(metin ?? "").replace(/[&<>"']/g, (c) => KACIS[c]);
  const guvenliLink = (url) => (/^https?:\/\//i.test(url) ? url : "#");

  function kelimeDerle(ham) {
    let metin = String(ham).trim();
    let tam = false;
    const tirnak = metin.match(/^["“”'‘’](.+)["“”'‘’]$/);
    if (tirnak) { metin = tirnak[1]; tam = true; }
    const sade = sadelestir(metin);
    if (!sade) return null;
    // "AB", "BM" gibi büyük harfli kısa kısaltmalar tam eşleşir ("ABD"yi yakalamasın diye).
    if (!tam && sade.length <= 3 && !sade.includes(" ") && /\p{Lu}/u.test(metin) && metin === metin.toLocaleUpperCase("tr-TR")) tam = true;
    return { ham: metin, aranan: " " + sade + (tam ? " " : "") };
  }

  const kelimeListesi = (metin) => String(metin).split(/[,\n]/).map((s) => s.trim()).filter(Boolean);

  // Bütün filtre kelimeleri tek bir önek ağacında tutulur: metin bir kez taranır, her kelime ayrı ayrı aranmaz.
  // (~400 kelimeyi ~8.000 olayda includes() ile aramak masaüstünde 3 saniye, telefonda çok daha uzun sürüyordu.)
  // Düğüm: { harf: düğüm, son: [burada biten kelimelerin sırası] }. Baştaki boşluk ağaca yazılmaz.
  function agacKur(kelimeler) {
    const kok = Object.create(null);
    kelimeler.forEach((kel, sira) => {
      let dugum = kok;
      for (const harf of kel.aranan.slice(1)) dugum = dugum[harf] || (dugum[harf] = Object.create(null));
      (dugum.son || (dugum.son = [])).push(sira);
    });
    return kok;
  }

  // metin.includes(kelime.aranan) doğru olan her kelimenin sırasıyla "bulundu" çağrılır.
  function agactaAra(agac, metin, bulundu) {
    for (let bas = metin.indexOf(" "); bas >= 0; bas = metin.indexOf(" ", bas + 1)) {
      let dugum = agac;
      for (let i = bas + 1; i < metin.length && (dugum = dugum[metin[i]]); i++) {
        if (dugum.son) for (const sira of dugum.son) bulundu(sira);
      }
    }
  }

  // ---------------------------------------------------------------- zaman

  const saatBicim = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const tamBicim = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short" });
  const gunBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" });
  const bugunBicim = new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  function goreliZaman(ms) {
    const fark = (Date.now() - ms) / 60000;
    if (fark < 1) return "az önce";
    if (fark < 60) return `${Math.floor(fark)} dk önce`;
    if (fark < 24 * 60) return `${Math.floor(fark / 60)} sa önce`;
    const dun = new Date(); dun.setHours(0, 0, 0, 0); dun.setDate(dun.getDate() - 1);
    if (ms >= dun.getTime()) return `dün ${saatBicim.format(ms)}`;
    return `${gunBicim.format(ms)} ${saatBicim.format(ms)}`;
  }

  // ---------------------------------------------------------------- durum

  const D = {
    veri: null,
    bekleyenVeri: null,
    olaylar: [],
    filtre: null,
    derli: null,
    okunan: new Set(depo.oku("okunan", [])),
    bildirim: Object.assign({ mod: "kapali", onemli: true, kategoriler: [], kaynaklar: [] }, depo.oku("bildirim", {})),
    pushAbonelik: null,
    pushAd: depo.oku("pushAd", ""),
    ozelAnahtar: depo.oku("ozelAnahtar", ""),
    kayitli: new Map(depo.oku("kayitli", [])),
    oncekiZiyaret: depo.oku("sonZiyaret", null),
    gorunum: Object.assign({ sekme: "onemli", kaynak: "", kategori: "", sira: "yeni", okunanGizle: true }, depo.oku("gorunum", {})),
    arama: "",
    gosterilen: SAYFA_BOYU,
    ceviriler: new Map(), // olay id -> { baslik, ozet }: Türkçe olmayan haberlerin çevirisi
    cevrili: new Set(),   // Şu an Türkçe gösterilen olaylar
    teyit: new Map(),     // haber id -> eşleşen, etiketi okunmuş doğrulama yazıları
  };
  depo.yaz("sonZiyaret", Date.now());

  function filtreYukle() {
    const kayitli = depo.oku("filtreler", null);
    D.filtre = kayitli && Array.isArray(kayitli.kategoriler) ? kayitli : kopya(VARSAYILAN_FILTRELER);
    D.filtre.kapaliKaynaklar = D.filtre.kapaliKaynaklar || [];
    D.filtre.haric = D.filtre.haric || [];
    if (filtreGuncelle(D.filtre)) depo.yaz("filtreler", D.filtre);
    filtreDerle();
  }

  // Varsayılan filtreler yeni bir sürüme geçtiyse (filtreler.js'deki "surum"), kaydedilmiş filtrelere
  // eksik varsayılan kategorileri ve varsayılan kategorilere sonradan eklenen kelimeleri ekler.
  // Kullanıcının kendi kategorilerine, ağırlıklarına ve eşiğine dokunmaz.
  function filtreGuncelle(filtre) {
    if ((filtre.surum || 1) >= VARSAYILAN_FILTRELER.surum) return false;
    const ekle = (liste, yeniler) => {
      const mevcut = new Set(liste.map(sadelestir));
      liste.push(...yeniler.filter((kel) => !mevcut.has(sadelestir(kel))));
    };
    for (const varsayilan of VARSAYILAN_FILTRELER.kategoriler) {
      const kat = filtre.kategoriler.find((kat) => kat.id === varsayilan.id);
      if (kat) ekle(kat.kelimeler, varsayilan.kelimeler);
      else filtre.kategoriler.push(kopya(varsayilan));
    }
    filtre.haric = filtre.haric || [];
    ekle(filtre.haric, VARSAYILAN_FILTRELER.haric);
    filtre.surum = VARSAYILAN_FILTRELER.surum;
    return true;
  }

  function filtreDerle() {
    const f = D.filtre;
    const haric = f.haric.map(kelimeDerle).filter(Boolean);
    const kategoriler = f.kategoriler.filter((kat) => kat.aktif !== false).map((kat) => ({
      ...kat,
      agirlik: Number(kat.agirlik) || 1,
      kelimeler: kat.kelimeler.map(kelimeDerle).filter(Boolean),
    }));
    // Bütün kelimeler tek sırada: önce hariç tutulanlar, sonra kategori kategori (puanla bu sıraya dayanır).
    const sozler = [...haric.map((kel) => ({ kel })), ...kategoriler.flatMap((kat) => kat.kelimeler.map((kel) => ({ kel, kat })))];
    D.derli = { esik: Number(f.esik) || 15, haric, kategoriler, sozler, agac: agacKur(sozler.map((s) => s.kel)) };
  }

  let kayitZamanlayici;
  function filtreKaydet() {
    clearTimeout(kayitZamanlayici);
    kayitZamanlayici = setTimeout(() => depo.yaz("filtreler", D.filtre), 300);
  }

  const gorunumKaydet = () => depo.yaz("gorunum", D.gorunum);
  const okunanKaydet = () => depo.yaz("okunan", [...D.okunan]);
  const kayitliKaydet = () => depo.yaz("kayitli", [...D.kayitli]);

  // ---------------------------------------------------------------- olaylar ve puan

  function olayYap(id, haberler) {
    haberler = [...haberler].sort((a, b) => (a.tarih < b.tarih ? -1 : 1));
    const ana = haberler[0];
    return {
      id,
      haberler,
      ana,
      ozet: (haberler.find((h) => h.ozet) || {}).ozet || "",
      gorsel: ana.gorsel || (haberler.find((h) => h.gorsel) || {}).gorsel || "",
      tarih: Date.parse(ana.tarih),
      ilk: Math.min(...haberler.map((h) => Date.parse(h.ilk || h.tarih))),
      kaynaklar: new Set(haberler.map((h) => h.kaynak)),
      kose: haberler.some((h) => h.tur === "kose"),
      b: " " + haberler.map((h) => sadelestir(h.baslik)).join("  ") + " ",
      o: " " + haberler.map((h) => sadelestir(h.ozet)).join("  ") + " ",
      p: null,
    };
  }

  function olaylariKur() {
    const kapali = new Set(D.filtre.kapaliKaynaklar);
    const gruplar = new Map();
    for (const h of D.veri.haberler) {
      if (kapali.has(h.kaynak)) continue;
      if (!gruplar.has(h.grup)) gruplar.set(h.grup, []);
      gruplar.get(h.grup).push(h);
    }
    D.olaylar = [...gruplar].map(([id, haberler]) => olayYap(id, haberler));
    puanlariHesapla();
  }

  // toplayici/bildir.py'deki puanla ile aynı kurallar.
  function puanla(olay) {
    const F = D.derli;
    const degerler = new Map(); // kelime sırası -> ham puanı: başlıkta geçen 3, yalnız özette geçen 1
    agactaAra(F.agac, olay.o, (sira) => degerler.set(sira, 1));
    agactaAra(F.agac, olay.b, (sira) => degerler.set(sira, 3));
    const siralar = [...degerler.keys()].sort((a, b) => a - b);
    const haric = siralar.find((sira) => sira < F.haric.length && degerler.get(sira) === 3);
    if (haric !== undefined) return { haric: F.haric[haric].ham, puan: 0, etiketler: [] };
    const etiketler = [];
    let son;
    for (const sira of siralar) {
      const { kel, kat } = F.sozler[sira];
      if (!kat) continue; // Yalnız özette geçen hariç kelime puanı etkilemez
      if (!son || son.kat !== kat) etiketler.push((son = { kat, ham: 0, bulunan: [] }));
      son.ham += degerler.get(sira);
      son.bulunan.push(kel.ham);
    }
    let puan = 0;
    for (const e of etiketler) puan += (e.p = Math.min(e.ham, 6) * e.kat.agirlik);
    if (puan > 0) puan += Math.min(olay.kaynaklar.size - 1, 3) * 3;
    etiketler.sort((a, b) => b.p - a.p);
    return { haric: null, puan, etiketler };
  }

  function puanlariHesapla() {
    for (const olay of D.olaylar) olay.p = puanla(olay);
  }

  const okunduMu = (olay) => olay.haberler.some((h) => D.okunan.has(h.id));
  const yeniMi = (olay) => D.oncekiZiyaret != null && olay.ilk > D.oncekiZiyaret && !okunduMu(olay);

  function kayitliOlaylar() {
    return [...D.kayitli.values()]
      .sort((a, b) => b.kayit - a.kayit)
      .map((kayit) => {
        const olay = olayYap(kayit.id, kayit.haberler);
        olay.p = puanla(olay);
        return olay;
      });
  }

  function sekmeyeUyar(olay, sekme) {
    if (olay.p.haric) return false;
    if (sekme === "onemli") return olay.p.puan >= D.derli.esik;
    if (sekme === "ilgili") return olay.p.puan > 0;
    return true;
  }

  function sekmeOlaylari(sekme) {
    if (sekme === "kayitli") return kayitliOlaylar();
    let liste = D.olaylar.filter((o) => sekmeyeUyar(o, sekme));
    if (D.gorunum.okunanGizle) liste = liste.filter((o) => !okunduMu(o));
    return liste;
  }

  function gorunurOlaylar() {
    const g = D.gorunum;
    let liste = sekmeOlaylari(g.sekme);
    if (g.kaynak) liste = liste.filter((o) => o.kaynaklar.has(g.kaynak));
    if (g.kategori) liste = liste.filter((o) => o.p.etiketler.some((e) => e.kat.id === g.kategori));
    if (D.arama) {
      const terimler = sadelestir(D.arama).split(" ").filter(Boolean);
      liste = liste.filter((o) => terimler.every((t) => o.b.includes(" " + t) || o.o.includes(" " + t)));
    }
    if (g.sekme !== "kayitli") {
      liste.sort(g.sira === "onem" ? (a, b) => b.p.puan - a.p.puan || b.tarih - a.tarih : (a, b) => b.tarih - a.tarih);
    }
    return liste;
  }

  // ---------------------------------------------------------------- çizim

  const kaynakAdi = (id) => (D.veri && D.veri.kaynaklar[id] ? D.veri.kaynaklar[id].ad : id);
  const kaynakDili = (id) => (D.veri && D.veri.kaynaklar[id] && D.veri.kaynaklar[id].dil) || "tr";

  function favicon(id) {
    const kaynak = D.veri && D.veri.kaynaklar[id];
    if (!kaynak || !kaynak.site) return "";
    try {
      const alan = new URL(kaynak.site).hostname;
      return `<img class="favicon" src="https://www.google.com/s2/favicons?domain=${k(alan)}&amp;sz=64" alt="" loading="lazy">`;
    } catch (e) {
      return "";
    }
  }

  // Bazı kaynaklar (ör. T24) fotoğraf adresini "http" yazıyor; https sayfada tarayıcı uyarı vermesin.
  const gorselHtml = (url) =>
    `<img src="${k(guvenliLink(url).replace(/^http:\/\//i, "https://"))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;

  function kategoriEtiketleri(p, adet) {
    return p.etiketler.slice(0, adet).map((e) =>
      `<span class="kat" style="--renk:${k(e.kat.renk)}" title="Eşleşen: ${k(e.bulunan.join(", "))} · ${e.p} puan">${k(e.kat.ad)}</span>`).join("");
  }

  // Olaydaki bir haberle eşleşen doğrulama yazıları: [yazı, eşleşen ilk haber].
  function teyitEslesmeleri(olay) {
    const bulunan = new Map();
    for (const h of olay.haberler) for (const y of D.teyit.get(h.id) || []) if (!bulunan.has(y)) bulunan.set(y, h);
    return [...bulunan];
  }

  // Etiket habere değil iddiaya aittir; bu yüzden yanında incelenen iddianın kendisi de yazılır.
  function teyitHtml(olay) {
    const liste = teyitEslesmeleri(olay).slice(0, 3);
    if (!liste.length) return "";
    const satirlar = liste.map(([y, h]) => `<li><span class="rozet teyit teyit-${k(y.k || "etiketsiz")}">${k(y.site)}: ${k(y.h)}</span><a href="${k(guvenliLink(y.l))}" target="_blank" rel="noopener noreferrer">İncelenen iddia: ${k(y.b)}</a>${h === olay.ana ? "" : `<small>Eşleşen başlık (${k(kaynakAdi(h.kaynak))}): ${k(h.baslik)}</small>`}</li>`);
    return `<ul class="kart-teyit" aria-label="Doğrulama yazısı">${satirlar.join("")}<li><small>Otomatik eşleştirme. Etiket iddiaya aittir; haberin iddiayı nasıl sunduğu denetlenmez. <a href="metodoloji.html#teyit">Yöntem</a></small></li></ul>`;
  }

  function kartHtml(olay) {
    const { ana, p } = olay;
    const okundu = okunduMu(olay);
    const onemli = p.puan >= D.derli.esik;
    const kayitli = D.kayitli.has(olay.id);
    const link = k(guvenliLink(ana.link));
    const dil = kaynakDili(ana.kaynak);
    const ceviri = dil !== "tr" && D.cevrili.has(olay.id) ? D.ceviriler.get(olay.id) : null;
    const baslik = ceviri ? ceviri.baslik : ana.baslik;
    const ozet = ceviri ? ceviri.ozet : olay.ozet;

    const ust = [];
    if (onemli) ust.push(`<span class="rozet onem" title="Önem puanı ${p.puan} (eşik ${D.derli.esik})">${p.puan >= D.derli.esik * 2 ? "★★" : "★"} Önemli</span>`);
    if (yeniMi(olay)) ust.push('<span class="rozet yeni">Yeni</span>');
    if (olay.kose) ust.push('<span class="rozet kose">Köşe yazısı</span>');
    ust.push(kategoriEtiketleri(p, 2));

    // Haberin eski başlıkları; yalnız büyük/küçük harf, noktalama ya da "son dakika" etiketi farklıysa işaret çıkmaz.
    const eskiBasliklar = (h) => {
      const yalin = (b) => sadelestir(b).replace(/^son dakika( haber(i|leri))? /, "");
      return (h.onceki_basliklar || []).some((b) => yalin(b) !== yalin(h.baslik)) ? h.onceki_basliklar : null;
    };
    const eskiIpucu = (liste) => k(`Önceki başlık${liste.length > 1 ? "lar (eskiden yeniye)" : ""}:\n${liste.join("\n")}`);
    const anaEski = eskiBasliklar(ana);
    // Üzerine gelince ipucu görünür; dokunmatik ekranda basınca liste açılır.
    const degisti = anaEski
      ? `<details class="baslik-degisti"><summary title="${eskiIpucu(anaEski)}">Başlık değişti</summary><div><b>Önceki başlık${anaEski.length > 1 ? "lar (eskiden yeniye)" : ""}</b><ul>${anaEski.map((b) => `<li>${k(b)}</li>`).join("")}</ul><a href="analiz.html#baslik">Bütün başlık değişiklikleri</a> · <a href="metodoloji.html#baslik">Yöntem</a></div></details>`
      : "";

    const digerSayi = olay.haberler.length - 1;
    const digerleri = digerSayi > 0
      ? `<ul class="diger-kaynaklar" hidden>${olay.haberler.map((h) => {
        const eski = eskiBasliklar(h);
        return `
          <li><b>${favicon(h.kaynak)}${k(kaynakAdi(h.kaynak))}</b><a href="${k(guvenliLink(h.link))}" target="_blank" rel="noopener noreferrer" data-oku>${k(h.baslik)}</a>${eski ? `<span class="degisti-isaret" title="${eskiIpucu(eski)}">başlık değişti</span>` : ""}<time>${k(saatBicim.format(Date.parse(h.tarih)))}</time></li>`;
      }).join("")}
        </ul>`
      : "";
    const kaynakDugmesi = digerSayi > 0
      ? `<button class="kaynak-sayisi" type="button" data-eylem="kaynaklar" aria-expanded="false"><span class="favicon-yigin">${[...olay.kaynaklar].slice(0, 3).map(favicon).join("")}</span>${olay.kaynaklar.size > 1 ? `${olay.kaynaklar.size} kaynakta` : `${olay.haberler.length} haber`}</button>`
      : "";
    const ceviriDugmesi = dil !== "tr"
      ? `<button class="dil-dugme" type="button" data-eylem="cevir" aria-pressed="${!!ceviri}" aria-label="Türkçe çeviri" title="${ceviri ? "Orijinal metni göster" : "Türkçeye çevir"}"><span>${k(dil.toUpperCase())}</span><span>TR</span></button>`
      : "";

    const yazar = ana.yazar && olay.kose ? `<span class="ayrac"></span><span>${k(ana.yazar)}</span>` : "";
    return `
      <article class="kart${okundu ? " okundu" : ""}${olay.gorsel ? "" : " gorselsiz"}" data-id="${k(olay.id)}">
        <div class="kart-metin"${dil !== "tr" ? ` lang="${k(ceviri ? "tr" : dil)}"` : ""}>
          <div class="ust-baslik">${ust.join("")}</div>
          <h2 class="kart-baslik"><a href="${link}" target="_blank" rel="noopener noreferrer" data-oku>${k(baslik)}</a></h2>
          ${ozet ? `<p class="kart-ozet">${k(ozet)}</p>` : ""}
          ${teyitHtml(olay)}
        </div>
        ${olay.gorsel ? `<a class="kart-gorsel" href="${link}" target="_blank" rel="noopener noreferrer" data-oku tabindex="-1" aria-hidden="true">${gorselHtml(olay.gorsel)}</a>` : ""}
        <div class="kart-alt">
          <span class="kaynak-imza">${favicon(ana.kaynak)}${k(kaynakAdi(ana.kaynak))}</span>${yazar}
          <span class="ayrac"></span>
          <time datetime="${k(ana.tarih)}" title="${k(tamBicim.format(olay.tarih))}">${k(goreliZaman(olay.tarih))}</time>
          ${degisti}
          ${kaynakDugmesi}
          ${ceviriDugmesi}
          <span class="kart-eylem">
            <button class="ikon-dugme" type="button" data-eylem="kaydet" aria-pressed="${kayitli}" aria-label="Sonra okumak için kaydet" title="${kayitli ? "Kayıtlardan çıkar" : "Sonra okumak için kaydet"}">${kayitli ? IKON.yerImiDolu : IKON.yerImi}</button>
            <button class="ikon-dugme" type="button" data-eylem="okundu" aria-pressed="${okundu}" aria-label="Okundu" title="${okundu ? "Okunmadı yap" : "Okundu işaretle"}">${okundu ? IKON.geri : IKON.tik}</button>
          </span>
        </div>
        ${digerleri}
      </article>`;
  }

  function mansetKartHtml(olay) {
    const { ana, p } = olay;
    const ilkEtiket = p.etiketler[0];
    const etiketler = [];
    if (p.puan >= D.derli.esik) etiketler.push('<span class="manset-etiket">Önemli</span>');
    if (ilkEtiket) etiketler.push(`<span class="manset-etiket" style="--renk:${k(ilkEtiket.kat.renk)}">${k(ilkEtiket.kat.ad)}</span>`);
    return `
      <a class="manset-kart" href="${k(guvenliLink(ana.link))}" target="_blank" rel="noopener noreferrer" data-id="${k(olay.id)}">
        ${gorselHtml(olay.gorsel)}
        <div class="manset-icerik">
          ${etiketler.length ? `<div class="manset-ust">${etiketler.join("")}</div>` : ""}
          <h2 class="manset-baslik">${k(ana.baslik)}</h2>
          <div class="manset-alt">${favicon(ana.kaynak)}<span>${k(kaynakAdi(ana.kaynak))}</span><span>·</span><span>${k(goreliZaman(olay.tarih))}</span>${olay.kaynaklar.size > 1 ? `<span>·</span><span>${olay.kaynaklar.size} kaynakta</span>` : ""}</div>
        </div>
      </a>`;
  }

  // Listenin en yeni haberleri arasından fotoğraflı en önemli üçü manşete çıkar.
  // Türkçe olmayan haberler manşete çıkmaz; listede kalıp çeviri düğmesiyle okunurlar. Doğrulama yazısıyla eşleşen
  // olay da listede kalır; etiket ancak incelenen iddiayla birlikte gösterilir.
  function mansetSec(liste) {
    if (D.gorunum.sekme === "kayitli" || D.arama) return [];
    const adaylar = liste.slice(0, 40).filter((o) => o.gorsel && !okunduMu(o) && o.p.puan > 0 && kaynakDili(o.ana.kaynak) === "tr" && !teyitEslesmeleri(o).length)
      .sort((a, b) => b.p.puan - a.p.puan || b.tarih - a.tarih)
      .slice(0, 3);
    return adaylar.length === 3 ? adaylar : [];
  }

  function bosMesaj() {
    const g = D.gorunum;
    if (D.arama || g.kaynak || g.kategori) return ["Eşleşen haber yok", "Aramayı ya da seçili süzgeçleri değiştirmeyi deneyin."];
    if (g.sekme === "kayitli") return ["Henüz kaydedilen haber yok", "Bir haberin yer imi düğmesine basınca burada saklanır; kaynak listeden düşse bile kaybolmaz."];
    if (g.okunanGizle && D.olaylar.some((o) => sekmeyeUyar(o, g.sekme) && okunduMu(o))) {
      return ["Hepsini okudunuz", "Yeni haberler geldikçe burada görünecek. Okunanları görmek için “Okunanları gizle”yi kapatın."];
    }
    if (g.sekme === "onemli") return ["Şu an önemli haber yok", "Ayarlar'dan önem eşiğini düşürebilir ya da İlgili sekmesine bakabilirsiniz."];
    return ["Haber bulunamadı", ""];
  }

  let gorunurCache = [];

  function listeyiCiz() {
    gorunurCache = gorunurOlaylar();
    const manset = mansetSec(gorunurCache);
    const mansetKutu = $("#manset");
    mansetKutu.hidden = !manset.length;
    mansetKutu.innerHTML = manset.map(mansetKartHtml).join("");

    const mansetteki = new Set(manset.map((o) => o.id));
    const kalanlar = gorunurCache.filter((o) => !mansetteki.has(o.id));
    const liste = $("#liste");
    if (!gorunurCache.length) {
      const [baslik, metin] = bosMesaj();
      liste.innerHTML = `<p class="bos"><b>${k(baslik)}</b>${k(metin)}</p>`;
    } else {
      liste.innerHTML = kalanlar.slice(0, D.gosterilen).map(kartHtml).join("");
    }
    const kalan = kalanlar.length - D.gosterilen;
    const daha = $("#dahaFazla");
    daha.hidden = kalan <= 0;
    daha.textContent = `Daha fazla göster (${kalan} haber daha)`;
    $("#hepsiOkundu").setAttribute("aria-disabled", String(!gorunurCache.length || D.gorunum.sekme === "kayitli"));
    // Ekran okuyucuya bütün liste değil, yalnız kaç olay listelendiği duyurulur.
    if (D.veri) $("#listeDurumu").textContent = gorunurCache.length ? `${gorunurCache.length} haber listeleniyor` : bosMesaj()[0];
    sayilariCiz();
  }

  function sayilariCiz() {
    for (const dugme of document.querySelectorAll("#sekmeler button")) {
      const sekme = dugme.dataset.sekme;
      const secili = sekme === D.gorunum.sekme;
      dugme.setAttribute("aria-selected", String(secili));
      dugme.tabIndex = secili ? 0 : -1; // Sekmeler arasında ok tuşlarıyla geçilir
      if (secili) $("#liste").setAttribute("aria-labelledby", dugme.id);
      $(".sayi", dugme).textContent = D.veri || sekme === "kayitli" ? sekmeOlaylari(sekme).length : "";
    }
    ciplerCiz();
  }

  function ciplerCiz() {
    const kenar = $(".kenar");
    kenar.hidden = D.gorunum.sekme === "kayitli" || !D.veri;
    if (kenar.hidden) return;
    const temel = sekmeOlaylari(D.gorunum.sekme);

    const kategoriler = D.derli.kategoriler.map((kat) => {
      const adet = temel.filter((o) => o.p.etiketler.some((e) => e.kat.id === kat.id)).length;
      return `<button class="cip" type="button" data-kategori="${k(kat.id)}" aria-pressed="${D.gorunum.kategori === kat.id}" style="--renk:${k(kat.renk)}"><span class="nokta"></span><span class="ad">${k(kat.ad)}</span><span class="sayi">${adet}</span></button>`;
    });
    $("#kategoriCipleri").innerHTML =
      `<button class="cip" type="button" data-kategori="" aria-pressed="${!D.gorunum.kategori}"><span class="nokta"></span><span class="ad">Tüm kategoriler</span><span class="sayi">${temel.length}</span></button>` + kategoriler.join("");

    const kapali = new Set(D.filtre.kapaliKaynaklar);
    const kaynaklar = Object.keys(D.veri.kaynaklar).filter((id) => !kapali.has(id));
    if (!kaynaklar.includes(D.gorunum.kaynak)) D.gorunum.kaynak = "";
    const satirlar = kaynaklar
      .map((id) => ({ id, adet: temel.filter((o) => o.kaynaklar.has(id)).length }))
      .sort((a, b) => b.adet - a.adet)
      .map(({ id, adet }) => `<button class="cip" type="button" data-kaynak-filtre="${k(id)}" aria-pressed="${D.gorunum.kaynak === id}">${favicon(id)}<span class="ad">${k(kaynakAdi(id))}</span><span class="sayi">${adet}</span></button>`);
    $("#kaynakCipleri").innerHTML =
      `<button class="cip" type="button" data-kaynak-filtre="" aria-pressed="${!D.gorunum.kaynak}"><span class="nokta"></span><span class="ad">Tüm kaynaklar</span><span class="sayi">${temel.length}</span></button>` + satirlar.join("");
  }

  function guncellemeCiz() {
    $("#bugun").textContent = bugunBicim.format(new Date());
    const alan = $("#guncelleme");
    if (!D.veri) return;
    const zaman = Date.parse(D.veri.guncelleme);
    const eski = Date.now() - zaman > ESKI_VERI_SAATI * 3600 * 1000;
    alan.classList.toggle("eski", eski);
    alan.textContent = `Güncellendi ${goreliZaman(zaman)}`;
    alan.title = eski
      ? `Veri ${tamBicim.format(zaman)} tarihinden beri güncellenmedi. GitHub Actions çalışıyor mu?`
      : tamBicim.format(zaman);
  }

  function temaCiz() {
    const tema = depo.oku("tema", "");
    const dugme = $("#temaDugme");
    dugme.innerHTML = tema === "dark" ? IKON.ay : tema === "light" ? IKON.gunes : IKON.sistem;
    dugme.title = `Tema: ${tema === "dark" ? "koyu" : tema === "light" ? "açık" : "sistem"}`;
    dugme.setAttribute("aria-label", `${dugme.title}. Temayı değiştir`);
  }

  let tostZamanlayici;
  function tost(mesaj) {
    const kutu = $("#tost");
    kutu.textContent = mesaj;
    kutu.classList.add("gorunur");
    clearTimeout(tostZamanlayici);
    tostZamanlayici = setTimeout(() => kutu.classList.remove("gorunur"), 2600);
  }

  // ---------------------------------------------------------------- veri

  // Kartlardaki doğrulama etiketleri (toplayici/analiz/teyit.py). Etiketi okunamayan yazıya rozet konmaz.
  // Dosya yoksa ya da okunamazsa haberler yine gösterilir.
  async function teyitGetir() {
    try {
      const yanit = await fetch("veri/analiz/teyit.json", { cache: "no-cache", signal: AbortSignal.timeout?.(8000) });
      if (!yanit.ok) return;
      const { siteler, yazilar } = await yanit.json();
      const adlar = new Map(siteler.map((s) => [s.id, s.ad]));
      const harita = new Map();
      for (const y of yazilar) {
        const yazi = { ...y, site: adlar.get(y.s) || y.s };
        for (const id of y.idler || []) harita.set(id, [...(harita.get(id) || []), yazi]);
      }
      D.teyit = harita;
    } catch (hata) { /* eldeki eşleşmelerle devam edilir */ }
  }

  async function haberleriGetir(adres, secenek) {
    const yanit = await fetch(adres, secenek);
    if (!yanit.ok) throw new Error(`HTTP ${yanit.status}`);
    return yanit.json();
  }

  // "no-cache": tarayıcı sunucuya sorar; dosya değişmediyse 304 döner ve megabaytlarca veri yeniden inmez.
  // "beklenen" son.json'daki güncelleme anıdır; ara önbellek eski kopyayı verirse önbellek atlanarak bir daha istenir.
  async function veriGetir(beklenen) {
    const teyit = teyitGetir();
    let veri = await haberleriGetir("veri/haberler.json", { cache: "no-cache" });
    if (beklenen && veri.guncelleme < beklenen) veri = await haberleriGetir(`veri/haberler.json?t=${Date.now()}`, { cache: "no-store" });
    await teyit;
    return veri;
  }

  function veriyiUygula(veri) {
    D.veri = veri;
    D.bekleyenVeri = null;
    $("#yeniBildirim").hidden = true;
    // Artık listede olmayan haberlerin okundu kaydını temizle.
    const idler = new Set(veri.haberler.map((h) => h.id));
    const once = D.okunan.size;
    for (const id of D.okunan) if (!idler.has(id)) D.okunan.delete(id);
    if (D.okunan.size !== once) okunanKaydet();
    olaylariKur();
    guncellemeCiz();
    listeyiCiz();
  }

  async function ilkYukleme() {
    const dugme = $("#yenileDugme");
    dugme.classList.add("donuyor");
    try {
      veriyiUygula(await veriGetir());
    } catch (hata) {
      $("#liste").innerHTML = `<p class="bos"><b>Haberler yüklenemedi</b>${k(hata.message)}. Site yeni kurulduysa toplayıcının ilk kez çalışmasını bekleyin; bilgisayarda deniyorsanız README'deki yerel çalıştırma adımlarına bakın.</p>`;
    } finally {
      dugme.classList.remove("donuyor");
    }
  }

  let sonKontrol = 0;
  async function yeniVeriKontrol(elle) {
    if (!elle && Date.now() - sonKontrol < 60 * 1000) return;
    sonKontrol = Date.now();
    const dugme = $("#yenileDugme");
    dugme.classList.add("donuyor");
    try {
      // Önce küçük son.json'a bak; büyük dosyayı yalnızca veri değiştiyse indir.
      let son = null;
      if (D.veri) {
        son = await fetch(`veri/son.json?t=${Date.now()}`, { cache: "no-store" }).then((y) => (y.ok ? y.json() : null)).catch(() => null);
        if (son && son.guncelleme === D.veri.guncelleme) {
          if (elle) tost("Liste güncel");
          return;
        }
      }
      const veri = await veriGetir(son && son.guncelleme);
      if (!D.veri || veri.guncelleme !== D.veri.guncelleme) {
        yeniHaberleriBildir(veri);
        const eskiIdler = new Set(D.veri ? D.veri.haberler.map((h) => h.id) : []);
        const yeniSayi = veri.haberler.filter((h) => !eskiIdler.has(h.id)).length;
        if (elle || !D.veri) {
          veriyiUygula(veri);
          tost(yeniSayi ? `${yeniSayi} yeni haber eklendi` : "Liste güncel");
        } else if (yeniSayi) {
          // Okurken liste kaymasın; kullanıcı isteyince göster.
          D.bekleyenVeri = veri;
          const bildirim = $("#yeniBildirim");
          bildirim.textContent = `${yeniSayi} yeni haber geldi · Göster`;
          bildirim.hidden = false;
        } else {
          D.veri.guncelleme = veri.guncelleme;
          D.veri.durum = veri.durum;
        }
      } else if (elle) {
        tost("Liste güncel");
      }
      guncellemeCiz();
    } catch (hata) {
      if (elle) tost("Bağlantı hatası, sonra tekrar deneyin");
    } finally {
      dugme.classList.remove("donuyor");
    }
  }

  // ---------------------------------------------------------------- liste eylemleri

  const olayBul = (id) => D.olaylar.find((o) => o.id === id) || kayitliOlaylar().find((o) => o.id === id);

  function okunduYap(olay, deger) {
    for (const h of olay.haberler) deger ? D.okunan.add(h.id) : D.okunan.delete(h.id);
    // Gruba sonradan katılan haberler de okunmuş sayılsın diye canlı veri üzerinden de işaretle.
    const canli = D.olaylar.find((o) => o.id === olay.id);
    if (canli) for (const h of canli.haberler) deger ? D.okunan.add(h.id) : D.okunan.delete(h.id);
    okunanKaydet();
  }

  function kartiYenile(kart, olay) {
    const yeni = document.createElement("div");
    yeni.innerHTML = kartHtml(olay).trim();
    kart.replaceWith(yeni.firstElementChild);
  }

  function kartiKaldir(kart) {
    kart.classList.add("kayboluyor");
    setTimeout(() => { kart.remove(); if (!$("#liste .kart")) listeyiCiz(); else sayilariCiz(); }, 250);
  }

  // Türkçe olmayan kaynakların haberleri karttaki düğmeyle Türkçeye çevrilir. Google Çeviri'nin
  // anahtar istemeyen adresi kullanılır; çeviri tarayıcıda yapılır ve sayfa açık kaldıkça saklanır.
  async function cevir(metinler) {
    const adres = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=tr&dt=t&q=" + encodeURIComponent(metinler.join("\n"));
    const yanit = await fetch(adres);
    if (!yanit.ok) throw new Error(`HTTP ${yanit.status}`);
    const veri = await yanit.json();
    // Çeviri cümle cümle gelir; satır sonları korunduğu için başlık ve özet yeniden ayrılabilir.
    return veri[0].map((parca) => parca[0]).join("").split("\n").map((satir) => satir.trim());
  }

  async function ceviriDegistir(olay, dugme) {
    if (D.cevrili.has(olay.id)) {
      D.cevrili.delete(olay.id);
    } else {
      if (!D.ceviriler.has(olay.id)) {
        dugme.disabled = true;
        dugme.classList.add("yukleniyor");
        try {
          const [baslik, ...ozet] = await cevir(olay.ozet ? [olay.ana.baslik, olay.ozet] : [olay.ana.baslik]);
          D.ceviriler.set(olay.id, { baslik: baslik || olay.ana.baslik, ozet: ozet.join(" ").trim() || olay.ozet });
        } catch (hata) {
          dugme.disabled = false;
          dugme.classList.remove("yukleniyor");
          tost("Çeviri şu an yapılamadı, biraz sonra tekrar deneyin");
          return;
        }
      }
      D.cevrili.add(olay.id);
    }
    // Çeviri beklenirken liste yeniden çizilmiş olabilir; kartı güncel listede bul.
    const kart = $(`#liste .kart[data-id="${CSS.escape(olay.id)}"]`);
    if (kart) kartiYenile(kart, olay);
  }

  function mansetTiklama(olayNesnesi) {
    const kart = olayNesnesi.target.closest(".manset-kart");
    if (!kart || (olayNesnesi.type === "auxclick" && olayNesnesi.button !== 1)) return;
    const olay = olayBul(kart.dataset.id);
    if (olay && !okunduMu(olay)) { okunduYap(olay, true); sayilariCiz(); }
  }

  function listeTiklama(olayNesnesi) {
    const kart = olayNesnesi.target.closest(".kart");
    if (!kart) return;
    const olay = olayBul(kart.dataset.id);
    if (!olay) return;

    if (olayNesnesi.target.closest("a[data-oku]")) {
      if (olayNesnesi.type === "auxclick" && olayNesnesi.button !== 1) return;
      if (!okunduMu(olay)) {
        okunduYap(olay, true);
        // Haber yeni sekmede açılırken kart yerinde kalsın, sadece soluklaşsın.
        kart.classList.add("okundu");
        sayilariCiz();
      }
      return;
    }
    if (olayNesnesi.type !== "click") return;
    const eylem = olayNesnesi.target.closest("[data-eylem]");
    if (!eylem) return;

    if (eylem.dataset.eylem === "kaynaklar") {
      const liste = $(".diger-kaynaklar", kart);
      liste.hidden = !liste.hidden;
      eylem.setAttribute("aria-expanded", String(!liste.hidden));
    } else if (eylem.dataset.eylem === "cevir") {
      ceviriDegistir(olay, eylem);
    } else if (eylem.dataset.eylem === "okundu") {
      const yeniDeger = !okunduMu(olay);
      okunduYap(olay, yeniDeger);
      if (yeniDeger && D.gorunum.okunanGizle && D.gorunum.sekme !== "kayitli") kartiKaldir(kart);
      else { kartiYenile(kart, olay); sayilariCiz(); }
    } else if (eylem.dataset.eylem === "kaydet") {
      if (D.kayitli.has(olay.id)) {
        D.kayitli.delete(olay.id);
        tost("Kayıtlardan çıkarıldı");
      } else {
        const haberler = olay.haberler.map(({ id, kaynak, baslik, ozet, link, tarih, ilk, tur, yazar, gorsel }) => ({ id, kaynak, baslik, ozet, link, tarih, ilk, tur, yazar, gorsel, grup: olay.id }));
        D.kayitli.set(olay.id, { id: olay.id, kayit: Date.now(), haberler });
        tost("Kaydedildi");
      }
      kayitliKaydet();
      if (D.gorunum.sekme === "kayitli" && !D.kayitli.has(olay.id)) kartiKaldir(kart);
      else { kartiYenile(kart, olay); sayilariCiz(); }
    }
  }

  function gorunumDegisti() {
    D.gosterilen = SAYFA_BOYU;
    gorunumKaydet();
    listeyiCiz();
    window.scrollTo({ top: 0 });
  }

  // ---------------------------------------------------------------- ayarlar

  function depoBilgisi() {
    const host = location.hostname;
    // Yerelde denerken: localStorage'a newsesf.gelistirmeDeposu = {"sahip": "...", "ad": "..."} yazılabilir.
    if (!host.endsWith(".github.io")) return depo.oku("gelistirmeDeposu", null);
    const ilk = location.pathname.split("/").filter(Boolean)[0];
    return { sahip: host.split(".")[0], ad: ilk && !ilk.includes(".") ? ilk : host };
  }

  function depoAdresi() {
    const repo = depoBilgisi();
    return repo ? `https://github.com/${repo.sahip}/${repo.ad}` : null;
  }

  function kategoriDuzenleyiciCiz() {
    const kutu = $("#kategoriDuzenleyici");
    kutu.innerHTML = D.filtre.kategoriler.map((kat, i) => `
      <div class="kat-duzen${kat.aktif === false ? " kapali" : ""}" data-i="${i}">
        <div class="kat-satir">
          <input type="color" data-alan="renk" value="${k(kat.renk)}" aria-label="Renk">
          <input type="text" class="kat-ad" data-alan="ad" value="${k(kat.ad)}" aria-label="Kategori adı">
          <select data-alan="agirlik" aria-label="Ağırlık">
            ${[1, 2, 3, 4, 5].map((a) => `<option value="${a}"${Number(kat.agirlik) === a ? " selected" : ""}>Ağırlık ${a}${["", " · düşük", "", " · normal", "", " · çok yüksek"][a]}</option>`).join("")}
          </select>
          <label class="anahtar"><input type="checkbox" data-alan="aktif"${kat.aktif !== false ? " checked" : ""}> Açık</label>
          <button class="metin-dugme tehlike" type="button" data-sil="${i}">Sil</button>
        </div>
        <label>Kelimeler (virgülle ayırın)
          <textarea rows="3" data-alan="kelimeler" spellcheck="false">${k(kat.kelimeler.join(", "))}</textarea>
        </label>
        <p class="kat-bilgi" data-bilgi="${k(kat.id)}"></p>
      </div>`).join("");
    ayarBilgileriniCiz();
  }

  function ayarBilgileriniCiz() {
    for (const kat of D.filtre.kategoriler) {
      const alan = document.querySelector(`[data-bilgi="${CSS.escape(kat.id)}"]`);
      if (!alan) continue;
      if (kat.aktif === false) { alan.textContent = "Kapalı: bu kategori puana katılmıyor."; continue; }
      const adet = D.olaylar.filter((o) => o.p.etiketler.some((e) => e.kat.id === kat.id)).length;
      alan.textContent = `${kat.kelimeler.length} kelime · şu an ${adet} haberle eşleşiyor`;
    }
    const esik = D.derli.esik;
    $("#esik").value = esik;
    $("#esikDeger").textContent = esik;
    const onemli = D.olaylar.filter((o) => !o.p.haric && o.p.puan >= esik).length;
    $("#esikBilgi").textContent = `Şu an ${onemli} haber önemli sayılıyor (toplam ${D.olaylar.length} haber).`;
    const haric = D.olaylar.filter((o) => o.p.haric).length;
    $("#haricBilgi").textContent = `Bu kurallar şu an ${haric} haberi gizliyor.`;
  }

  function kaynakListesiCiz() {
    const kutu = $("#kaynakListesi");
    if (!D.veri) { kutu.innerHTML = '<p class="aciklama">Veri yüklenince kaynaklar burada listelenir.</p>'; return; }
    const kapali = new Set(D.filtre.kapaliKaynaklar);
    kutu.innerHTML = Object.entries(D.veri.kaynaklar).map(([id, kay]) => {
      const durum = (D.veri.durum || {})[id];
      let durumHtml = "";
      if (durum) {
        durumHtml = durum.basarili
          ? `<span class="kaynak-durum" title="${k(durum.hata || "Sorunsuz okundu")}">${durum.hata ? "⚠ " : "✓ "}${durum.adet} haber</span>`
          : `<span class="kaynak-durum hata" title="${k(durum.hata || "")}">✗ okunamadı</span>`;
      }
      return `<div class="kaynak-satir">
          <label class="anahtar"><input type="checkbox" data-kaynak="${k(id)}"${kapali.has(id) ? "" : " checked"}> ${k(kay.ad)}</label>
          ${durumHtml}
        </div>`;
    }).join("");
  }

  function yeniKaynakJsonCiz() {
    const ad = $("#yeniKaynakAd").value.trim() || "Kaynak adı";
    const rss = $("#yeniKaynakRss").value.trim() || "https://www.ornek.com/rss";
    let site = "";
    try { site = new URL(rss).origin; } catch (e) { site = "https://www.ornek.com"; }
    const id = sadelestir(ad).replace(/ /g, "-") || "yeni-kaynak";
    const json = JSON.stringify({ id, ad, site, sahiplik: $("#yeniKaynakSahiplik").value, kapsam: $("#yeniKaynakKapsam").value, rss: [rss] }, null, 2);
    $("#yeniKaynakJson").textContent = json.replace(/^/gm, "    ") + ",";
    const repo = depoAdresi();
    const link = $("#githubDuzenle");
    if (repo) {
      link.href = `${repo}/edit/main/kaynaklar.json`;
      link.removeAttribute("aria-disabled");
    } else {
      link.removeAttribute("href");
      link.setAttribute("aria-disabled", "true");
      link.title = "Site GitHub Pages'te yayınlanınca bu düğme çalışır.";
    }
  }

  function ayarlariAc() {
    kategoriDuzenleyiciCiz();
    $("#haricKelimeler").value = D.filtre.haric.join(", ");
    kaynakListesiCiz();
    yeniKaynakJsonCiz();
    bildirimAyarlariCiz();
    $("#ayarlar").showModal();
  }

  function filtreDegisti({ kaynaklar = false } = {}) {
    filtreDerle();
    filtreKaydet();
    if (D.veri) {
      if (kaynaklar) olaylariKur(); else puanlariHesapla();
    }
    if (D.gorunum.kategori && !D.derli.kategoriler.some((kat) => kat.id === D.gorunum.kategori)) D.gorunum.kategori = "";
    ayarBilgileriniCiz();
    if ($("#ayarlar").open) pushAlaniCiz();
    D.gosterilen = SAYFA_BOYU;
    listeyiCiz();
  }

  let yazmaZamanlayici;
  function kategoriAlaniDegisti(hedef) {
    const kutu = hedef.closest(".kat-duzen");
    if (!kutu || !hedef.dataset.alan) return;
    const kat = D.filtre.kategoriler[Number(kutu.dataset.i)];
    const alan = hedef.dataset.alan;
    if (alan === "aktif") { kat.aktif = hedef.checked; kutu.classList.toggle("kapali", !hedef.checked); }
    else if (alan === "agirlik") kat.agirlik = Number(hedef.value);
    else if (alan === "kelimeler") kat.kelimeler = kelimeListesi(hedef.value);
    else kat[alan] = hedef.value;
    clearTimeout(yazmaZamanlayici);
    yazmaZamanlayici = setTimeout(() => filtreDegisti(), alan === "kelimeler" || alan === "ad" ? 400 : 100);
  }

  function disaAktar() {
    const icerik = { uygulama: "NewsESF", surum: 1, tarih: new Date().toISOString(), filtreler: D.filtre, kayitli: [...D.kayitli], okunan: [...D.okunan] };
    const blob = new Blob([JSON.stringify(icerik, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `newsesf-ayarlar-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function iceAktar(dosya) {
    try {
      const icerik = JSON.parse(await dosya.text());
      const filtre = icerik.filtreler || icerik;
      if (!Array.isArray(filtre.kategoriler)) throw new Error("geçersiz dosya");
      filtreGuncelle(filtre);
      D.filtre = filtre;
      if (Array.isArray(icerik.kayitli)) { D.kayitli = new Map([...D.kayitli, ...icerik.kayitli]); kayitliKaydet(); }
      if (Array.isArray(icerik.okunan)) { for (const id of icerik.okunan) D.okunan.add(id); okunanKaydet(); }
      depo.yaz("filtreler", D.filtre);
      filtreDerle();
      filtreDegisti({ kaynaklar: true });
      ayarlariAc();
      tost("Ayarlar içe aktarıldı");
    } catch (hata) {
      tost("Dosya okunamadı: NewsESF yedeği olduğundan emin olun");
    }
  }

  // ---------------------------------------------------------------- bildirimler
  //
  // İki yol var:
  //  1. Site açıkken (arka planda bile) yeni veri gelince tarayıcı kendisi bildirim gösterir.
  //  2. Push aboneliği varsa, site kapalıyken GitHub Actions (toplayici/bildir.py) gönderir.
  //     Sunucu filtreleri bilmediği için abonelik kodu filtreleri de taşır ve repo'daki
  //     aboneler.txt dosyasına eklenir. Abonelik varken 1. yol devre dışı kalır (çift bildirim olmasın).

  const BILDIRIM_TEK_TEK_SINIRI = 3;
  // GitHub'ın zamanlanmış işi gecikebildiği için taze haberler "eski" sayılıp düşmesin
  // diye sınır bir güne çıkarıldı (toplayici/bildir.py içindeki EN_ESKI ile aynı).
  const BILDIRIM_EN_ESKI = 24 * 3600 * 1000;

  const bildirimDestegi = () => "Notification" in window && "serviceWorker" in navigator;
  const pushDestegi = () => bildirimDestegi() && "PushManager" in window;
  const iosMu = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const uygulamaModu = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  function bildirimeUyar(olay) {
    const kural = D.bildirim;
    if (olay.p.haric || kural.mod === "kapali") return false;
    if (kural.mod === "tum") return true;
    const onemli = olay.p.puan >= D.derli.esik;
    if (kural.mod === "onemli") return onemli;
    return (kural.onemli && onemli)
      || olay.p.etiketler.some((e) => kural.kategoriler.includes(e.kat.id))
      || [...olay.kaynaklar].some((id) => kural.kaynaklar.includes(id));
  }

  // toplayici/bildir.py içindeki bildirim_yukleri() ile aynı biçim.
  function bildirimYukleri(olaylar) {
    if (olaylar.length > BILDIRIM_TEK_TEK_SINIRI) {
      return [{
        baslik: `NewsESF: ${olaylar.length} yeni haber`,
        govde: olaylar.slice(0, 3).map((o) => `• ${o.ana.baslik}`).join("\n"),
        url: location.href.split(/[?#]/)[0],
        etiket: "newsesf-ozet",
      }];
    }
    return olaylar.map((o) => {
      const alt = [kaynakAdi(o.ana.kaynak)];
      if (o.p.etiketler[0]) alt.push(o.p.etiketler[0].kat.ad);
      if (o.kaynaklar.size > 1) alt.push(`${o.kaynaklar.size} kaynakta`);
      return { baslik: o.ana.baslik, govde: alt.join(" · "), url: o.ana.link, etiket: o.id, gorsel: o.gorsel };
    });
  }

  async function bildirimGoster(yuk) {
    const secenekler = { body: yuk.govde, icon: "simge-192.png", badge: "simge-192.png", tag: yuk.etiket, data: { url: yuk.url } };
    if (yuk.gorsel) secenekler.image = yuk.gorsel;
    const kayit = await navigator.serviceWorker.getRegistration().catch(() => null);
    if (kayit) return kayit.showNotification(yuk.baslik, secenekler);
    const bildirim = new Notification(yuk.baslik, secenekler);
    bildirim.onclick = () => { window.open(yuk.url, "_blank", "noopener"); bildirim.close(); };
  }

  let bildirimSiniri = 0;

  // Yeni gelen veride ilk kez görülen olaylardan kurala uyanlar için bildirim göster.
  function yeniHaberleriBildir(yeniVeri) {
    if (!D.veri) return;
    // Liste henüz yenilenmemişken (bekleyen veri) ikinci bir güncelleme gelirse aynı haberler tekrar bildirilmesin.
    const oncekiGuncelleme = Math.max(Date.parse(D.veri.guncelleme), bildirimSiniri);
    bildirimSiniri = Math.max(bildirimSiniri, Date.parse(yeniVeri.guncelleme));
    if (D.pushAbonelik || D.bildirim.mod === "kapali") return;
    if (!bildirimDestegi() || Notification.permission !== "granted") return;
    const kapali = new Set(D.filtre.kapaliKaynaklar);
    const gruplar = new Map();
    for (const h of yeniVeri.haberler) {
      if (kapali.has(h.kaynak)) continue;
      if (!gruplar.has(h.grup)) gruplar.set(h.grup, []);
      gruplar.get(h.grup).push(h);
    }
    const sinir = Date.now() - BILDIRIM_EN_ESKI;
    const eslesenler = [];
    for (const [id, haberler] of gruplar) {
      const olay = olayYap(id, haberler);
      if (olay.ilk <= oncekiGuncelleme || olay.tarih < sinir || okunduMu(olay)) continue;
      olay.p = puanla(olay);
      if (bildirimeUyar(olay)) eslesenler.push(olay);
    }
    eslesenler.sort((a, b) => b.p.puan - a.p.puan);
    for (const yuk of bildirimYukleri(eslesenler)) bildirimGoster(yuk).catch(() => {});
  }

  function base64UrlDiziye(metin) {
    const ham = atob((metin + "=".repeat((4 - (metin.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(ham, (c) => c.charCodeAt(0));
  }

  function bildirimKurali() {
    const { mod, onemli, kategoriler, kaynaklar } = D.bildirim;
    return { mod, onemli, kategoriler, kaynaklar };
  }

  // Sunucunun puanlama için ihtiyaç duyduğu filtreler (yalnızca açık kategoriler).
  function sunucuFiltresi() {
    const f = D.filtre;
    return {
      esik: f.esik,
      haric: f.haric,
      kapaliKaynaklar: f.kapaliKaynaklar,
      kategoriler: f.kategoriler.filter((kat) => kat.aktif !== false)
        .map(({ id, ad, agirlik, kelimeler }) => ({ id, ad, agirlik, kelimeler })),
    };
  }

  const abonelikOzeti = () => JSON.stringify([D.pushAbonelik && D.pushAbonelik.endpoint, bildirimKurali(), sunucuFiltresi(), D.pushAd]);

  // Kod, "NEWSESF1." + base64url(JSON) biçimindedir. Düz JSON'un içinde web adresi geçtiği için
  // iPhone'un paylaşma menüsü ve mesajlaşma uygulamaları metnin tamamı yerine yalnızca linki gönderebiliyor.
  const KOD_ONEKI = "NEWSESF1.";

  function abonelikKodu() {
    const json = JSON.stringify({
      ad: D.pushAd || "Adsız cihaz",
      tarih: new Date().toISOString().slice(0, 10),
      abonelik: D.pushAbonelik.toJSON(),
      kural: bildirimKurali(),
      filtre: sunucuFiltresi(),
    });
    let ikili = "";
    for (const bayt of new TextEncoder().encode(json)) ikili += String.fromCharCode(bayt);
    return KOD_ONEKI + btoa(ikili).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // aboneler.txt satırını çözer: yeni biçim (NEWSESF1.…) ya da eski düz JSON. Geçersizse hata fırlatır.
  function abonelikKodunuCoz(satir) {
    let json = satir;
    if (satir.startsWith(KOD_ONEKI)) {
      const ikili = atob(satir.slice(KOD_ONEKI.length).replace(/-/g, "+").replace(/_/g, "/"));
      json = new TextDecoder().decode(Uint8Array.from(ikili, (c) => c.charCodeAt(0)));
    }
    const abone = JSON.parse(json);
    if (!abone.abonelik || !abone.abonelik.endpoint || !abone.abonelik.keys) throw new Error("eksik abonelik");
    return abone;
  }

  function bildirimKaydet() {
    depo.yaz("bildirim", D.bildirim);
    pushAlaniCiz();
    zilCiz();
  }

  function zilCiz() {
    const acik = D.bildirim.mod !== "kapali";
    const dugme = $("#zilDugme");
    dugme.innerHTML = acik ? IKON.zilAcik : IKON.zil;
    dugme.title = acik ? "Bildirimler açık" : "Bildirimler";
  }

  function bildirimAyarlariCiz() {
    const kural = D.bildirim;
    for (const radyo of document.querySelectorAll('input[name="bildirimModu"]')) radyo.checked = radyo.value === kural.mod;
    $("#bildirimSecili").hidden = kural.mod !== "secili";
    $("#bildirimOnemli").checked = !!kural.onemli;
    $("#bildirimKategoriler").innerHTML = D.filtre.kategoriler.filter((kat) => kat.aktif !== false).map((kat) =>
      `<label class="kutucuk" style="--renk:${k(kat.renk)}"><input type="checkbox" data-bildirim-kategori="${k(kat.id)}"${kural.kategoriler.includes(kat.id) ? " checked" : ""}><span class="nokta"></span>${k(kat.ad)}</label>`).join("");
    const kaynaklar = D.veri ? Object.keys(D.veri.kaynaklar) : [];
    $("#bildirimKaynaklar").innerHTML = kaynaklar.length
      ? kaynaklar.map((id) =>
        `<label class="kutucuk"><input type="checkbox" data-bildirim-kaynak="${k(id)}"${kural.kaynaklar.includes(id) ? " checked" : ""}>${favicon(id)}${k(kaynakAdi(id))}</label>`).join("")
      : '<span class="aciklama">Veri yüklenince kaynaklar burada listelenir.</span>';
    izinAlaniCiz();
    pushAlaniCiz();
    ozelAlanCiz();
  }

  function izinAlaniCiz() {
    const kutu = $("#bildirimIzin");
    if (!bildirimDestegi()) {
      kutu.innerHTML = iosMu() && !uygulamaModu()
        ? '<p class="durum kapali">iPhone\'da bildirim için siteyi önce ana ekrana eklemelisiniz (aşağıya bakın).</p>'
        : '<p class="durum kapali">Bu tarayıcı bildirimleri desteklemiyor.</p>';
      return;
    }
    const izin = Notification.permission;
    if (izin === "granted") {
      kutu.innerHTML = `<p class="durum acik">Bu cihazda bildirim izni verildi</p>
        <p>${D.pushAbonelik ? "Push aboneliği açık olduğu için bildirimler sunucudan gelir." : "Site açıkken (sekme arka planda olsa bile) yeni haberler için bildirim gelir."}</p>
        <div class="dugme-satiri"><button class="metin-dugme" type="button" data-bildirim-eylem="dene">Deneme bildirimi gönder</button></div>`;
    } else if (izin === "denied") {
      kutu.innerHTML = '<p class="durum kapali">Bildirim izni reddedilmiş</p><p>İzni tarayıcının site ayarlarından (adres çubuğundaki kilit simgesi) yeniden açabilirsiniz.</p>';
    } else {
      kutu.innerHTML = `<p class="durum">Bildirim izni henüz verilmedi</p>
        <div class="dugme-satiri"><button class="metin-dugme birincil" type="button" data-bildirim-eylem="izin">Bildirimlere izin ver</button></div>`;
    }
  }

  function pushAlaniCiz() {
    const kutu = $("#pushAlani");
    if (iosMu() && !uygulamaModu()) {
      kutu.innerHTML = `<p>iPhone'da site kapalıyken bildirim alabilmek için NewsESF'i uygulama gibi kurmanız gerekir (iOS 16.4 ve sonrası):</p>
        <ol>
          <li>Bu sayfayı <b>Safari</b>'de açın.</li>
          <li>Alttaki <b>Paylaş</b> <span class="paylas-simge">⬆</span> düğmesine, ardından <b>Ana Ekrana Ekle</b>'ye dokunun.</li>
          <li>Ana ekrandaki <b>NewsESF</b> simgesinden açıp bu bölüme geri gelin.</li>
        </ol>`;
      return;
    }
    if (!pushDestegi()) {
      kutu.innerHTML = "<p>Bu tarayıcı push bildirimlerini desteklemiyor. Chrome, Edge, Firefox ya da iPhone'da ana ekrana eklenmiş Safari kullanın.</p>";
      return;
    }
    const yalnizOzel = D.bildirim.mod === "kapali"
      ? "<p><b>Haber bildirimleri kapalı:</b> bu cihaz abone olursa yalnızca özel mesajları alır.</p>"
      : "";
    if (!D.pushAbonelik) {
      kutu.innerHTML = `${yalnizOzel}<p>Site kapalıyken de bildirim almak için bu cihaz için bir abonelik kodu oluşturun. Kod, bildirim ayarlarınızı ve filtrelerinizi içerir; GitHub'daki <code>aboneler.txt</code> dosyasına eklendiğinde en geç 30 dakika içinde bildirimler başlar.</p>
        <div class="form-izgara"><label>Bu cihazın adı <input type="text" id="pushAd" placeholder="Örn. Ahmet'in iPhone'u" value="${k(D.pushAd)}"></label></div>
        <div class="dugme-satiri"><button class="metin-dugme birincil" type="button" data-bildirim-eylem="abone">Abonelik kodu oluştur</button></div>`;
      return;
    }
    const kod = abonelikKodu();
    const guncel = depo.oku("pushGonderilen", "") === abonelikOzeti();
    const repo = depoAdresi();
    kutu.innerHTML = `<p class="durum acik">Bu cihaz push bildirimlerine abone</p>${yalnizOzel}
      ${guncel ? "" : `<p class="uyari"><b>Yeni kodu aboneler.txt'ye eklemeniz gerekiyor.</b> Bildirim ayarlarınız ya da filtreleriniz kodu son kopyaladığınızdan beri değişti; sunucu hâlâ eski ayarlarla gönderiyor.</p>`}
      <ol>
        <li>Kodu kopyalayın ya da paylaşın (ör. WhatsApp ile repo sahibine gönderin).</li>
        <li>GitHub'da <code>aboneler.txt</code> dosyasının sonuna <b>yeni bir satır</b> olarak yapıştırıp kaydedin.</li>
        <li>Aynı cihazın eski satırını silmeniz gerekmez; yenisi geçerli olur.</li>
      </ol>
      <details><summary>Kodu göster</summary><pre class="kod">${k(kod)}</pre></details>
      <div class="dugme-satiri">
        <button class="metin-dugme birincil" type="button" data-bildirim-eylem="kopyala">Kodu kopyala</button>
        ${navigator.share ? '<button class="metin-dugme" type="button" data-bildirim-eylem="paylas">Paylaş</button>' : ""}
        ${repo ? `<a class="metin-dugme" href="${k(repo)}/edit/main/aboneler.txt" target="_blank" rel="noopener noreferrer">GitHub'da aboneler.txt'yi aç</a>` : ""}
        <button class="metin-dugme tehlike" type="button" data-bildirim-eylem="birak">Aboneliği kaldır</button>
      </div>`;
  }

  async function bildirimIzniIste() {
    const izin = await Notification.requestPermission();
    if (izin !== "granted") tost("Bildirim izni verilmedi");
    else if (D.bildirim.mod === "kapali") { D.bildirim.mod = "onemli"; bildirimKaydet(); }
    bildirimAyarlariCiz();
    return izin === "granted";
  }

  async function bildirimEylemi(eylem) {
    try {
      if (eylem === "izin") {
        await bildirimIzniIste();
      } else if (eylem === "dene") {
        const ornek = D.olaylar.find((o) => o.p.puan >= D.derli.esik && o.gorsel) || D.olaylar[0];
        await bildirimGoster(ornek
          ? { ...bildirimYukleri([ornek])[0], etiket: "newsesf-deneme" }
          : { baslik: "NewsESF", govde: "Bildirimler çalışıyor", url: location.href, etiket: "newsesf-deneme" });
      } else if (eylem === "abone") {
        D.pushAd = ($("#pushAd") && $("#pushAd").value.trim()) || "";
        depo.yaz("pushAd", D.pushAd);
        if (Notification.permission !== "granted" && !(await bildirimIzniIste())) return;
        const kayit = await navigator.serviceWorker.ready;
        D.pushAbonelik = await kayit.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlDiziye(VAPID_GENEL_ANAHTAR) });
        bildirimAyarlariCiz();
        tost("Abonelik oluşturuldu; şimdi kodu aboneler.txt'ye ekleyin");
      } else if (eylem === "kopyala") {
        await navigator.clipboard.writeText(abonelikKodu());
        depo.yaz("pushGonderilen", abonelikOzeti());
        pushAlaniCiz();
        tost("Kod kopyalandı");
      } else if (eylem === "paylas") {
        await navigator.share({ title: "NewsESF abonelik kodu", text: abonelikKodu() });
        depo.yaz("pushGonderilen", abonelikOzeti());
        pushAlaniCiz();
      } else if (eylem === "birak") {
        if (!confirm("Bu cihazın push aboneliği kaldırılsın mı? aboneler.txt'deki satırını da silmeyi unutmayın.")) return;
        await D.pushAbonelik.unsubscribe();
        D.pushAbonelik = null;
        depo.yaz("pushGonderilen", "");
        bildirimAyarlariCiz();
        tost("Abonelik kaldırıldı");
      }
    } catch (hata) {
      if (hata && hata.name === "AbortError") return; // paylaşım penceresi kapatıldı
      tost(`İşlem tamamlanamadı: ${hata && hata.message ? hata.message : hata}`);
    }
  }

  async function servisCalisaniKur() {
    if (!("serviceWorker" in navigator)) return;
    try {
      const kayit = await navigator.serviceWorker.register("sw.js");
      if ("PushManager" in window) D.pushAbonelik = await kayit.pushManager.getSubscription();
    } catch (hata) {
      // file:// ya da desteklenmeyen ortam; bildirimler olmadan devam et.
    }
    if ($("#ayarlar").open) bildirimAyarlariCiz();
  }

  // ---------------------------------------------------------------- özel mesaj
  //
  // Repo sahibinin GitHub erişim anahtarı (yalnızca bu repo, Actions yazma izni) girildiğinde açılır.
  // Mesaj, .github/workflows/ozel-mesaj.yml iş akışını tetikler; iş akışı yalnızca seçilen cihazlara gönderir.
  // Anahtar sadece bu tarayıcıda saklanır; sitenin kodunda sır yoktur.

  async function githubIstek(yol, { yontem = "GET", govde, ham = false } = {}) {
    const repo = depoBilgisi();
    if (!repo) throw new Error("Bu alan yalnızca GitHub Pages'te yayınlanan sitede çalışır");
    const yanit = await fetch(`https://api.github.com/repos/${repo.sahip}/${repo.ad}${yol}`, {
      method: yontem,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${D.ozelAnahtar}`,
        Accept: ham ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(govde ? { "Content-Type": "application/json" } : {}),
      },
      body: govde ? JSON.stringify(govde) : undefined,
    });
    if (!yanit.ok) throw new Error(`GitHub yanıtı: ${yanit.status}`);
    return yanit;
  }

  // aboneler.txt'deki cihaz adları (aynı cihazın sonraki satırı öncekinin yerine geçer).
  async function aboneAdlariniGetir() {
    const metin = await (await githubIstek("/contents/aboneler.txt", { ham: true })).text();
    const cihazlar = new Map();
    const bozuklar = [];
    metin.split("\n").forEach((ham, i) => {
      const satir = ham.trim();
      if (!satir || satir.startsWith("#")) return;
      try {
        const abone = abonelikKodunuCoz(satir);
        cihazlar.set(abone.abonelik.endpoint, abone.ad || "Adsız cihaz");
      } catch (e) {
        bozuklar.push(i + 1);
      }
    });
    return { adlar: [...new Set(cihazlar.values())], bozuklar };
  }

  function ozelAlanCiz() {
    const kutu = $("#ozelAlan");
    if (!D.ozelAnahtar) {
      kutu.innerHTML = `<div class="ozel-kilit">
          <input type="password" id="ozelAnahtarGir" placeholder="privateKey" autocomplete="off" spellcheck="false" aria-label="privateKey">
          <button class="metin-dugme" type="button" data-ozel="ac">Aç</button>
        </div>`;
      return;
    }
    const secili = new Set(depo.oku("ozelAlicilar", []));
    kutu.innerHTML = `<p class="durum acik">Özel mesaj</p>
      <p class="alt-baslik">Alıcı</p>
      <div class="kutucuklar" id="ozelAlicilar"><span class="aciklama">Cihazlar yükleniyor…</span></div>
      <div class="ozel-form">
        <label>Başlık <input type="text" id="ozelBaslik" maxlength="150" autocomplete="off"></label>
        <label>Mesaj <textarea id="ozelMesaj" rows="3" maxlength="1000"></textarea></label>
      </div>
      <div class="dugme-satiri">
        <button class="metin-dugme birincil" type="button" data-ozel="gonder">Bildirim gönder</button>
        <button class="metin-dugme" type="button" data-ozel="kilitle">Kilitle</button>
      </div>`;
    aboneAdlariniGetir().then(({ adlar, bozuklar }) => {
      $("#ozelAlicilar").innerHTML = (adlar.length
        ? adlar.map((ad) => `<label class="kutucuk"><input type="checkbox" data-ozel-alici="${k(ad)}"${secili.has(ad) ? " checked" : ""}>${k(ad)}</label>`).join("")
        : '<span class="aciklama">aboneler.txt\'de henüz cihaz yok.</span>')
        + (bozuklar.length
          ? `<p class="uyari">aboneler.txt'de okunamayan satır var (satır ${bozuklar.join(", ")}). Kodun tamamı yapıştırılmamış olabilir; o cihazdan kodu yeniden isteyin.</p>`
          : "");
    }).catch((hata) => {
      $("#ozelAlicilar").innerHTML = `<span class="aciklama">Cihazlar okunamadı: ${k(hata.message)}</span>`;
    });
  }

  async function ozelEylem(eylem) {
    try {
      if (eylem === "ac") {
        const anahtar = $("#ozelAnahtarGir").value.trim();
        if (!anahtar) return;
        D.ozelAnahtar = anahtar;
        try {
          await githubIstek("/actions/workflows/ozel-mesaj.yml");
        } catch (hata) {
          D.ozelAnahtar = "";
          tost(depoBilgisi() ? "Anahtar geçersiz" : hata.message);
          return;
        }
        depo.yaz("ozelAnahtar", anahtar);
        ozelAlanCiz();
      } else if (eylem === "kilitle") {
        D.ozelAnahtar = "";
        depo.yaz("ozelAnahtar", "");
        ozelAlanCiz();
      } else if (eylem === "gonder") {
        const baslik = $("#ozelBaslik").value.trim();
        const mesaj = $("#ozelMesaj").value.trim();
        const alicilar = depo.oku("ozelAlicilar", []).filter((ad) => document.querySelector(`[data-ozel-alici="${CSS.escape(ad)}"]`));
        if (!baslik) { tost("Başlık yazın"); return; }
        if (!alicilar.length) { tost("En az bir alıcı seçin"); return; }
        if (!confirm(`“${baslik}” şu cihazlara gönderilsin mi?\n\n${alicilar.join("\n")}`)) return;
        await githubIstek("/actions/workflows/ozel-mesaj.yml/dispatches", {
          yontem: "POST",
          govde: { ref: "main", inputs: { baslik, mesaj, alicilar: JSON.stringify(alicilar) } },
        });
        $("#ozelBaslik").value = "";
        $("#ozelMesaj").value = "";
        tost("Gönderildi; yaklaşık 1 dakika içinde ulaşır");
      }
    } catch (hata) {
      tost(`Gönderilemedi: ${hata.message}`);
    }
  }

  // ---------------------------------------------------------------- olaylar

  function baglantilariKur() {
    $("#yenileDugme").innerHTML = IKON.yenile;
    $("#ayarDugme").innerHTML = IKON.ayar;
    $("#ayarKapat").innerHTML = IKON.kapat;
    temaCiz();

    $("#sekmeler").addEventListener("click", (e) => {
      const dugme = e.target.closest("button[data-sekme]");
      if (!dugme || dugme.dataset.sekme === D.gorunum.sekme) return;
      D.gorunum.sekme = dugme.dataset.sekme;
      gorunumDegisti();
    });
    $("#sekmeler").addEventListener("keydown", (e) => {
      const dugmeler = [...e.currentTarget.querySelectorAll("button[data-sekme]")];
      const i = dugmeler.indexOf(e.target), son = dugmeler.length - 1;
      const yeni = { ArrowLeft: i ? i - 1 : son, ArrowRight: i < son ? i + 1 : 0, Home: 0, End: son }[e.key];
      if (i < 0 || yeni === undefined) return;
      e.preventDefault();
      dugmeler[yeni].focus();
      dugmeler[yeni].click();
    });
    $("#kategoriCipleri").addEventListener("click", (e) => {
      const cip = e.target.closest("[data-kategori]");
      if (!cip) return;
      D.gorunum.kategori = D.gorunum.kategori === cip.dataset.kategori ? "" : cip.dataset.kategori;
      gorunumDegisti();
    });

    let aramaZamanlayici;
    $("#arama").addEventListener("input", (e) => {
      clearTimeout(aramaZamanlayici);
      aramaZamanlayici = setTimeout(() => { D.arama = e.target.value; gorunumDegisti(); }, 200);
    });
    $("#kaynakCipleri").addEventListener("click", (e) => {
      const cip = e.target.closest("[data-kaynak-filtre]");
      if (!cip) return;
      D.gorunum.kaynak = D.gorunum.kaynak === cip.dataset.kaynakFiltre ? "" : cip.dataset.kaynakFiltre;
      gorunumDegisti();
    });
    $("#manset").addEventListener("click", mansetTiklama);
    $("#manset").addEventListener("auxclick", mansetTiklama);
    // Yüklenemeyen fotoğraf ve logoları gizle; kart fotoğrafsız düzene geçsin.
    document.addEventListener("error", (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const kartGorsel = img.closest(".kart-gorsel");
      if (kartGorsel) { kartGorsel.closest(".kart").classList.add("gorselsiz"); kartGorsel.remove(); }
      else img.remove();
    }, true);
    $("#siraSec").value = D.gorunum.sira;
    $("#siraSec").addEventListener("change", (e) => { D.gorunum.sira = e.target.value; gorunumDegisti(); });
    $("#okunanGizle").checked = D.gorunum.okunanGizle;
    $("#okunanGizle").addEventListener("change", (e) => { D.gorunum.okunanGizle = e.target.checked; gorunumDegisti(); });

    $("#hepsiOkundu").addEventListener("click", () => {
      const liste = gorunurCache.filter((o) => !okunduMu(o));
      if (!liste.length) return;
      if (!confirm(`Bu listedeki ${liste.length} haber okundu olarak işaretlensin mi?`)) return;
      for (const olay of liste) okunduYap(olay, true);
      listeyiCiz();
      tost(`${liste.length} haber okundu sayıldı`);
    });

    const liste = $("#liste");
    liste.addEventListener("click", listeTiklama);
    liste.addEventListener("auxclick", listeTiklama);
    $("#dahaFazla").addEventListener("click", () => { D.gosterilen += SAYFA_BOYU; listeyiCiz(); });
    $("#yeniBildirim").addEventListener("click", () => {
      if (D.bekleyenVeri) veriyiUygula(D.bekleyenVeri);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    $("#yenileDugme").addEventListener("click", () => yeniVeriKontrol(true));
    $("#temaDugme").addEventListener("click", () => {
      const sira = ["", "light", "dark"];
      const yeni = sira[(sira.indexOf(depo.oku("tema", "")) + 1) % sira.length];
      depo.yaz("tema", yeni);
      if (yeni) document.documentElement.dataset.theme = yeni; else delete document.documentElement.dataset.theme;
      temaCiz();
    });

    // Ayarlar penceresi
    const pencere = $("#ayarlar");
    $("#ayarDugme").addEventListener("click", ayarlariAc);
    $("#zilDugme").addEventListener("click", () => {
      ayarlariAc();
      $("#bildirimBolumu").scrollIntoView({ block: "start" });
    });
    const bildirimBolumu = $("#bildirimBolumu");
    bildirimBolumu.addEventListener("change", (e) => {
      const hedef = e.target;
      if (hedef.name === "bildirimModu") {
        D.bildirim.mod = hedef.value;
        $("#bildirimSecili").hidden = hedef.value !== "secili";
        if (hedef.value !== "kapali" && bildirimDestegi() && Notification.permission === "default") bildirimIzniIste();
      } else if (hedef.id === "bildirimOnemli") {
        D.bildirim.onemli = hedef.checked;
      } else if (hedef.dataset.bildirimKategori || hedef.dataset.bildirimKaynak) {
        const [alan, id] = hedef.dataset.bildirimKategori ? ["kategoriler", hedef.dataset.bildirimKategori] : ["kaynaklar", hedef.dataset.bildirimKaynak];
        const kume = new Set(D.bildirim[alan]);
        hedef.checked ? kume.add(id) : kume.delete(id);
        D.bildirim[alan] = [...kume];
      } else if (hedef.dataset.ozelAlici !== undefined) {
        const secili = new Set(depo.oku("ozelAlicilar", []));
        hedef.checked ? secili.add(hedef.dataset.ozelAlici) : secili.delete(hedef.dataset.ozelAlici);
        depo.yaz("ozelAlicilar", [...secili]);
        return;
      } else if (hedef.id === "pushAd") {
        D.pushAd = hedef.value.trim();
        depo.yaz("pushAd", D.pushAd);
      } else {
        return;
      }
      bildirimKaydet();
    });
    bildirimBolumu.addEventListener("click", (e) => {
      const dugme = e.target.closest("[data-bildirim-eylem]");
      if (dugme) bildirimEylemi(dugme.dataset.bildirimEylem);
      const ozel = e.target.closest("[data-ozel]");
      if (ozel) ozelEylem(ozel.dataset.ozel);
    });
    bildirimBolumu.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.id === "ozelAnahtarGir") ozelEylem("ac");
    });
    $("#ayarKapat").addEventListener("click", () => pencere.close());
    pencere.addEventListener("click", (e) => { if (e.target === pencere) pencere.close(); });

    const duzenleyici = $("#kategoriDuzenleyici");
    duzenleyici.addEventListener("input", (e) => kategoriAlaniDegisti(e.target));
    duzenleyici.addEventListener("change", (e) => kategoriAlaniDegisti(e.target));
    duzenleyici.addEventListener("click", (e) => {
      const sil = e.target.closest("[data-sil]");
      if (!sil) return;
      const kat = D.filtre.kategoriler[Number(sil.dataset.sil)];
      if (!confirm(`“${kat.ad}” kategorisi silinsin mi?`)) return;
      D.filtre.kategoriler.splice(Number(sil.dataset.sil), 1);
      kategoriDuzenleyiciCiz();
      filtreDegisti();
    });
    $("#kategoriEkle").addEventListener("click", () => {
      const sira = D.filtre.kategoriler.length;
      D.filtre.kategoriler.push({ id: `kategori-${Date.now().toString(36)}`, ad: "Yeni kategori", renk: RENKLER[sira % RENKLER.length], agirlik: 2, aktif: true, kelimeler: [] });
      kategoriDuzenleyiciCiz();
      filtreDegisti();
      const son = duzenleyici.lastElementChild;
      son.scrollIntoView({ behavior: "smooth", block: "center" });
      $(".kat-ad", son).select();
    });

    $("#esik").addEventListener("input", (e) => {
      D.filtre.esik = Number(e.target.value);
      $("#esikDeger").textContent = e.target.value;
      clearTimeout(yazmaZamanlayici);
      yazmaZamanlayici = setTimeout(() => filtreDegisti(), 150);
    });
    $("#haricKelimeler").addEventListener("input", (e) => {
      D.filtre.haric = kelimeListesi(e.target.value);
      clearTimeout(yazmaZamanlayici);
      yazmaZamanlayici = setTimeout(() => filtreDegisti(), 400);
    });
    $("#kaynakListesi").addEventListener("change", (e) => {
      const id = e.target.dataset.kaynak;
      if (!id) return;
      const kapali = new Set(D.filtre.kapaliKaynaklar);
      e.target.checked ? kapali.delete(id) : kapali.add(id);
      D.filtre.kapaliKaynaklar = [...kapali];
      filtreDegisti({ kaynaklar: true });
    });

    for (const id of ["Ad", "Rss", "Sahiplik", "Kapsam"]) $(`#yeniKaynak${id}`).addEventListener("input", yeniKaynakJsonCiz);
    $("#jsonKopyala").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("#yeniKaynakJson").textContent);
        tost("Kopyalandı");
      } catch (e) {
        tost("Kopyalanamadı; metni seçip elle kopyalayın");
      }
    });

    $("#disaAktar").addEventListener("click", disaAktar);
    $("#iceAktar").addEventListener("change", (e) => { if (e.target.files[0]) iceAktar(e.target.files[0]); e.target.value = ""; });
    $("#varsayilanaDon").addEventListener("click", () => {
      if (!confirm("Filtreleriniz varsayılan Siyaset Bilimi ve Kamu Yönetimi filtreleriyle değiştirilsin mi?")) return;
      D.filtre = kopya(VARSAYILAN_FILTRELER);
      depo.yaz("filtreler", D.filtre);
      filtreDegisti({ kaynaklar: true });
      ayarlariAc();
      tost("Varsayılan filtreler yüklendi");
    });
    $("#okunanSifirla").addEventListener("click", () => {
      if (!confirm("Tüm okundu işaretleri silinsin mi?")) return;
      D.okunan.clear();
      okunanKaydet();
      listeyiCiz();
      tost("Okunma geçmişi silindi");
    });

    // Sekme arka plandayken de yeni veri kontrolü sürsün; geri dönünce hemen bak.
    setInterval(() => yeniVeriKontrol(false), KONTROL_ARALIGI);
    setInterval(guncellemeCiz, 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) yeniVeriKontrol(false); });
  }

  filtreYukle();
  baglantilariKur();
  zilCiz();
  servisCalisaniKur();
  guncellemeCiz();
  sayilariCiz();
  ilkYukleme();
})();
