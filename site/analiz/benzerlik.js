// Kaynak benzerlik haritası paneli: veri/analiz/benzerlik.json (toplayici/analiz/benzerlik.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SVG = "http://www.w3.org/2000/svg";
  const ISI_TAVAN = 0.5;  // Isı haritasında en koyu rengin phi değeri
  const GUCLU = 0.5;      // Yeniden örneklemede bundan az görülen küme kesik çizilir

  // Renk para kaynağını (kamu, özel, bağımsız dijital), içi boş işaret yabancı yayını gösterir. Kimlik yalnız renge
  // kalmasın diye her türün şekli de var; üç renk açık ve koyu temada renk körlüğü denetiminden geçti.
  const ISARET = {
    kamu: { renk: "var(--seri-1)", sekil: "kare" },
    ozel: { renk: "var(--seri-2)", sekil: "daire" },
    "bagimsiz-dijital": { renk: "var(--seri-3)", sekil: "ucgen" },
    "yabanci-kamu": { renk: "var(--seri-1)", sekil: "kare", bos: true },
    "yabanci-ozel": { renk: "var(--seri-2)", sekil: "daire", bos: true },
    belirsiz: { renk: "var(--soluk)", sekil: "eskenar" },
  };
  // Grafiklerde yer kazanmak için kısa adlar
  const KISA = {
    aa: "AA", indyturk: "Independent TR", euronews: "Euronews TR", savunmasanayist: "SavunmaSanayiST",
    "bbc-world": "BBC World", nyt: "NYT", guardian: "Guardian", kyivindependent: "Kyiv Indep.",
  };

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { dil: null, secili: "" };

  // Yalnızca bu panelin biçimleri
  document.head.append(A.el("style", { metin: `
    .bz-alan svg { display: block; max-width: 100%; margin: 0 auto; overflow: visible; font-family: var(--yazi); }
    .bz-ad { fill: var(--metin); font-weight: 600; }
    .bz-soluk-yazi { fill: var(--soluk); font-size: 10.5px; }
    .bz-yuzde { paint-order: stroke; stroke: var(--yuzey); stroke-width: 3px; }
    .bz-nokta { cursor: pointer; outline: none; }
    .bz-nokta:focus-visible .bz-hedef { stroke: var(--kirmizi); stroke-width: 2; }
    .bz-hedef { fill: transparent; }
    .bz-geri { opacity: .35; }
    .bz-bag { stroke: var(--ikincil); stroke-linecap: round; opacity: .55; }
    .bz-kilavuz { stroke: var(--cizgi); stroke-width: 1; }
    .bz-dal { fill: none; stroke: var(--ikincil); stroke-width: 1.5; stroke-linejoin: round; }
    .bz-dal.bz-zayif { stroke: var(--soluk); stroke-dasharray: 4 3; }
    .bz-dal-hedef { fill: none; stroke: transparent; stroke-width: 12; cursor: pointer; }
    .bz-izgara { stroke: var(--cizgi); stroke-width: 1; }
    .bz-lejant svg { flex-shrink: 0; }
    .bz-isi { border-collapse: separate; border-spacing: 2px; font-size: 12px; }
    .bz-isi thead th { vertical-align: bottom; color: var(--ikincil); font-weight: 600; }
    .bz-isi thead th span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; }
    .bz-isi tbody th { position: sticky; left: 0; z-index: 1; padding-right: 8px; background: var(--yuzey); font-weight: 600; text-align: left; white-space: nowrap; }
    .bz-isi td { min-width: 28px; height: 24px; padding: 0 3px; border-radius: 4px; text-align: center; font-variant-numeric: tabular-nums; cursor: pointer; }
    .bz-isi td.bz-kendi { background: none; cursor: default; }
    .bz-liste { display: grid; gap: 4px; margin: 6px 0 0; padding-left: 18px; font-size: 13px; }
  ` }));

  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const ondalik = (n) => (n == null ? "—" : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const yuzde = (p) => `%${A.sayi(p * 100, 0)}`;
  const kisa = (k) => KISA[k.id] || k.ad;
  const sahiplikAdi = (k) => A.SAHIPLIK[k.sahiplik] || k.sahiplik;

  // ---------------------------------------------------------------- SVG

  function svg(etiket, ozellikler, ...icerik) {
    const dugum = document.createElementNS(SVG, etiket);
    for (const [ad, deger] of Object.entries(ozellikler || {})) {
      if (deger == null || deger === false) continue;
      if (ad.startsWith("on")) dugum.addEventListener(ad.slice(2), deger);
      else if (ad === "metin") dugum.textContent = deger;
      else dugum.setAttribute(ad, deger);
    }
    dugum.append(...icerik.flat().filter(Boolean));
    return dugum;
  }

  function isaret(sahiplik, x, y, r = 6) {
    const t = ISARET[sahiplik] || ISARET.belirsiz;
    const stil = t.bos ? `fill:var(--yuzey);stroke:${t.renk};stroke-width:2.5` : `fill:${t.renk};stroke:var(--yuzey);stroke-width:2`;
    if (t.sekil === "daire") return svg("circle", { cx: x, cy: y, r, style: stil });
    if (t.sekil === "kare") return svg("rect", { x: x - r * 0.9, y: y - r * 0.9, width: r * 1.8, height: r * 1.8, rx: 1.5, style: stil });
    const k = r * 1.25;
    const yol = t.sekil === "ucgen"
      ? `M${x} ${y - k}L${x + k} ${y + k * 0.75}H${x - k}Z`
      : `M${x} ${y - k}L${x + k} ${y}L${x} ${y + k}L${x - k} ${y}Z`;
    return svg("path", { d: yol, style: stil, "stroke-linejoin": "round" });
  }

  function sahiplikLejanti(kutu, kaynaklar) {
    const turler = Object.keys(ISARET).filter((s) => kaynaklar.some((k) => k.sahiplik === s));
    kutu.append(A.el("ul", { class: "lejant bz-lejant" }, turler.map((s) => A.el("li", null,
      svg("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true" }, isaret(s, 8, 8, 5.5)),
      A.SAHIPLIK[s] || s))));
  }

  function yaziOlcer(boyut) {
    const c = document.createElement("canvas").getContext("2d");
    c.font = `600 ${boyut}px ${A.css("--yazi")}`;
    return (metin) => c.measureText(metin).width;
  }

  // Genişlik değişince (telefonu çevirme, pencere boyutu) yeniden çizer.
  function genisligeUy(alan, ciz) {
    let son = alan.clientWidth;
    ciz();
    new ResizeObserver((_, gozcu) => {
      if (!alan.isConnected) return gozcu.disconnect();
      if (Math.abs(alan.clientWidth - son) > 16) { son = alan.clientWidth; ciz(); }
    }).observe(alan);
  }

  // ---------------------------------------------------------------- hesap

  // i < j çiftleri satır satır dizilidir: [phi, ikisinin verdiği, i'nin verdiği, j'nin verdiği, birlikte gözlenen]
  function cift(h, i, j) {
    const n = h.kaynaklar.length, a = Math.min(i, j), b = Math.max(i, j);
    const [phi, ortak, va, vb, olay] = h.cift[a * n - (a * (a + 1)) / 2 + b - a - 1];
    return { phi, ortak, vi: i === a ? va : vb, vj: i === a ? vb : va, olay };
  }

  const enBenzer = (h, i, adet) => h.kaynaklar.map((_, j) => j).filter((j) => j !== i)
    .sort((a, b) => cift(h, i, b).phi - cift(h, i, a).phi || a - b).slice(0, adet);

  function ciftMetni(h, i, j) {
    const c = cift(h, i, j), a = h.kaynaklar[i].ad, b = h.kaynaklar[j].ad;
    return `${a} – ${b}: φ = ${ondalik(c.phi)}. İkisinin de gözlenebildiği ${A.sayi(c.olay)} olaydan ${a} ${A.sayi(c.vi)}, ${b} ${A.sayi(c.vj)} tanesini verdi; ${A.sayi(c.ortak)} tanesini ikisi de verdi (rastlantıyla beklenen yaklaşık ${A.sayi((c.vi * c.vj) / c.olay, 0)}).`;
  }

  // ---------------------------------------------------------------- harita

  /* Etiketler: her nokta için sağ, sol, üst, alt ve çaprazlar, gerekirse biraz uzakta, çakışmayan ilk yer. */
  function etiketle(noktalar, W, H, boyut) {
    const olc = yaziOlcer(boyut), yuk = boyut + 2;
    const dolu = noktalar.map((p) => ({ x: p.x - 8, y: p.y - 8, w: 16, h: 16 }));
    const alan = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
      * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const kalabalik = (p) => noktalar.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) < 60).length;
    for (const p of [...noktalar].sort((a, b) => kalabalik(b) - kalabalik(a))) {
      const w = olc(p.ad) + 2;
      let eniyi = null;
      for (const uzak of [9, 19, 31, 45]) {
        const capraz = uzak * 0.75;
        const adaylar = [
          [p.x + uzak, p.y - yuk / 2], [p.x - uzak - w, p.y - yuk / 2], [p.x - w / 2, p.y - uzak - yuk], [p.x - w / 2, p.y + uzak],
          [p.x + capraz, p.y - capraz - yuk], [p.x + capraz, p.y + capraz], [p.x - capraz - w, p.y - capraz - yuk], [p.x - capraz - w, p.y + capraz],
        ];
        for (const [x, y] of adaylar) {
          const kutu = { x, y, w, h: yuk };
          const tasma = w * yuk - alan(kutu, { x: 0, y: 0, w: W, h: H });
          const puan = dolu.reduce((t, d) => t + alan(kutu, d), 0) + tasma * 4;
          if (!eniyi || puan < eniyi.puan) eniyi = { kutu, puan, uzak };
          if (!puan) break;
        }
        if (!eniyi.puan) break;
      }
      dolu.push(eniyi.kutu);
      p.etiket = eniyi;
    }
  }

  function haritaSvg(h, genislik, secildi) {
    const W = Math.max(280, Math.min(genislik || 640, 860)), dar = W < 520;
    const H = dar ? Math.round(W * 1.25) : 540, boyut = dar ? 11 : 12, pay = dar ? 30 : 56;
    // Eksenlerin anlamı olmadığı için dar ekranda harita 90 derece çevrilir (geniş yayılım dikey olur).
    const ham = h.kaynaklar.map((k) => (dar ? [k.y, k.x] : [k.x, k.y]));
    const sinir = [0, 1].map((e) => [Math.min(...ham.map((p) => p[e])), Math.max(...ham.map((p) => p[e]))]);
    // İki eksende aynı ölçek: uzaklıklar okunur kalsın.
    const olcek = Math.min((W - 2 * pay) / (sinir[0][1] - sinir[0][0] || 1), (H - 2 * pay) / (sinir[1][1] - sinir[1][0] || 1));
    const yer = (v, e, boy) => boy / 2 + (v - (sinir[e][0] + sinir[e][1]) / 2) * olcek;
    const noktalar = h.kaynaklar.map((k, i) => ({ k, i, ad: kisa(k), x: yer(ham[i][0], 0, W), y: yer(ham[i][1], 1, H) }));
    etiketle(noktalar, W, H, boyut);

    const secili = h.kaynaklar.findIndex((k) => k.id === D.secili);
    const komsular = secili < 0 ? [] : enBenzer(h, secili, 3);
    const geride = (i) => secili >= 0 && i !== secili && !komsular.includes(i);
    const baglar = komsular.map((j) => svg("line", {
      class: "bz-bag", x1: noktalar[secili].x, y1: noktalar[secili].y, x2: noktalar[j].x, y2: noktalar[j].y,
      "stroke-width": 1 + Math.max(cift(h, secili, j).phi, 0) * 8,
    }));

    const ogeler = noktalar.map((p) => {
      const ilk = enBenzer(h, p.i, 1)[0];
      const metin = `${p.k.ad} (${sahiplikAdi(p.k)}): ${A.sayi(p.k.verdi)} olay verdi. En benzer: ${h.kaynaklar[ilk].ad} (φ ${ondalik(cift(h, p.i, ilk).phi)}).`;
      const { kutu, uzak } = p.etiket;
      const sec = () => secildi(D.secili === p.k.id ? "" : p.k.id);
      return svg("g", {
        class: `bz-nokta${geride(p.i) ? " bz-geri" : ""}`, tabindex: 0, role: "button", "data-kaynak": p.k.id,
        "aria-label": metin, "aria-pressed": String(p.i === secili), onclick: sec,
        onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sec(); } },
      },
      svg("title", { metin }),
      uzak > 9 && svg("line", { class: "bz-kilavuz", x1: p.x, y1: p.y, x2: Math.max(kutu.x, Math.min(p.x, kutu.x + kutu.w)), y2: Math.max(kutu.y, Math.min(p.y, kutu.y + kutu.h)) }),
      svg("circle", { class: "bz-hedef", cx: p.x, cy: p.y, r: 13 }),
      isaret(p.k.sahiplik, p.x, p.y, p.i === secili ? 8 : 6.5),
      svg("text", { class: "bz-ad", x: kutu.x + 1, y: kutu.y + kutu.h - 3, "font-size": boyut, metin: p.ad }));
    });
    return svg("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": "Kaynak benzerlik haritası; ayrıntı aşağıdaki tablolarda" }, baglar, ogeler);
  }

  function haritaBolumu(kutu, d, h) {
    const kart = A.bolum(kutu, "Benzerlik haritası",
      "Aynı olayları sık veren kaynaklar haritada olabildiğince birbirine yakın yerleştirilir. Bir noktaya basınca en benzer üç kaynağına çizgi çekilir.");
    const alan = A.el("div", { class: "bz-alan" });
    const ayrinti = A.el("p", { class: "dipnot", "aria-live": "polite" });
    let secici = null;

    function ciz() {
      const odak = alan.contains(document.activeElement) && document.activeElement.dataset.kaynak;
      alan.replaceChildren(haritaSvg(h, alan.clientWidth, sec));
      if (odak) alan.querySelector(`[data-kaynak="${odak}"]`)?.focus();
      const i = h.kaynaklar.findIndex((k) => k.id === D.secili);
      if (i < 0) { ayrinti.textContent = ""; return; }
      const k = h.kaynaklar[i];
      const liste = enBenzer(h, i, 3).map((j) => `${h.kaynaklar[j].ad} (φ ${ondalik(cift(h, i, j).phi)}, ${A.sayi(cift(h, i, j).ortak)} ortak olay)`);
      ayrinti.textContent = `${k.ad}: en benzer ${liste.join("; ")}. En benzer kaynak, yeniden örneklemelerin ${yuzde(k.en_yakin_destek)} kadarında aynı çıktı.`;
    }
    function sec(id) {
      D.secili = id;
      secici.value = id;
      ciz();
    }

    if (!h.kaynaklar.some((k) => k.id === D.secili)) D.secili = "";
    secici = A.secim(kart, {
      etiket: "Kaynağı vurgula", deger: D.secili,
      secenekler: [["", "Hiçbiri"], ...[...h.kaynaklar].sort((a, b) => a.ad.localeCompare(b.ad, "tr")).map((k) => [k.id, k.ad])],
      degisince: sec,
    });
    kart.append(alan, ayrinti);
    sahiplikLejanti(kart, h.kaynaklar);
    dipnot(kart, `Eksenlerin ve yönün anlamı yoktur; yalnızca noktaların birbirine göre uzaklığı okunur, harita bir günden diğerine dönmüş ya da aynalanmış görünebilir. İki boyut bütün benzerlikleri gösteremez: stress-1 = ${ondalik(h.gerilme)} (0 tam uyum; yaklaşık 0,20 ve üstü zayıf uyum sayılır) ve kaynakların ${yuzde(h.korunan)} kadarında en benzer kaynak haritada da en yakın ${d.ayar.komsu} komşudan biri. Bir yakınlığı aktarmadan önce aşağıdaki tablodan doğrulayın.`);
    genisligeUy(alan, ciz);
  }

  // ---------------------------------------------------------------- küme ağacı

  function agacSvg(h, genislik, bilgi) {
    const n = h.kaynaklar.length, W = Math.max(280, Math.min(genislik || 640, 860)), dar = W < 520;
    const satir = 22, boyut = dar ? 11 : 12, olc = yaziOlcer(boyut);
    const adGen = Math.ceil(Math.max(...h.kaynaklar.map((k) => olc(kisa(k))))) + 4;
    const x0 = adGen + 22, x1 = W - 34, H = n * satir + 46;
    const philer = h.agac.map((b) => b[2]);
    const ust = Math.ceil(Math.max(...philer) * 10 + 0.2) / 10, alt = Math.floor(Math.min(0, ...philer) * 10) / 10;
    const xYeri = (phi) => x0 + ((ust - phi) / (ust - alt || 1)) * (x1 - x0);

    const x = [], y = [], uyeler = [];
    h.yaprak.forEach((i, sira) => { x[i] = x0; y[i] = 6 + (sira + 0.5) * satir; uyeler[i] = [i]; });
    const dallar = h.agac.map(([a, b, phi, destek], no) => {
      const d = n + no, kok = no === h.agac.length - 1;
      x[d] = xYeri(phi);
      y[d] = (y[a] + y[b]) / 2;
      uyeler[d] = [...uyeler[a], ...uyeler[b]];
      const yol = `M${x[a]} ${y[a]}H${x[d]}V${y[b]}H${x[b]}`;
      const metin = `${uyeler[d].map((i) => h.kaynaklar[i].ad).join(", ")} · kümeler arası ortalama φ ${ondalik(phi)}`
        + (kok ? " · bütün kaynaklar" : ` · yeniden örneklemelerin ${yuzde(destek)} kadarında aynı küme`);
      return svg("g", null,
        svg("path", { class: `bz-dal${!kok && destek < GUCLU ? " bz-zayif" : ""}`, d: yol }),
        svg("path", { class: "bz-dal-hedef", d: yol, onclick: () => { bilgi.textContent = metin; } }, svg("title", { metin })),
        !kok && destek >= GUCLU && svg("text", { class: "bz-soluk-yazi bz-yuzde", x: x[d] + 3, y: y[d] - 3, metin: yuzde(destek) }));
    });
    const eksen = [];
    for (let v = Math.round(alt * 10); v <= Math.round(ust * 10); v++) {
      const px = xYeri(v / 10), atla = (x1 - x0) / ((ust - alt) * 10) < 30 && v % 2;
      eksen.push(svg("line", { class: "bz-izgara", x1: px, y1: 6, x2: px, y2: 6 + n * satir }),
        !atla && svg("text", { class: "bz-soluk-yazi", x: px, y: n * satir + 20, "text-anchor": "middle", metin: (v / 10).toLocaleString("tr-TR", { minimumFractionDigits: 1 }) }));
    }
    const yapraklar = h.kaynaklar.map((k, i) => svg("g", null,
      svg("title", { metin: `${k.ad} (${sahiplikAdi(k)})` }),
      svg("text", { class: "bz-ad", x: adGen, y: y[i] + 4, "text-anchor": "end", "font-size": boyut, metin: kisa(k) }),
      isaret(k.sahiplik, adGen + 11, y[i], 5)));
    return svg("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Kaynakların hiyerarşik küme ağacı" },
      eksen, dallar, yapraklar,
      svg("text", { class: "bz-soluk-yazi", x: (x0 + x1) / 2, y: H - 8, "text-anchor": "middle", metin: dar ? "Ortalama benzerlik (φ)" : "Birleşen kümeler arasındaki ortalama benzerlik (φ)" }));
  }

  function agacBolumu(kutu, d, h) {
    const kart = A.bolum(kutu, "Küme ağacı",
      "En benzer iki kaynak en solda birleşir; sonra en benzer kümeler birleşerek sağa doğru ilerler. Bir dala basınca kümenin üyeleri altta yazar.");
    const alan = A.el("div", { class: "bz-alan" });
    const bilgi = A.el("p", { class: "dipnot", "aria-live": "polite" });
    kart.append(alan, bilgi);
    sahiplikLejanti(kart, h.kaynaklar);
    dipnot(kart, `Yüzdeler sağlamlık göstergesidir: olaylar ${A.sayi(d.ayar.tekrar)} kez yeniden örneklendiğinde aynı kümenin kaç kez çıktığı. Yarıdan azında çıkan kümeler kesik çizilir ve yorumlanmamalıdır. Ağacın kofenetik korelasyonu ${ondalik(h.kofenetik)} (1 olsaydı ağaç bütün benzerlikleri eksiksiz yansıtırdı). Dalların üstten alta sırasının anlamı yoktur.`);
    genisligeUy(alan, () => alan.replaceChildren(agacSvg(h, alan.clientWidth, bilgi)));
  }

  // ---------------------------------------------------------------- tablolar

  function yakinTablo(kutu, d, h) {
    const kart = A.bolum(kutu, "En benzer kaynaklar",
      "Parantezde φ benzerliği ve iki kaynağın da verdiği olay sayısı. “Aynı çıkma”: yeniden örneklemelerin kaçında birinci sıradaki kaynak değişmedi.");
    A.tablo(kart, {
      aciklama: "Her kaynağa en benzer üç kaynak",
      sutunlar: [{ ad: "Kaynak" }, { ad: "Sahiplik" }, { ad: "Verdiği olay", sayi: true }, { ad: "Gözlenen olay", sayi: true },
        { ad: "En benzer" }, { ad: "İkinci" }, { ad: "Üçüncü" }, { ad: "Aynı çıkma", sayi: true }],
      satirlar: h.kaynaklar.map((k, i) => ({ k, i })).sort((a, b) => a.k.ad.localeCompare(b.k.ad, "tr")).map(({ k, i }) => [
        k.ad, sahiplikAdi(k), k.verdi, k.gozlenen,
        ...enBenzer(h, i, 3).map((j) => {
          const c = cift(h, i, j);
          return { metin: `${h.kaynaklar[j].ad} (${ondalik(c.phi)} · ${A.sayi(c.ortak)})`, deger: c.phi, baslik: ciftMetni(h, i, j) };
        }),
        { metin: yuzde(k.en_yakin_destek), deger: k.en_yakin_destek },
      ]),
    });
  }

  function isiTablo(kutu, h) {
    const kart = A.bolum(kutu, "Bütün çiftler",
      "Sayılar φ × 100’dür. Mavi: rastlantıdan beklenenden sık aynı olayda; turuncu: seyrek. Sıra küme ağacındaki gibidir. Hücreye basınca döküm altta yazar.");
    const ayrinti = A.el("p", { class: "dipnot", "aria-live": "polite" });
    const hucre = (i, j) => {
      if (i === j) return A.el("td", { class: "bz-kendi" });
      const { phi } = cift(h, i, j), metin = ciftMetni(h, i, j);
      const guc = Math.round(Math.min(Math.abs(phi) / ISI_TAVAN, 1) * 65);
      return A.el("td", {
        style: `background:color-mix(in srgb, var(--seri-${phi < 0 ? 2 : 1}) ${guc}%, var(--yuzey-2))`, title: metin,
        metin: String(Math.round(phi * 100) || 0), onclick: () => { ayrinti.textContent = metin; },
      });
    };
    kart.append(A.el("div", { class: "tablo-sar" }, A.el("table", { class: "bz-isi", "aria-label": "Kaynak çiftlerinin phi benzerliği, yüzle çarpılmış" },
      A.el("thead", null, A.el("tr", null, A.el("th"), h.yaprak.map((i) => A.el("th", { scope: "col" }, A.el("span", { metin: kisa(h.kaynaklar[i]) }))))),
      A.el("tbody", null, h.yaprak.map((i) => A.el("tr", null, A.el("th", { scope: "row", metin: kisa(h.kaynaklar[i]) }), h.yaprak.map((j) => hucre(i, j))))))), ayrinti);
  }

  function disaridaBolumu(kutu, d, h) {
    if (!h.disarida.length && !h.kapsam_disi.length) return;
    const kart = A.bolum(kutu, "Haritada olmayan kaynaklar");
    const neden = {
      az: (k) => `${A.sayi(k.verdi)} olay verdi; haritaya girmek için en az ${d.ayar.en_az_verdi} gerekiyor`,
      ortak: () => "öbür kaynaklarla birlikte gözlenebildiği olay az (okuma boşlukları)",
      harita: (k) => `${A.sayi(k.verdi)} olay verdi; harita henüz çizilemiyor`,
    };
    if (h.disarida.length) {
      kart.append(A.el("ul", { class: "bz-liste" }, h.disarida.map((k) => A.el("li", null, A.el("b", { metin: `${k.ad}: ` }), neden[k.neden](k)))));
    }
    if (h.kapsam_disi.length) dipnot(kart, `Kapsamı farklı olduğu için hiç alınmayanlar: ${h.kapsam_disi.join(", ")}. Yalnız ekonomi, savunma ya da analiz yayımlayan kaynak bu yüzden uzak görünürdü.`);
  }

  // ---------------------------------------------------------------- panel

  A.kaydet({
    id: "benzerlik",
    ad: "Benzerlik haritası",
    aciklama: "Hangi kaynaklar aynı olayları haberleştiriyor? Yalnızca olay seçimine bakılır; haberin nasıl anlatıldığı ölçülmez. Günde bir kez hesaplanır.",
    async ciz(kutu) {
      const d = await A.veri("benzerlik");
      A.kunye(kutu, d);
      kutu.append(A.el("p", { class: "uyari-notu" }, A.el("b", { metin: "Benzer olayları haberleştiren kaynaklar yakın görünür; yakınlık ideolojik benzerlik anlamına gelmez." }),
        " Ortak sahiplik, aynı ajans metni, uzmanlık alanı ve listelerin uzunluğu da yakınlık yaratır."));

      const icerik = A.el("div", { class: "panel-icerik" });
      function cizdir() {
        A.temizle(icerik);
        const h = d.haritalar.find((x) => x.dil === D.dil);
        if (!h.kaynaklar) {
          A.birikiyor(icerik, d.pencere.baslangic, `Harita için en az ${d.ayar.en_az_olay} ortak olay ve ${d.ayar.en_az_nokta} kaynak (her biri en az ${d.ayar.en_az_verdi} olay) gerekiyor; şu an ${A.sayi(h.olay)} olay var.`);
          disaridaBolumu(icerik, d, h);
          return;
        }
        const [ilk, son] = [A.gun(h.ilk_olay), A.gun(h.son_olay)];
        A.istatistikler(icerik, [
          { etiket: "Karşılaştırılan olay", deger: A.sayi(h.olay), not: `Haritadaki yayınlardan en az ${d.ayar.en_az_veren} tanesinin verdiği` },
          { etiket: "Haritadaki kaynak", deger: A.sayi(h.kaynaklar.length), not: `En az ${d.ayar.en_az_verdi} olay veren` },
          { etiket: "Olayların ilk haberi", deger: ilk === son ? ilk : `${ilk} – ${son}`, not: `En az ${d.ayar.olgun_saat} saat geçmiş olaylar` },
        ]);
        if (h.olay < d.ayar.az_veri) {
          icerik.append(A.el("p", { class: "uyari-notu", metin: `Veri henüz az (${A.sayi(h.olay)} olay; ${A.sayi(d.ayar.az_veri)} altı). Yerleşim ve kümeler yeni günlerle büyük ölçüde değişebilir.` }));
        }
        haritaBolumu(icerik, d, h);
        agacBolumu(icerik, d, h);
        yakinTablo(icerik, d, h);
        isiTablo(icerik, h);
        disaridaBolumu(icerik, d, h);
      }

      if (!d.haritalar.some((h) => h.dil === D.dil)) D.dil = (d.haritalar.find((h) => h.kaynaklar) || d.haritalar[0]).dil;
      A.secim(kutu, {
        etiket: "Yayınlar", deger: D.dil,
        secenekler: d.haritalar.map((h) => [h.dil, h.kaynaklar ? h.ad : `${h.ad} (veri birikiyor)`]),
        degisince: (v) => { D.dil = v; D.secili = ""; cizdir(); },
      });
      kutu.append(icerik);
      cizdir();
    },
  });
})();
