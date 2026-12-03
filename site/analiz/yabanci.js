// Yabancı basın paneli: veri/analiz/yabanci.json (toplayici/analiz/yabanci.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SATIR = 15; // Listelerde bir seferde açılan olay
  const ONDE = 3;   // Kapalıyken olay başına gösterilen başlık

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { turkiyeli: false, konu: "", ara: "", adet: { en: SATIR, tr: SATIR, ortak: SATIR } };

  // Yalnızca bu panelin biçimleri
  document.head.append(A.el("style", { metin: `
    .yb-liste { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .yb-liste > li { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 12px 14px; border: 1px solid var(--cizgi); border-radius: 12px; overflow-wrap: anywhere; }
    .yb-ust { color: var(--soluk); font-size: 12.5px; }
    .yb-haberler { display: grid; gap: 7px; margin: 0; padding: 0; list-style: none; font-size: 14px; }
    .yb-haberler a { color: var(--metin); font-weight: 600; text-underline-offset: 3px; }
    .yb-haberler small { display: block; color: var(--soluk); font-size: 12px; }
    .yb-liste summary { margin-top: 6px; cursor: pointer; font-size: 13px; font-weight: 700; }
    .yb-liste details .yb-haberler { margin-top: 8px; }
    .yb-yakin { margin: 0; padding: 8px 10px; border: 1px dashed var(--soluk); border-radius: 10px; font-size: 13.5px; }
    .yb-yakin a { color: var(--metin); text-underline-offset: 3px; }
    .yb-iki { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 20px; }
    .yb-iki h3 { margin: 0 0 6px; color: var(--soluk); font-size: 12px; letter-spacing: .04em; }
    @media (max-width: 640px) { .yb-iki { grid-template-columns: minmax(0, 1fr); } }
    .yb-suzgec { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; margin-bottom: 8px; }
    .yb-suzgec input[type="search"] { min-width: 0; max-width: 100%; padding: 8px 12px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font: inherit; font-size: 14px; }
    .yb-onay { display: inline-flex; align-items: center; gap: 7px; font-size: 13.5px; cursor: pointer; }
    .yb-dugme { margin-top: 10px; padding: 8px 16px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font-weight: 700; cursor: pointer; }
  ` }));

  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const disBag = (adres, ozellik) => (/^https?:\/\//i.test(adres)
    ? A.el("a", { href: adres, target: "_blank", rel: "noopener noreferrer", ...ozellik })
    : A.el("span", ozellik));
  // Arama için: küçük harf, aksansız; Türkçe ve İngilizce "i" ayrımı yok sayılır
  const sade = (s) => s.replace(/[İIı]/g, "i").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

  function kaynakAdi(d, id) {
    const k = d.kaynaklar[id];
    return k ? `${k.ad} (${A.SAHIPLIK[k.sahiplik] || k.sahiplik})` : id;
  }

  // satirlar: [[kaynak, başlık, bağlantı, zaman]]; toplam: olaydaki kaynak sayısı (liste kısaltılmış olabilir)
  function basliklar(d, satirlar, toplam, dil) {
    const oge = ([kaynak, baslik, link, zaman]) => A.el("li", null, disBag(link, { metin: baslik, lang: dil }),
      A.el("small", { metin: `${kaynakAdi(d, kaynak)} · ${A.zaman(zaman)}` }));
    const liste = (parca) => A.el("ul", { class: "yb-haberler" }, parca.map(oge));
    const gizli = satirlar.slice(ONDE);
    const eksik = toplam - satirlar.length;
    return A.el("div", null, liste(satirlar.slice(0, ONDE)),
      gizli.length > 0 && A.el("details", null,
        A.el("summary", { metin: `${A.sayi(toplam - ONDE)} kaynak daha` }),
        liste(gizli),
        eksik > 0 && A.el("p", { class: "dipnot", metin: `${A.sayi(eksik)} kaynağın başlığı burada listelenmiyor.` })));
  }

  // Bir listeyi parça parça çizer; anahtar: D.adet içindeki sayaç
  function sayfali(alan, liste, anahtar, oge, yeniden) {
    alan.append(A.el("ul", { class: "yb-liste" }, liste.slice(0, D.adet[anahtar]).map(oge)));
    if (liste.length > D.adet[anahtar]) {
      alan.append(A.el("button", {
        type: "button", class: "yb-dugme", metin: `Daha fazla göster (${A.sayi(liste.length - D.adet[anahtar])} kaldı)`,
        onclick: () => { D.adet[anahtar] += SATIR; yeniden(); },
      }));
    }
  }

  // "Bulunamadı" listesindeki bir olay. dil: olayın dili; karşı dil en yakın haber ve arama bağlantısında.
  function yalnizOgesi(d, o, dil) {
    const karsi = dil === "en" ? { ad: "Türkçe", dil: "tr", arama: "hl=tr&lr=lang_tr" } : { ad: "İngilizce", dil: "en", arama: "hl=en&lr=lang_en" };
    const ara = o.ara && disBag(`https://www.google.com/search?q=${encodeURIComponent(o.ara)}&tbm=nws&${karsi.arama}`,
      { metin: `Elle doğrula: Google Haberler’de ${karsi.ad} ara` });
    return A.el("li", null,
      A.el("div", { class: "yb-ust", metin: `İlk haber: ${A.zaman(o.zaman)} · ${A.sayi(o.kaynak)} kaynak${dil === "tr" && o.turkiye ? " · Türkiye ile ilgili" : ""}` }),
      basliklar(d, o.haber, o.kaynak, dil),
      A.el("p", { class: "yb-yakin" },
        o.yakin
          ? [`Eşiğin altında kalan en yakın ${karsi.ad} haber (benzerlik ${A.sayi(o.yakin[3], 2)}): `,
            disBag(o.yakin[2], { metin: o.yakin[1], lang: karsi.dil }), ` — ${kaynakAdi(d, o.yakin[0])}. `]
          : `Taradığımız ${karsi.ad} beslemelerde yakın bir başlık da bulunamadı. `,
        ara));
  }

  function sayimNotu(s) {
    return s && s.toplam
      ? `İncelenen ${A.sayi(s.toplam)} olay: ${A.sayi(s.ortak)} ortak, ${A.sayi(s.belirsiz)} belirsiz, ${A.sayi(s.yok)} bulunamadı`
      : "Henüz incelenecek olgunlukta olay yok";
  }

  function turkiyeCiz(kutu, d) {
    const kart = A.bolum(kutu, "Yalnız İngilizce yayınlarda bulunan Türkiye haberleri",
      `Son ${d.ayar.turkiye_gun} günde yayımlanan İngilizce Türkiye haberlerinden, taradığımız Türkçe beslemelerde karşılığı bulunamayanlar. İlk haberden sonra Türkçe yayınlara en az ${d.ayar.bekleme_saat} saat tanınır.`);
    if (!d.turkiye.toplam) {
      return A.birikiyor(kart, d.pencere.turkiye_baslangic, `İlk haberinin üzerinden ${d.ayar.bekleme_saat} saat geçmiş İngilizce Türkiye haberi henüz yok.`);
    }
    if (!d.yalniz_en.length) return A.bos(kart, "Bulunamayan yok", sayimNotu(d.turkiye) + ".");
    const alan = A.el("div");
    const cizdir = () => {
      alan.replaceChildren();
      dipnot(alan, sayimNotu(d.turkiye) + ".");
      sayfali(alan, d.yalniz_en, "en", (o) => yalnizOgesi(d, o, "en"), cizdir);
    };
    kart.append(alan);
    cizdir();
    dipnot(kart, "“Bulunamadı”, haberin Türkçe basında hiç verilmediği anlamına gelmez: yalnız taradığımız beslemelerdeki başlık ve özet başları karşılaştırılır; çok farklı anlatılmış bir haber gözden kaçabilir. En yakın haberi ve aramayı kullanarak kontrol edin.");
  }

  function uluslararasiCiz(kutu, d) {
    const kart = A.bolum(kutu, "Yalnız Türkçe yayınlarda bulunan uluslararası olaylar",
      `En az ${d.ayar.en_az_tr_kaynak} Türkiye merkezli kaynağın verdiği, başlığında yurt dışından bir ad geçen (ya da dünya haberi olarak yayımlanan) olaylardan, taradığımız İngilizce beslemelerde karşılığı bulunamayanlar.`);
    if (!d.uluslararasi.toplam) {
      return A.birikiyor(kart, d.pencere.baslangic, `İlk haberinin üzerinden ${d.ayar.bekleme_saat} saat geçmiş, bu koşulu sağlayan olay henüz yok.`);
    }
    if (!d.yalniz_tr.length) return A.bos(kart, "Bulunamayan yok", sayimNotu(d.uluslararasi) + ".");
    const alan = A.el("div");
    const turkiyeli = d.yalniz_tr.filter((o) => o.turkiye).length;
    function cizdir() {
      alan.replaceChildren();
      const liste = d.yalniz_tr.filter((o) => D.turkiyeli || !o.turkiye);
      dipnot(alan, `${sayimNotu(d.uluslararasi)}.${!D.turkiyeli && turkiyeli ? ` Türkiye ile ilgili ${A.sayi(turkiyeli)} olay listede gizli.` : ""}`);
      if (!liste.length) return A.bos(alan, "Gösterilecek olay yok", "Yukarıdaki kutuyu işaretleyerek Türkiye ile ilgili olayları da görebilirsiniz.");
      sayfali(alan, liste, "tr", (o) => yalnizOgesi(d, o, "tr"), cizdir);
    }
    kart.append(A.el("div", { class: "yb-suzgec" }, A.el("label", { class: "yb-onay" },
      A.el("input", { type: "checkbox", checked: D.turkiyeli, onchange: (e) => { D.turkiyeli = e.target.checked; D.adet.tr = SATIR; cizdir(); } }),
      "Türkiye ile ilgili olanları da göster")), alan);
    cizdir();
    dipnot(kart, "Taradığımız İngilizce kaynaklar Türkçe kaynaklardan çok daha azdır; bir olayın burada görünmesi İngilizce basında hiç yer almadığını göstermez. Türkçe yayın yapan yabancı kuruluşlar Türkçe tarafta sayılır, ama yukarıdaki Türkiye merkezli kaynak sayısına girmez.");
  }

  function ortakOgesi(d, o) {
    const sutun = (ad, satirlar, toplam, dil) => A.el("div", null,
      A.el("h3", { metin: `${ad} · ${A.sayi(toplam)} kaynak` }), basliklar(d, satirlar, toplam, dil));
    return A.el("li", null,
      A.el("div", { class: "yb-ust", metin: `${A.zaman(o.zaman)} · en yakın çiftin benzerliği ${A.sayi(o.skor, 2)}${o.turkiye ? " · Türkiye ile ilgili" : ""}` }),
      A.el("div", { class: "yb-iki" }, sutun("TÜRKÇE", o.tr, o.tr_kaynak, "tr"), sutun("İNGİLİZCE", o.en, o.en_kaynak, "en")));
  }

  function ortakCiz(kutu, d) {
    const kart = A.bolum(kutu, "Ortak olaylarda başlık karşılaştırması",
      "İki dilde de bulunan olaylar; çok kaynaklı olanlar önde. Eşleştirme otomatiktir: aynı konunun farklı bir gelişmesi yan yana gelmiş olabilir, başlıkları açıp kontrol edin.");
    if (!d.ortak.length) return A.birikiyor(kart, d.pencere.baslangic, "Henüz iki dilde eşleşen olay yok.");
    const alan = A.el("div");
    const metinler = new Map(d.ortak.map((o) => [o, sade([...o.tr, ...o.en].map((s) => `${s[1]} ${d.kaynaklar[s[0]]?.ad || ""}`).join(" "))]));
    function cizdir() {
      alan.replaceChildren();
      const aranan = sade(D.ara.trim()).split(/\s+/).filter(Boolean);
      const liste = d.ortak.filter((o) => (!D.konu || o.turkiye === (D.konu === "turkiye"))
        && aranan.every((k) => metinler.get(o).includes(k)));
      if (!liste.length) return A.bos(alan, "Olay yok", "Bu seçime uyan ortak olay yok.");
      dipnot(alan, `${A.sayi(liste.length)} olay${d.ortak_sayisi > d.ortak.length ? ` (toplam ${A.sayi(d.ortak_sayisi)} ortak olaydan listelenen ${A.sayi(d.ortak.length)} tanesi içinde)` : ""}`);
      sayfali(alan, liste, "ortak", (o) => ortakOgesi(d, o), cizdir);
    }
    const suzgec = A.el("div", { class: "yb-suzgec" });
    const adet = (deger) => d.ortak.filter((o) => o.turkiye === deger).length;
    A.secim(suzgec, {
      etiket: "Konu", deger: D.konu,
      secenekler: [["", `Hepsi (${A.sayi(d.ortak.length)})`], ["turkiye", `Türkiye ile ilgili (${A.sayi(adet(true))})`], ["diger", `Diğer (${A.sayi(adet(false))})`]],
      degisince: (v) => { D.konu = v; D.adet.ortak = SATIR; cizdir(); },
    });
    const kutucuk = A.el("input", {
      type: "search", placeholder: "Başlıklarda ara", "aria-label": "Ortak olay başlıklarında ara",
      oninput: (e) => { D.ara = e.target.value; D.adet.ortak = SATIR; cizdir(); },
    });
    kutucuk.value = D.ara;
    suzgec.append(kutucuk);
    kart.append(suzgec, alan);
    cizdir();
  }

  A.kaydet({
    id: "yabanci",
    ad: "Yabancı basın",
    aciklama: "Aynı olayın Türkçe ve İngilizce haberleri: yalnız bir dilde bulunanlar ve ortak olaylarda başlıklar.",
    async ciz(kutu) {
      const d = await A.veri("yabanci");
      A.kunye(kutu, d);
      if (d.hesap.yarim) {
        kutu.append(A.el("p", { class: "uyari-notu", metin: "Son hesap süre sınırı içinde tamamlanamadı; bu yüzden liste gösterilmiyor. Bir sonraki günlük hesapta yeniden denenecek." }));
        return;
      }
      A.istatistikler(kutu, [
        { etiket: "Ortak olay", deger: A.sayi(d.ortak_sayisi), not: "İki dilde de bulunan" },
        { etiket: "Yalnız İngilizce (Türkiye)", deger: d.turkiye.toplam ? A.sayi(d.turkiye.yok) : "—", not: sayimNotu(d.turkiye) },
        { etiket: "Yalnız Türkçe (uluslararası)", deger: d.uluslararasi.toplam ? A.sayi(d.uluslararasi.yok) : "—", not: sayimNotu(d.uluslararasi) },
        { etiket: "Karşılaştırılan olay", deger: `${A.sayi(d.olay.tr)} / ${A.sayi(d.olay.en)}`, not: "Türkçe / İngilizce; ana akıştaki gruplar" },
      ]);
      const icerik = A.el("div", { class: "panel-icerik" });
      turkiyeCiz(icerik, d);
      uluslararasiCiz(icerik, d);
      ortakCiz(icerik, d);
      kutu.append(icerik);
    },
  });
})();
