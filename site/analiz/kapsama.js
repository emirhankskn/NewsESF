// Kapsama boşluğu paneli: veri/analiz/kapsama.json (toplayici/analiz/kapsama.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SATIR = 25;          // Matriste bir seferde açılan olay
  const AZ_OLGUN = 100;      // Oranlara giren olay bundan azsa panelin başında uyarı çıkar
  const DILLER = { tr: "Türkçe", en: "İngilizce" };
  // Hücre kodları (toplayici/analiz/kapsama.py): [simge, açıklama]
  const HUCRE = {
    v: ["✓", "verdi"],
    y: ["≈", "benzer başlık var, olayla otomatik eşleşmedi"],
    b: ["—", "taradığımız beslemelerde bulunamadı"],
    e: ["…", "henüz erken"],
    o: ["?", "kaynak o zamandan beri okunamadı"],
    g: ["?", "o sırada olası okuma boşluğu var"],
    n: ["?", "kaynak o sırada henüz taranmıyordu"],
    k: ["·", "kapsam dışı"],
  };

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { dil: "tr", kat: "tum", sirala: "kaynak", ara: "", adet: SATIR, olay: null, oranKat: "tum" };

  // Yalnızca bu panelin biçimleri
  document.head.append(A.el("style", { metin: `
    .kp-matris, .kp-isi { border-collapse: separate; border-spacing: 2px; font-size: 12px; }
    .kp-matris thead th, .kp-isi thead th { vertical-align: bottom; color: var(--ikincil); font-weight: 600; }
    .kp-matris thead th span, .kp-isi thead th span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; }
    .kp-matris tbody th, .kp-isi tbody th { position: sticky; left: 0; z-index: 1; padding: 0 8px 0 0; background: var(--yuzey); text-align: left; }
    .kp-isi tbody th { font-weight: 600; white-space: nowrap; }
    .kp-olay { display: block; width: clamp(150px, 34vw, 330px); padding: 3px 0; border: 0; background: none; color: var(--metin); font: inherit; font-weight: 600; line-height: 1.35; text-align: left; cursor: pointer; }
    .kp-olay span { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .kp-olay small { display: block; color: var(--soluk); font-weight: 500; }
    .kp-olay[aria-expanded="true"] span { text-decoration: underline; text-decoration-color: var(--kirmizi); text-underline-offset: 3px; }
    .kp-matris td { padding: 0; text-align: center; }
    .kp-h { display: grid; place-items: center; width: 25px; height: 30px; padding: 0; border: 0; border-radius: 5px; color: var(--metin); font: 800 13px/1 var(--yazi); text-decoration: none; }
    a.kp-h:hover, button.kp-h:hover { box-shadow: inset 0 0 0 2px var(--metin); }
    button.kp-h { cursor: pointer; }
    .kp-v { background: color-mix(in srgb, var(--seri-1) 42%, var(--yuzey)); }
    .kp-y { background: color-mix(in srgb, var(--seri-1) 14%, var(--yuzey)); }
    .kp-b { background: color-mix(in srgb, var(--seri-2) 40%, var(--yuzey)); }
    .kp-e, .kp-o, .kp-g, .kp-n { background: var(--yuzey-2); color: var(--soluk); }
    .kp-k { color: var(--soluk); }
    .kp-lejant .kp-h { width: 20px; height: 20px; font-size: 12px; }
    .kp-suzgec { display: flex; flex-wrap: wrap; gap: 0 16px; }
    .kp-suzgec input { flex: 1 1 200px; min-width: 0; margin-bottom: 12px; padding: 8px 12px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); }
    .kp-dugme { margin-top: 10px; padding: 8px 16px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font-weight: 700; cursor: pointer; }
    .kp-ayrinti:not(:empty) { margin-top: 12px; padding: 14px; border: 1px solid var(--cizgi); border-radius: 12px; scroll-margin: 70px; }
    .kp-ayrinti h3 { margin: 0 0 2px; font-size: 15px; font-weight: 800; }
    .kp-ayrinti h4 { margin: 12px 0 4px; font-size: 13px; font-weight: 800; }
    .kp-ayrinti ul { display: grid; gap: 3px; margin: 0; padding-left: 18px; font-size: 13px; overflow-wrap: anywhere; }
    .kp-ayrinti a { color: var(--metin); text-decoration-color: var(--cizgi); text-underline-offset: 3px; }
    .kp-isi td { min-width: 62px; padding: 3px 4px; border-radius: 4px; text-align: center; font-variant-numeric: tabular-nums; line-height: 1.25; }
    .kp-isi td small { display: block; color: var(--ikincil); font-size: 10.5px; }
    .kp-isi td.kp-az { outline: 1px dashed var(--soluk); outline-offset: -2px; }
    .kp-isi td.kp-yok { color: var(--soluk); }
    .kp-az-etiket { display: inline-block; margin-left: 6px; color: var(--soluk); font-size: 11px; white-space: nowrap; }
  ` }));

  const yuzde = (p) => `%${A.sayi(p * 100, 0)}`;
  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const adres = (link) => (/^https?:\/\//i.test(link) ? link : "#");
  const disBag = (href, ozellikler, ...icerik) =>
    A.el("a", { href, target: "_blank", rel: "noopener noreferrer", ...ozellikler }, ...icerik);
  const aramaAdresi = (kaynak, olay) => `https://www.google.com/search?q=${encodeURIComponent(`site:${kaynak.alan} ${olay.anahtar}`)}`;

  const dildekiKaynaklar = (d) => d.sutunlar[D.dil].map((id) => d.kaynaklar.find((k) => k.id === id));
  const katAdi = (d, id) => d.kategoriler.find((k) => k.id === id)?.ad || id;
  const katSecenekleri = (d) => [["tum", "Tümü"], ...d.kategoriler.map((k) => [k.id, k.ad])];

  // [verdi, benzer başlık, bulunamadı, bilinmiyor] -> örnek büyüklüğü ve oran
  function ozetle(d, kaynak, kat) {
    const [v, y, b, bilinmiyor] = kaynak.oran[kat] || [0, 0, 0, 0];
    const n = v + y + b;
    return { v, y, b, bilinmiyor, n, oran: n >= d.ayar.en_az_ornek ? b / n : null, az: n < d.ayar.az_veri };
  }

  // ---------------------------------------------------------------- olay x kaynak matrisi

  function olayAyrintisi(alan, d, olay, kaynaklar, kapat) {
    const gruplar = { v: [], y: [], b: [], bilinmiyor: [] };
    kaynaklar.forEach((kaynak, i) => {
      const kod = olay.durum[i];
      if (kod === "k") return;
      const h = olay.haber[kaynak.id];
      if (kod === "v" || kod === "y") gruplar[kod].push(A.el("li", null, A.el("b", { metin: `${kaynak.ad}: ` }), disBag(adres(h[1]), { metin: h[0] })));
      else if (kod === "b") gruplar.b.push(A.el("li", null, A.el("b", { metin: `${kaynak.ad}: ` }), disBag(aramaAdresi(kaynak, olay), { metin: "Google’da elle doğrula ↗" })));
      else gruplar.bilinmiyor.push(A.el("li", null, A.el("b", { metin: `${kaynak.ad}: ` }), HUCRE[kod][1]));
    });
    alan.replaceChildren(
      A.el("h3", { metin: olay.baslik }),
      A.el("p", { class: "dipnot", metin: `İlk haber: ${A.zaman(olay.zaman)} · ${olay.kaynak} kaynak · ${olay.kat.map((k) => katAdi(d, k)).join(", ")} · arama kelimeleri: ${olay.anahtar}` }),
      ...[["v", "Verdi"], ["y", "Benzer başlık var (otomatik eşleşmedi; aynı olay olabilir de olmayabilir de)"],
        ["b", "Taradığımız beslemelerde bulunamadı"], ["bilinmiyor", "Bilinmiyor"]]
        .filter(([kod]) => gruplar[kod].length)
        .flatMap(([kod, ad]) => [A.el("h4", { metin: `${ad} · ${gruplar[kod].length}` }), A.el("ul", null, gruplar[kod])]),
      A.el("button", { type: "button", class: "kp-dugme", metin: "Kapat", onclick: kapat }),
    );
  }

  function matrisCiz(kutu, d) {
    const kart = A.bolum(kutu, "Olay × kaynak matrisi",
      `Kapsamı uyan en az ${d.ayar.en_az_kaynak} kaynağın verdiği olaylar. Hücreye basınca haber açılır; “—” hücresi o kaynağın sitesinde Google araması açar. Olay başlığına basınca ayrıntı tablonun altında görünür.`);
    const suzgec = A.el("div", { class: "kp-suzgec" });
    const alan = A.el("div");
    const ayrinti = A.el("div", { class: "kp-ayrinti" });
    const bilgi = A.el("p", { class: "dipnot izgara-ayrinti", "aria-live": "polite" });
    const yeniden = () => { D.adet = SATIR; D.olay = null; cizdir(); };

    function ayrintiAc(olay, kaynaklar, kaydir) {
      alan.querySelectorAll(".kp-olay").forEach((b) => b.setAttribute("aria-expanded", String(!!olay && b.dataset.olay === olay.id)));
      if (!olay) return ayrinti.replaceChildren();
      olayAyrintisi(ayrinti, d, olay, kaynaklar, () => { D.olay = null; ayrintiAc(null); });
      if (kaydir) ayrinti.scrollIntoView({ block: "nearest" });
    }

    function cizdir() {
      alan.replaceChildren();
      bilgi.textContent = "";
      const kaynaklar = dildekiKaynaklar(d);
      const aranan = D.ara.trim().toLocaleLowerCase("tr-TR");
      const olaylar = d.olaylar.filter((o) => o.dil === D.dil && (D.kat === "tum" || o.kat.includes(D.kat))
        && (!aranan || `${o.baslik} ${o.anahtar}`.toLocaleLowerCase("tr-TR").includes(aranan)));
      if (D.sirala === "yeni") olaylar.sort((a, b) => (a.zaman < b.zaman ? 1 : -1));
      else olaylar.sort((a, b) => b.kaynak - a.kaynak || (a.zaman < b.zaman ? 1 : -1));
      if (!olaylar.length) {
        ayrinti.replaceChildren();
        return A.bos(alan, "Olay yok", d.olay.toplam ? "Bu seçime uyan olay yok." : "Karşılaştırılacak olay henüz birikmedi.");
      }
      const gorunen = olaylar.slice(0, D.adet);
      // Gösterilen olayların hepsinde kapsam dışı kalan sütunlar gizlenir.
      const sutunlar = kaynaklar.map((k, i) => ({ k, i })).filter((s) => gorunen.some((o) => o.durum[s.i] !== "k"));

      const hucre = (olay, { k, i }) => {
        const kod = olay.durum[i], [simge, aciklama] = HUCRE[kod];
        const h = olay.haber[k.id];
        const metin = `${k.ad}: ${aciklama}${h ? ` · ${h[0]}` : ""}`;
        const ozellik = { class: `kp-h kp-${kod}`, title: metin, "aria-label": metin, metin: simge };
        if (kod === "v" || kod === "y") return disBag(adres(h[1]), ozellik);
        if (kod === "b") return disBag(aramaAdresi(k, olay), { ...ozellik, title: `${metin} · Google’da elle doğrula`, "aria-label": `${metin}, Google’da elle doğrula` });
        if (kod === "k") return A.el("span", ozellik);
        return A.el("button", { type: "button", ...ozellik, onclick: () => { bilgi.textContent = `${metin} · ${olay.baslik}`; } });
      };

      alan.append(A.el("div", { class: "tablo-sar" }, A.el("table", { class: "kp-matris", "aria-label": "Olay ve kaynak bazında kapsama" },
        A.el("thead", null, A.el("tr", null, A.el("th"), sutunlar.map((s) => A.el("th", { scope: "col" }, A.el("span", { metin: s.k.ad }))))),
        A.el("tbody", null, gorunen.map((o) => A.el("tr", null,
          A.el("th", { scope: "row" }, A.el("button", {
            type: "button", class: "kp-olay", "data-olay": o.id, "aria-expanded": "false",
            onclick: () => { D.olay = D.olay === o.id ? null : o.id; ayrintiAc(D.olay && o, kaynaklar, true); },
          }, A.el("span", { metin: o.baslik }), A.el("small", { metin: `${A.zaman(o.zaman)} · ${o.kaynak} kaynak` }))),
          sutunlar.map((s) => A.el("td", null, hucre(o, s)))))))));
      if (olaylar.length > gorunen.length) {
        alan.append(A.el("button", {
          type: "button", class: "kp-dugme", metin: `Daha fazla olay göster (${A.sayi(olaylar.length - gorunen.length)} kaldı)`,
          onclick: () => { D.adet += SATIR; cizdir(); },
        }));
      }
      ayrintiAc(gorunen.find((o) => o.id === D.olay) || null, kaynaklar);
    }

    A.secim(suzgec, { etiket: "Konu", deger: D.kat, secenekler: katSecenekleri(d), degisince: (v) => { D.kat = v; yeniden(); } });
    A.secim(suzgec, { etiket: "Sıra", deger: D.sirala, secenekler: [["kaynak", "En çok kaynakta"], ["yeni", "En yeni"]], degisince: (v) => { D.sirala = v; yeniden(); } });
    const giris = A.el("input", { type: "search", placeholder: "Olay ara", "aria-label": "Olay başlığında ara", autocomplete: "off", oninput: (e) => { D.ara = e.target.value; yeniden(); } });
    giris.value = D.ara;
    suzgec.append(giris);

    const lejant = A.el("ul", { class: "lejant kp-lejant" }, [["v", "verdi"], ["y", "benzer başlık var"], ["b", "bulunamadı"], ["o", "bilinmiyor (okunamadı, boşluk, taranmıyordu)"], ["e", "henüz erken"], ["k", "kapsam dışı"]]
      .map(([kod, ad]) => A.el("li", null, A.el("span", { class: `kp-h kp-${kod}`, "aria-hidden": "true", metin: HUCRE[kod][0] }), ad)));
    kart.append(suzgec, alan, bilgi, lejant, ayrinti);
    const listelenen = d.olaylar.filter((o) => o.dil === D.dil).length, tum = d.olay.dil[D.dil] || 0;
    if (tum > listelenen) dipnot(kart, `Sayfa küçük kalsın diye ${A.sayi(tum)} olayın ${A.sayi(listelenen)} tanesi listelenir: en çok kaynakta yer alanlar ve en yeniler. Oranlar bütün olaylardan hesaplanır.`);
    cizdir();
  }

  // ---------------------------------------------------------------- oranlar

  function oranCiz(kutu, d) {
    const kart = A.bolum(kutu, "Kaynak başına bulunamama oranı",
      `Her kaynağın örneği: kapsamına giren, kendisi dışında en az ${d.ayar.en_az_kaynak} kaynağın verdiği, ilk haberinin üzerinden en az ${d.ayar.bekleme_saat} saat geçmiş ve kaynağın okunabildiği olaylar. Oran = bulunamadı ÷ örnek. Benzer başlık bulunanlar “bulunamadı” sayılmaz.`);
    const alan = A.el("div");
    function cizdir() {
      alan.replaceChildren();
      const satirlar = dildekiKaynaklar(d).map((k) => ({ k, s: ozetle(d, k, D.oranKat) })).filter((x) => x.s.n || x.s.bilinmiyor);
      if (!satirlar.some((x) => x.s.n)) {
        return A.bos(alan, "Veri birikiyor", `Bu seçimde henüz değerlendirilebilen olay yok (karşılaştırma başlangıcı: ${A.zaman(d.pencere.baslangic)}).`);
      }
      if (satirlar.every((x) => x.s.az)) {
        alan.append(A.el("p", { class: "uyari-notu", metin: `Az veri: bu seçimde hiçbir kaynağın örneği ${d.ayar.az_veri} olaya ulaşmadı. Oranlar birkaç haberle büyük ölçüde değişir.` }));
      }
      A.tablo(alan, {
        aciklama: "Kaynak başına bulunamama oranı ve örnek büyüklüğü",
        sutunlar: [{ ad: "Kaynak" }, { ad: "Sahiplik" }, { ad: "Haber", sayi: true }, { ad: "Örnek (olay)", sayi: true }, { ad: "Verdi", sayi: true },
          { ad: "Benzer başlık", sayi: true }, { ad: "Bulunamadı", sayi: true }, { ad: "Bulunamama oranı", sayi: true }, { ad: "Bilinmiyor", sayi: true }],
        satirlar: satirlar.sort((a, b) => a.k.ad.localeCompare(b.k.ad, "tr")).map(({ k, s }) => [
          k.kapsam === "genel" ? k.ad : `${k.ad} (${A.KAPSAM[k.kapsam] || k.kapsam})`,
          A.SAHIPLIK[k.sahiplik] || k.sahiplik, k.haber, s.n, s.v, s.y, s.b,
          {
            deger: s.oran,
            dugum: A.el("span", null, s.oran == null ? "—" : yuzde(s.oran),
              s.az && A.el("span", { class: "kp-az-etiket", metin: "⚠ az veri" })),
          },
          s.bilinmiyor,
        ]),
      });
      dipnot(alan, `“Haber”: kaynaktan aynı dönemde toplanan bütün haberler; az haber toplanan kaynak doğal olarak daha çok olayda bulunamaz. “⚠ az veri”: örnek ${d.ayar.az_veri} olaydan küçük. ${d.ayar.en_az_ornek} olaydan küçük örnekte oran yazılmaz. “Bilinmiyor” olaylar örneğe girmez.`);
    }
    A.secim(kart, { etiket: "Konu", deger: D.oranKat, secenekler: katSecenekleri(d), degisince: (v) => { D.oranKat = v; cizdir(); } });
    kart.append(alan);
    cizdir();
  }

  function kategoriCiz(kutu, d) {
    const kart = A.bolum(kutu, "Konu bazında bulunamama oranı",
      "Üstteki sayı oran, alttaki “n” o hücrenin dayandığı olay sayısıdır. Hücreye gelince döküm görünür.");
    const satirlar = dildekiKaynaklar(d).filter((k) => ozetle(d, k, "tum").n).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
    const katlar = d.kategoriler.filter((kat) => satirlar.some((k) => ozetle(d, k, kat.id).n));
    if (!satirlar.length) return A.birikiyor(kart, d.pencere.baslangic);
    const hucre = (k, kat) => {
      const s = ozetle(d, k, kat.id);
      if (!s.n) return A.el("td", { class: "kp-yok", title: `${k.ad} · ${kat.ad}: örnek yok`, metin: "·" });
      const baslik = `${k.ad} · ${kat.ad}: ${s.n} olayın ${s.b} tanesi bulunamadı, ${s.y} tanesinde benzer başlık, ${s.v} tanesi verildi${s.az ? " (az veri)" : ""}`;
      if (s.oran == null) return A.el("td", { class: "kp-yok", title: baslik }, "—", A.el("small", { metin: `n=${s.n}` }));
      return A.el("td", {
        class: s.az ? "kp-az" : null, title: baslik,
        style: `background:color-mix(in srgb, var(--seri-2) ${Math.round(s.oran * (s.az ? 22 : 55))}%, var(--yuzey-2))`,
      }, yuzde(s.oran), A.el("small", { metin: `n=${s.n}` }));
    };
    kart.append(A.el("div", { class: "tablo-sar" }, A.el("table", { class: "kp-isi", "aria-label": "Kaynak ve konu bazında bulunamama oranı" },
      A.el("thead", null, A.el("tr", null, A.el("th"), katlar.map((kat) => A.el("th", { scope: "col" }, A.el("span", { metin: kat.ad }))))),
      A.el("tbody", null, satirlar.map((k) => A.el("tr", null, A.el("th", { scope: "row", metin: k.ad }), katlar.map((kat) => hucre(k, kat))))))));
    dipnot(kart, `Kesik çerçeve: ${d.ayar.az_veri} olaydan küçük örnek (az veri). Bir olay birden çok konuya girebilir. Listelerin uzunluğu ve yayın hacmi kaynaktan kaynağa değişir; oran tek başına bir yayın tercihini göstermez.`);
  }

  A.kaydet({
    id: "kapsama",
    ad: "Kapsama boşluğu",
    aciklama: "Birden çok kaynağın verdiği olaylar hangi kaynakların taradığımız beslemelerinde bulundu, hangilerinde bulunamadı? Eşleşme otomatiktir; “bulunamadı”, kaynağın haberi yayımlamadığı anlamına gelmez.",
    async ciz(kutu) {
      const d = await A.veri("kapsama");
      A.kunye(kutu, d);
      if (!d.olay.toplam) {
        return A.bos(kutu, "Veri birikiyor", `Karşılaştırma başlangıcı: ${A.zaman(d.pencere.baslangic)}. Henüz en az ${d.ayar.en_az_kaynak} kaynağın verdiği olay yok.`);
      }
      A.istatistikler(kutu, [
        { etiket: "Karşılaştırılan olay", deger: A.sayi(d.olay.toplam), not: `En az ${d.ayar.en_az_kaynak} kaynakta; ${A.zaman(d.pencere.baslangic)} sonrasında başlayan` },
        { etiket: "Oranlara girebilen", deger: A.sayi(d.olay.olgun), not: `İlk haberinin üzerinden en az ${d.ayar.bekleme_saat} saat geçen` },
        { etiket: "Dışarıda bırakılan", deger: A.sayi(d.olay.haric), not: "Spor, magazin ve arama kalıbı içerikler" },
      ]);
      if (d.olay.olgun < AZ_OLGUN) {
        kutu.append(A.el("p", { class: "uyari-notu", metin: `Veri henüz az: karşılaştırma ${A.zaman(d.pencere.baslangic)} tarihinden itibaren yapılabiliyor ve oranlara girebilen ${A.sayi(d.olay.olgun)} olay var. Oranlar kaynakları karşılaştırmak için henüz güvenilir değil.` }));
      }
      const icerik = A.el("div", { class: "panel-icerik" });
      function cizdir() {
        A.temizle(icerik);
        matrisCiz(icerik, d);
        oranCiz(icerik, d);
        kategoriCiz(icerik, d);
      }
      const diller = Object.keys(DILLER).filter((dil) => d.olay.dil[dil]);
      if (!diller.includes(D.dil)) D.dil = diller[0];
      if (diller.length > 1) {
        A.secim(kutu, {
          etiket: "Olayların dili", deger: D.dil, secenekler: diller.map((dil) => [dil, `${DILLER[dil]} (${A.sayi(d.olay.dil[dil])} olay)`]),
          degisince: (v) => { D.dil = v; D.adet = SATIR; D.olay = null; cizdir(); },
        });
      }
      kutu.append(icerik);
      cizdir();
    },
  });
})();
