// Çerçeveleme paneli: veri/analiz/cerceve.json (toplayici/analiz/cerceve.py) ve günde bir kez üretilen
// veri/analiz/cerceve_kelime.json (cerceve_kelime.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SATIR = 10; // Olay listesinde bir seferde açılan
  const DILLER = { tr: "Türkçe", en: "İngilizce" };

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { dil: "tr", ara: "", adet: SATIR, olay: null, kaynak: null };

  // Yalnızca bu panelin biçimleri. İşaretler renk yanında alt çizgi biçimiyle de ayrılır.
  const RENK = { notr: 1, mesafeli: 4, yuklu_atif: 2, olum: 3, edilgen: 7, etken: 5, yuklu: 8, etiket: 6 };
  const CIZGI = { atif: "solid", fail: "double", soz: "dashed" };
  const KUME = { notr: "atif", mesafeli: "atif", yuklu_atif: "atif", olum: "fail", edilgen: "fail", etken: "fail", yuklu: "soz", etiket: "soz" };
  document.head.append(A.el("style", { metin: `
    .cr-i { padding: 0 2px; border-radius: 3px; background: color-mix(in srgb, var(--cr) 24%, transparent); color: inherit; border-bottom: 3px ${CIZGI.atif} var(--cr); }
    ${Object.entries(RENK).map(([g, n]) => `.cr-${g} { --cr: var(--seri-${n}); border-bottom-style: ${CIZGI[KUME[g]]}; }`).join("\n")}
    .cr-ses { color: inherit; background: none; text-decoration: underline dotted 2px; text-underline-offset: 4px; }
    .cr-suzgec { display: flex; flex-wrap: wrap; gap: 0 16px; }
    .cr-suzgec input { flex: 1 1 200px; min-width: 0; margin-bottom: 12px; padding: 8px 12px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); }
    .cr-olaylar { display: grid; gap: 6px; max-height: 340px; margin: 0; padding: 0 2px 0 0; overflow-y: auto; list-style: none; }
    .cr-olaylar button { display: flex; gap: 10px; align-items: baseline; width: 100%; padding: 8px 12px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font: inherit; text-align: left; cursor: pointer; }
    .cr-olaylar button[aria-pressed="true"] { border-color: var(--metin); box-shadow: inset 3px 0 0 var(--kirmizi); }
    .cr-olaylar b { flex: 0 0 2.2em; font-variant-numeric: tabular-nums; text-align: right; }
    .cr-olaylar span { min-width: 0; font-size: 13.5px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
    .cr-olaylar small { display: block; color: var(--soluk); font-weight: 500; }
    .cr-dugme { margin-top: 10px; padding: 8px 16px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font-weight: 700; cursor: pointer; }
    .cr-karsi { scroll-margin-top: 64px; }
    .cr-karsi h3 { margin: 0 0 2px; font-size: 15.5px; font-weight: 800; line-height: 1.35; }
    .cr-ozet { display: grid; gap: 6px; margin: 12px 0; padding: 12px 14px; border: 1px solid var(--cizgi); border-radius: 12px; font-size: 13px; }
    .cr-ozet div { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; }
    .cr-ozet dt { flex: 0 0 150px; font-weight: 700; }
    .cr-ozet dd { flex: 1 1 220px; min-width: 0; margin: 0; color: var(--ikincil); line-height: 1.9; }
    .cr-izgara { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 10px; }
    .cr-kart { display: grid; align-content: start; gap: 6px; min-width: 0; padding: 12px 14px; border: 1px solid var(--cizgi); border-radius: 12px; }
    .cr-kart header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; font-size: 13px; }
    .cr-kart header small { color: var(--soluk); font-size: 12px; }
    .cr-baslik { margin: 0; font-size: 14.5px; font-weight: 600; line-height: 1.75; overflow-wrap: anywhere; }
    .cr-baslik a { color: var(--metin); text-decoration: none; }
    .cr-baslik a.cr-git { margin-left: 4px; color: var(--soluk); }
    .cr-baslik a.cr-git:hover { color: var(--metin); }
    .cr-agiz { justify-self: start; padding: 1px 9px; border: 1px solid var(--cizgi); border-radius: 999px; background: var(--yuzey-2); color: var(--ikincil); font-size: 11.5px; font-weight: 700; }
    .cr-ek { padding-top: 6px; border-top: 1px dashed var(--cizgi); }
    .cr-ek .cr-baslik { font-size: 13px; font-weight: 500; }
    .cr-lejant { margin: 0 0 16px; padding-bottom: 12px; border-bottom: 1px solid var(--cizgi); line-height: 2; }
    .cr-kelime { padding: 0; border: 0; background: none; color: var(--metin); font: inherit; font-weight: 700; text-decoration: underline; text-decoration-color: var(--kirmizi); text-underline-offset: 3px; cursor: pointer; }
    .cr-ornek:not(:empty) { margin-top: 10px; padding: 12px 14px; border: 1px solid var(--cizgi); border-radius: 12px; }
    .cr-ornek ul { display: grid; gap: 4px; margin: 6px 0 0; padding-left: 18px; font-size: 13px; overflow-wrap: anywhere; }
    .cr-ornek a { color: var(--metin); text-decoration-color: var(--cizgi); text-underline-offset: 3px; }
    @media (max-width: 640px) { .cr-ozet dt { flex-basis: 100%; } }
  ` }));

  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const disBag = (link, ozellikler, ...icerik) => A.el("a", {
    href: /^https?:\/\//i.test(link) ? link : "#", target: "_blank", rel: "noopener noreferrer", ...ozellikler,
  }, ...icerik);
  const kucuk = (s) => s.toLocaleLowerCase("tr-TR");
  const duzMetin = (parcalar) => parcalar.map((p) => (typeof p === "string" ? p : p[0])).join("");

  // ---------------------------------------------------------------- olay karşılaştırması

  function sozlukYardimcilari(d) {
    const kaynak = new Map(d.kaynaklar.map((k) => [k.id, k]));
    const grup = new Map(d.gruplar.map((g) => [g.id, g]));
    const agiz = new Map(d.agiz.turler.map((t) => [t.id, t]));
    return { kaynak: (id) => kaynak.get(id) || { ad: id }, grup, agiz };
  }

  const isaret = (S, grup, metin) => (grup === "ses"
    ? A.el("mark", { class: "cr-ses", title: "Konuşan olarak okunan aktör", metin })
    : A.el("mark", { class: `cr-i cr-${grup}`, title: S.grup.get(grup)?.ad, metin }));

  const basligi = (S, satir) => A.el("p", { class: "cr-baslik" },
    satir.p.map((p) => (typeof p === "string" ? p : isaret(S, p[1], p[0]))),
    disBag(satir.l, { class: "cr-git", title: "Haberi kaynakta aç", "aria-label": `Haberi aç: ${duzMetin(satir.p)}`, metin: " ↗" }));

  const agizEtiketi = (S, satir) => A.el("span", {
    class: "cr-agiz", title: satir.a ? S.agiz.get(satir.a)?.ad : "Başlıkta aktarma işareti bulunmadı",
    metin: satir.a ? `Ağız: ${S.agiz.get(satir.a)?.kisa}` : "Aktarma işareti yok",
  });

  // Her grupta hangi kaynak hangi kelimeyi kullanmış; Türkçede ayrıca başlıkların kimin ağzından kurulduğu.
  function olayOzeti(S, d, olay) {
    const liste = A.el("dl", { class: "cr-ozet" });
    const ekle = (ad, icerik) => liste.append(A.el("div", null, A.el("dt", { metin: ad }), A.el("dd", null, icerik)));
    for (const g of d.gruplar) {
      const kelimeler = new Map(); // küçük harfli kelime -> kaynak adları
      for (const s of olay.satirlar) {
        for (const p of s.p) {
          if (typeof p === "string" || p[1] !== g.id) continue;
          const k = olay.dil === "tr" ? kucuk(p[0]) : p[0].toLowerCase();
          if (!kelimeler.has(k)) kelimeler.set(k, new Set());
          kelimeler.get(k).add(S.kaynak(s.k).ad);
        }
      }
      if (!kelimeler.size) continue;
      ekle(g.ad, [...kelimeler].sort((a, b) => b[1].size - a[1].size)
        .flatMap(([k, adlar], i) => [i ? " · " : "", isaret(S, g.id, k), ` ${[...adlar].join(", ")}`]));
    }
    if (olay.dil === "tr") {
      const agizlar = new Map();
      for (const s of olay.satirlar) {
        if (!s.a) continue;
        if (!agizlar.has(s.a)) agizlar.set(s.a, new Set());
        agizlar.get(s.a).add(S.kaynak(s.k).ad);
      }
      if (agizlar.size) {
        ekle("Kimin ağzından", d.agiz.turler.filter((t) => agizlar.has(t.id))
          .map((t) => `${t.kisa}: ${[...agizlar.get(t.id)].join(", ")}`).join(" · "));
      }
    }
    return liste.children.length ? liste : A.el("p", { class: "dipnot", metin: "Bu olayın başlıklarında sözlükteki ifadelerden hiçbiri bulunmadı." });
  }

  function karsilastir(alan, S, d, olay) {
    const kartlar = new Map(); // kaynak -> başlıkları; sıra ilk başlığın zamanıdır
    for (const s of olay.satirlar) {
      if (!kartlar.has(s.k)) kartlar.set(s.k, []);
      kartlar.get(s.k).push(s);
    }
    alan.replaceChildren(
      A.el("h3", { metin: olay.baslik }),
      A.el("p", { class: "dipnot", metin: `İlk haber: ${A.zaman(olay.zaman)} · ${olay.kaynak} kaynak · kartlar ilk haber saatine göre sıralı` }),
      olayOzeti(S, d, olay),
      A.el("div", { class: "cr-izgara" }, [...kartlar].map(([id, satirlar]) => {
        const k = S.kaynak(id), [ilk, ...diger] = satirlar, fazla = olay.fazla?.[id];
        return A.el("article", { class: "cr-kart" },
          A.el("header", null, A.el("b", { metin: k.ad }),
            A.el("small", { metin: [A.SAHIPLIK[k.sahiplik] || k.sahiplik, A.zaman(ilk.z), ilk.kose && "köşe yazısı"].filter(Boolean).join(" · ") })),
          basligi(S, ilk), olay.dil === "tr" && agizEtiketi(S, ilk),
          diger.map((s) => A.el("div", { class: "cr-ek" },
            A.el("small", { class: "dipnot", metin: [A.zaman(s.z), s.kose && "köşe yazısı", olay.dil === "tr" && s.a && `ağız: ${S.agiz.get(s.a)?.kisa}`].filter(Boolean).join(" · ") }),
            basligi(S, s))),
          fazla && A.el("small", { class: "dipnot", metin: `+${fazla} başlık daha (gösterilmiyor)` }));
      })),
    );
  }

  function olayCiz(kutu, d) {
    const S = sozlukYardimcilari(d);
    const sec = A.bolum(kutu, "Olay seç",
      `En az ${d.ayar.en_az_kaynak} kaynağın verdiği olaylar; en çok kaynakta yer alanlar üstte. Soldaki sayı kaynak sayısıdır.`);
    const karsi = A.bolum(kutu, "Başlıklar yan yana",
      "Renkli ifadeler sözlük eşleşmesidir. Bir işaret başlığın yanlış ya da taraflı olduğunu göstermez; karşılaştırmaya başlangıçtır.");
    karsi.classList.add("cr-karsi");
    const suzgec = A.el("div", { class: "cr-suzgec" });
    const liste = A.el("div");
    const alan = A.el("div");

    const suzulmus = () => {
      const aranan = kucuk(D.ara.trim());
      return d.olaylar.filter((o) => o.dil === D.dil
        && (!aranan || kucuk(`${o.baslik} ${o.satirlar.map((s) => duzMetin(s.p)).join(" ")}`).includes(aranan)));
    };

    function goster(olay) {
      if (!olay) return alan.replaceChildren(A.el("p", { class: "dipnot", metin: "Karşılaştırmak için yukarıdan bir olay seçin." }));
      karsilastir(alan, S, d, olay);
    }

    function listele() {
      const olaylar = suzulmus();
      liste.replaceChildren();
      if (!olaylar.length) {
        A.bos(liste, "Olay yok", "Aramaya uyan olay bulunamadı.");
        return goster(null);
      }
      const secili = olaylar.find((o) => o.id === D.olay) || olaylar[0];
      const gorunen = olaylar.slice(0, Math.max(D.adet, olaylar.indexOf(secili) + 1));
      const ul = A.el("ul", { class: "cr-olaylar" }, gorunen.map((o) => A.el("li", null, A.el("button", {
        type: "button", "aria-pressed": String(o === secili), "data-olay": o.id,
        onclick() {
          D.olay = o.id;
          ul.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.olay === o.id)));
          history.replaceState(null, "", `#cerceve/${o.id}`); // Olayın bağlantısı paylaşılabilsin
          goster(o);
          karsi.scrollIntoView({ block: "start" });
        },
      }, A.el("b", { metin: String(o.kaynak) }), A.el("span", null, o.baslik, A.el("small", { metin: A.zaman(o.zaman) }))))));
      liste.append(ul);
      if (olaylar.length > gorunen.length) {
        liste.append(A.el("button", {
          type: "button", class: "cr-dugme", metin: `Daha fazla olay göster (${A.sayi(olaylar.length - gorunen.length)} kaldı)`,
          onclick: () => { D.adet = gorunen.length + SATIR * 3; listele(); },
        }));
      }
      // Seçili olay listenin altlarındaysa (bağlantıyla gelinmişse) görünür olsun; sayfa kaymaz.
      requestAnimationFrame(() => {
        const b = ul.querySelector('[aria-pressed="true"]');
        if (b && b.offsetTop - ul.offsetTop + b.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = b.offsetTop - ul.offsetTop - 6;
      });
      goster(secili);
    }

    const diller = Object.keys(DILLER).filter((dil) => d.olaylar.some((o) => o.dil === dil));
    if (!diller.includes(D.dil)) D.dil = diller[0];
    if (diller.length > 1) {
      A.secim(suzgec, {
        etiket: "Dil", deger: D.dil, secenekler: diller.map((dil) => [dil, `${DILLER[dil]} (${A.sayi(d.olay.dil[dil])} olay)`]),
        degisince: (v) => { D.dil = v; D.adet = SATIR; D.olay = null; listele(); },
      });
    }
    const giris = A.el("input", { type: "search", placeholder: "Olay ya da başlıkta ara", "aria-label": "Olay başlıklarında ara", autocomplete: "off", oninput: (e) => { D.ara = e.target.value; D.adet = SATIR; listele(); } });
    giris.value = D.ara;
    suzgec.append(giris);
    sec.append(suzgec, liste);
    const listelenen = d.olaylar.length;
    if (d.olay.toplam > listelenen) dipnot(sec, `Sayfa küçük kalsın diye ${A.sayi(d.olay.toplam)} olayın ${A.sayi(listelenen)} tanesi listelenir: en çok kaynakta yer alanlar ve en yeniler. Spor, magazin ve arama kalıbı olaylar dışarıdadır.`);

    const lejant = A.el("ul", { class: "lejant cr-lejant" }, d.gruplar.map((g) => A.el("li", { title: g.aciklama }, isaret(S, g.id, g.ad))),
      A.el("li", null, isaret(S, "ses", "konuşan aktör")));
    karsi.append(lejant, alan);
    dipnot(karsi, "“Ağız” etiketi, Türkçe başlığın sözü kime dayandırdığına dair kalıp tabanlı bir tahmindir (iki nokta, “…’dan açıklama”, iddia ve kaynak ifadeleri). Aktarma işareti yoksa başlık olayı doğrudan kendi sesiyle anlatıyor olabilir.");
    listele();
  }

  // ---------------------------------------------------------------- kaynağa özgü kelimeler

  function kelimeCiz(kart, d) {
    A.kunye(kart, d);
    const uygun = d.kaynaklar.filter((k) => k.kelimeler?.length);
    if (!uygun.length) return A.birikiyor(kart, d.pencere.ilk_haber);
    if (!uygun.some((k) => k.id === D.kaynak)) D.kaynak = uygun[0].id;
    const alan = A.el("div");
    function cizdir() {
      const k = uygun.find((x) => x.id === D.kaynak);
      const ornek = A.el("div", { class: "cr-ornek", "aria-live": "polite" });
      alan.replaceChildren();
      dipnot(alan, `${k.ad}: ${A.sayi(k.baslik)} başlık, aynı dildeki diğer ${A.sayi(d.diller[k.dil].kaynak - 1)} kaynağın ${A.sayi(d.diller[k.dil].baslik - k.baslik)} başlığıyla karşılaştırıldı. Kelimeye basınca örnek başlıklar görünür.`);
      A.tablo(alan, {
        aciklama: `${k.ad} başlıklarında ayırt edici sıklıktaki kelimeler`,
        sutunlar: [{ ad: "Kelime" }, { ad: "Başlık", sayi: true }, { ad: "100 başlıkta", sayi: true }, { ad: "Diğerlerinde", sayi: true }, { ad: "z", sayi: true }],
        satirlar: k.kelimeler.map((w) => [
          {
            deger: w.kelime,
            dugum: A.el("button", {
              type: "button", class: "cr-kelime", metin: w.kelime,
              onclick() {
                ornek.replaceChildren(A.el("b", { metin: `“${w.kelime}” geçen son başlıklar · ${k.ad}` }),
                  A.el("ul", null, w.ornek.map(([baslik, link]) => A.el("li", null, disBag(link, { metin: baslik })))));
              },
            }),
          },
          w.baslik, { metin: A.sayi(w.oran, 1), deger: w.oran },
          { metin: w.diger > 0 && w.diger < 0.05 ? "<0,1" : A.sayi(w.diger, 1), deger: w.diger }, w.z,
        ]),
      });
      alan.append(ornek);
    }
    A.secim(kart, {
      etiket: "Kaynak", deger: D.kaynak,
      secenekler: uygun.map((k) => [k.id, k.dil === "tr" ? k.ad : `${k.ad} (İngilizce)`]),
      degisince: (v) => { D.kaynak = v; cizdir(); },
    });
    kart.append(alan);
    cizdir();
    const az = d.kaynaklar.filter((k) => !k.kelimeler?.length && k.baslik < d.ayar.en_az_baslik);
    if (az.length) dipnot(kart, `Henüz ${d.ayar.en_az_baslik} başlığa ulaşmadığı için hesaba girmeyenler: ${az.map((k) => `${k.ad} (${A.sayi(k.baslik)})`).join(", ")}.`);
    dipnot(kart, "Ayırt edici kelime çoğu kez kaynağın konu ağırlığını, yayın serilerini ve yazım alışkanlığını yansıtır; tek başına bir tutum göstergesi değildir. Günde bir kez hesaplanır.");
  }

  A.kaydet({
    id: "cerceve",
    ad: "Çerçeveleme",
    aciklama: "Aynı olayı kaynaklar hangi kelimelerle anlatıyor? Atıf fiilleri, fail anlatımı, yüklü kelimeler ve sözün kime dayandırıldığı sözlükle işaretlenir. Eşleşme otomatiktir ve bağlamı anlamaz; duygu analizi yapılmaz.",
    async ciz(kutu) {
      const istenen = location.hash.split("/")[1];
      const d = await A.veri("cerceve");
      A.kunye(kutu, d);
      if (istenen) {
        const olay = d.olaylar.find((o) => o.id === istenen);
        if (olay) { D.olay = olay.id; D.dil = olay.dil; D.ara = ""; }
      }
      if (d.olaylar.length) olayCiz(kutu, d);
      else A.birikiyor(kutu, d.pencere.ilk_haber, `Henüz en az ${d.ayar.en_az_kaynak} kaynağın verdiği olay yok.`);
      const kart = A.bolum(kutu, "Kaynağa özgü başlık kelimeleri",
        "Bir kaynağın başlıklarında, aynı dildeki diğer kaynaklara göre belirgin sık geçen kelimeler (log-odds oranı, bilgilendirici Dirichlet önseli).");
      try {
        kelimeCiz(kart, await A.veri("cerceve_kelime"));
      } catch (hata) {
        A.bos(kart, "Kelime listesi yüklenemedi", hata.message);
      }
    },
  });
})();
