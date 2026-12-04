// NewsESF analiz sayfalarının ortak altyapısı: panel kaydı ve seçici, veri yükleme, grafik sarmalayıcı,
// tablo ve özet yardımcıları, renkler ve tema.
//
// Yeni panel: analiz/<modul>.js dosyasında
//   ANALIZ.kaydet({ id: "<modul>", ad: "...", aciklama: "...", async ciz(kutu) { ... } });
// çağrılır ve analiz.html'e tek bir <script> satırı eklenir. "id", metodoloji.html'deki bölümün de kimliğidir.
// Haber başlığı gibi dışarıdan gelen metinler innerHTML'e değil, ANALIZ.el() ile metin olarak yazılır.
const ANALIZ = (() => {
  "use strict";

  const ESKI_SAAT = 36; // Bundan eski analiz çıktısı için uyarı gösterilir
  const DILIM = "Europe/Istanbul";
  const SAHIPLIK = {
    kamu: "kamu", ozel: "özel", "bagimsiz-dijital": "bağımsız dijital",
    "yabanci-kamu": "yabancı kamu", "yabanci-ozel": "yabancı özel", belirsiz: "belirsiz",
  };
  const KAPSAM = { genel: "genel", dunya: "dünya", ekonomi: "ekonomi", savunma: "savunma", analiz: "analiz" };

  const paneller = [];
  let grafikler = [];

  const $ = (secici) => document.querySelector(secici);

  // ---------------------------------------------------------------- DOM

  // el("p", { class: "x", metin: "...", onclick: f }, çocuk, [çocuklar], "metin")
  function el(etiket, ozellikler, ...icerik) {
    const dugum = document.createElement(etiket);
    for (const [ad, deger] of Object.entries(ozellikler || {})) {
      if (deger == null || deger === false) continue;
      if (ad.startsWith("on")) dugum.addEventListener(ad.slice(2), deger);
      else if (ad === "metin") dugum.textContent = deger;
      else dugum.setAttribute(ad, deger === true ? "" : deger);
    }
    for (const cocuk of icerik.flat()) if (cocuk != null && cocuk !== false) dugum.append(cocuk);
    return dugum;
  }

  // ---------------------------------------------------------------- biçim

  const bicim = (secenek) => new Intl.DateTimeFormat("tr-TR", { timeZone: DILIM, ...secenek });
  const zamanBicim = bicim({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const tarihBicim = bicim({ day: "numeric", month: "long", year: "numeric" });
  const gunBicim = bicim({ day: "numeric", month: "short" });
  // "YYYY-MM-DD" biçimindeki günler öğlene sabitlenir; saat dilimi günü kaydırmasın.
  const anaCevir = (t) => new Date(t.length === 10 ? `${t}T12:00:00+03:00` : t);
  const zaman = (t) => (t ? zamanBicim.format(anaCevir(t)) : "—");
  const tarih = (t) => (t ? tarihBicim.format(anaCevir(t)) : "—");
  const gun = (t) => (t ? gunBicim.format(anaCevir(t)) : "—");
  const sayi = (n, basamak = 0) => (n == null ? "—" : n.toLocaleString("tr-TR", { maximumFractionDigits: basamak }));

  function sure(dk) {
    if (dk == null) return "—";
    if (dk < 60) return `${dk} dk`;
    const saat = Math.floor(dk / 60), kalan = dk % 60;
    if (saat < 48) return kalan ? `${saat} sa ${kalan} dk` : `${saat} sa`;
    return `${Math.round(saat / 24)} gün`;
  }

  // ---------------------------------------------------------------- veri

  const onbellek = new Map();

  function indir(yol) {
    if (!onbellek.has(yol)) {
      const soz = fetch(yol, { cache: "no-cache" }).then((yanit) => {
        if (yanit.ok) return yanit.json();
        const yok = yanit.status === 404; // Henüz üretilmemiş veri hata sayılmaz (goster)
        throw Object.assign(new Error(yok ? "Bu veri henüz üretilmedi." : `Veri indirilemedi (HTTP ${yanit.status}).`), { yok });
      });
      soz.catch(() => onbellek.delete(yol));
      onbellek.set(yol, soz);
    }
    return onbellek.get(yol);
  }

  const veri = (modul) => indir(`veri/analiz/${modul}.json`); // toplayici/analiz/<modul>.py çıktısı
  const haberler = () => indir("veri/haberler.json");         // Canlı veri (son 7 gün, büyük dosya)

  // ---------------------------------------------------------------- renkler

  const css = (ad) => getComputedStyle(document.documentElement).getPropertyValue(ad).trim();
  const SERI_SAYISI = 8; // stil.css'teki --seri-1..8; sıra renk körlüğüne göre seçildi, karıştırmayın
  const renk = (sira = 0) => css(`--seri-${(sira % SERI_SAYISI) + 1}`);

  // Her kaynağın yeri sabittir. İlk sekizi düz çizgidir; sonraki sekizliler aynı renkleri başka çizgi ve
  // işaretle kullanır, çünkü bu kadar kaynak yalnızca renkle ayrılamaz. Yeni kaynağı listenin sonuna ekleyin.
  const KAYNAK_SIRASI = [
    "aa", "trthaber", "hurriyet", "sozcu", "sabah", "birgun", "yenisafak", "evrensel",
    "ntv", "cnnturk", "milliyet", "cumhuriyet", "haberturk", "t24", "star", "karar",
    "bianet", "medyascope", "diken", "ekonomim", "bbc", "dw", "euronews", "indyturk",
    "defenceturk", "savunmasanayist", "harici", "bbc-world", "nyt", "guardian", "aljazeera", "politico-eu",
    "defensenews", "breakingdefense", "kyivindependent", "almonitor", "foreignpolicy", "warontherocks",
  ];
  const CIZGILER = [[], [7, 4], [2, 3], [10, 3, 2, 3], [14, 5]];
  const NOKTALAR = ["circle", "rect", "triangle", "rectRot", "crossRot"];

  // { renk, kesik, nokta }: grafik() serisine doğrudan yayılabilir.
  function kaynakStili(id) {
    let sira = KAYNAK_SIRASI.indexOf(id);
    if (sira < 0) sira = [...id].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 997, 0);
    const tur = Math.floor(sira / SERI_SAYISI) % CIZGILER.length;
    return { renk: renk(sira), kesik: CIZGILER[tur], nokta: NOKTALAR[tur] };
  }

  // ---------------------------------------------------------------- yapı taşları

  function bolum(kutu, baslik, aciklama) {
    const kart = el("section", { class: "panel-kart" }, el("h2", { metin: baslik }),
      aciklama && el("p", { class: "aciklama", metin: aciklama }));
    kutu.append(kart);
    return kart;
  }

  // [{ etiket, deger, not }]
  function istatistikler(kutu, liste) {
    kutu.append(el("div", { class: "istatistikler" }, liste.map((i) => el("div", { class: "istatistik" },
      el("span", { metin: i.etiket }), el("b", { metin: i.deger }), i.not && el("small", { metin: i.not })))));
  }

  function bos(kutu, baslik, metin) {
    kutu.append(el("p", { class: "bos" }, el("b", { metin: baslik }), metin || ""));
  }

  // Grafik çizmeye yetmeyen veri için; "neden" neyin eksik olduğunu söyler.
  function birikiyor(kutu, baslangic, neden) {
    const ne = baslangic ? `Başlangıç: ${tarih(baslangic)}.` : neden ? "" : "Henüz veri yok.";
    bos(kutu, "Veri birikiyor", [ne, neden].filter(Boolean).join(" "));
  }

  // Analiz çıktısının penceresi ve üretim zamanı; eskiyse uyarı.
  function kunye(kutu, d) {
    const p = d.pencere || {};
    const parcalar = [];
    if (p.baslangic && p.bitis) parcalar.push(`Pencere: ${gun(p.baslangic)} – ${gun(p.bitis)}`);
    if (p.haber != null) parcalar.push(`${sayi(p.haber)} haber`);
    parcalar.push(`Üretim: ${zaman(d.uretim)} (Türkiye saati)`);
    kutu.append(el("p", { class: "kunye", metin: parcalar.join(" · ") }));
    if (Date.now() - Date.parse(d.uretim) > ESKI_SAAT * 3600e3) {
      kutu.append(el("p", { class: "uyari-notu", metin: `Bu sonuç ${ESKI_SAAT} saatten eski; son çalışmalarda üretilememiş olabilir.` }));
    }
  }

  // secenekler: [[deger, ad]]
  function secim(kutu, { etiket, secenekler, deger, degisince }) {
    const kutucuk = el("select", { onchange: (e) => degisince(e.target.value) },
      secenekler.map(([d, ad]) => el("option", { value: d, metin: ad })));
    if (deger != null) kutucuk.value = deger;
    kutu.append(el("label", { class: "secim-satiri" }, el("span", { metin: etiket }), kutucuk));
    return kutucuk;
  }

  // [{ ad, renk | sinif, simge }]
  function lejant(kutu, ogeler) {
    kutu.append(el("ul", { class: "lejant" }, ogeler.map((o) => el("li", null,
      el("span", { class: `ornek ${o.sinif || ""}`, style: o.renk && `background:${o.renk}`, "aria-hidden": "true", metin: o.simge || "" }),
      o.ad))));
  }

  // Yana kayan tablonun kabı: klavyeyle odaklanıp ok tuşlarıyla kaydırılabilir. Adı tablonun aria-label'ıdır.
  const kayanTablo = (tabloDugumu) => el("div",
    { class: "tablo-sar", tabindex: "0", role: "region", "aria-label": `${tabloDugumu.getAttribute("aria-label")} (kaydırılabilir)` }, tabloDugumu);

  // sutunlar: [{ ad, sayi }]. Hücre: metin, sayı ya da { metin | dugum, deger (sıralama), baslik, sinif }.
  // Sütun başlığına basınca sıralar.
  function tablo(kutu, { sutunlar, satirlar, aciklama }) {
    const govde = el("tbody");
    const nesneMi = (h) => h != null && typeof h === "object";
    const deger = (h) => (nesneMi(h) ? h.deger ?? h.metin : h);
    const yaz = (liste) => govde.replaceChildren(...liste.map((satir) => el("tr", null, satir.map((h, i) => {
      const o = nesneMi(h) ? h : { metin: typeof h === "number" ? sayi(h, 1) : h };
      return el("td", { class: `${sutunlar[i].sayi ? "sayi-hucre" : ""} ${o.sinif || ""}`.trim() || null, title: o.baslik },
        o.dugum || (o.metin ?? "—"));
    }))));
    let sirali = null;
    const basliklar = sutunlar.map((s, i) => el("th", { scope: "col", class: s.sayi ? "sayi-hucre" : null },
      el("button", {
        type: "button", metin: s.ad, title: "Sırala",
        onclick() {
          const yon = sirali && sirali.i === i ? -sirali.yon : s.sayi ? -1 : 1;
          sirali = { i, yon };
          basliklar.forEach((b, j) => (j === i ? b.setAttribute("aria-sort", yon > 0 ? "ascending" : "descending") : b.removeAttribute("aria-sort")));
          yaz([...satirlar].sort((a, b) => {
            const x = deger(a[i]), y = deger(b[i]);
            if (x == null || y == null) return (x == null) - (y == null); // Boşlar sonda
            return yon * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "tr"));
          }));
        },
      })));
    yaz(satirlar);
    kutu.append(el("div", { class: "tablo-sar" },
      el("table", { class: "veri-tablo", "aria-label": aciklama }, el("thead", null, el("tr", null, basliklar)), govde)));
  }

  // ---------------------------------------------------------------- grafik (Chart.js)

  // Chart.js'i sayfanın temasıyla kurar; panel değişince grafik yok edilir.
  function chart(kutu, ayar, yukseklik = 260, aciklama = "") {
    const C = window.Chart;
    if (!C) {
      bos(kutu, "Grafik çizilemedi", "Grafik kütüphanesi yüklenemedi.");
      return null;
    }
    C.defaults.font.family = css("--yazi");
    C.defaults.font.size = 12;
    C.defaults.color = css("--ikincil");
    C.defaults.borderColor = css("--izgara");
    const tuval = el("canvas", { role: "img", "aria-label": aciklama });
    kutu.append(el("div", { class: "grafik-alani", style: `height:${yukseklik}px` }, tuval));
    const grafik = new C(tuval, ayar);
    grafikler.push(grafik);
    return grafik;
  }

  // Bir kabı, içindeki grafikleri de yok ederek boşaltır (seçim değişince yeniden çizmek için).
  function temizle(kap) {
    grafikler = grafikler.filter((g) => !(kap.contains(g.canvas) && (g.destroy(), true)));
    kap.replaceChildren();
  }

  /* Çizgi ve sütun grafiği; altına aynı verinin tablosunu da ekler.
     a = { tur: "bar" | "line", etiketler, seriler: [{ ad, degerler, renk, kesik, nokta }], yatay, yigin,
           yukseklik, birim, sutunAdi, aciklama, ipucu: (i) => [satır], ekSutunlar: [{ ad, degerler }] (tabloya) }
     En fazla 8 renk ayırt edilir; daha çok seri için kaynakStili() ya da ayrı küçük grafikler kullanın. */
  function grafik(kutu, a) {
    const yatay = !!a.yatay, cizgi = a.tur === "line";
    const birim = a.birim ? ` ${a.birim}` : "";
    const kumeler = a.seriler.map((s, i) => {
      const r = s.renk || renk(i);
      return cizgi
        ? {
          label: s.ad, data: s.degerler, borderColor: r, backgroundColor: r, borderWidth: 2, borderDash: s.kesik || [],
          pointStyle: s.nokta || "circle", pointRadius: s.degerler.length > 31 ? 0 : 3, pointHoverRadius: 5,
          borderJoinStyle: "round", borderCapStyle: "round",
        }
        : {
          label: s.ad, data: s.degerler, backgroundColor: r, maxBarThickness: 24, borderRadius: 4,
          borderColor: css("--yuzey"), borderWidth: a.yigin ? { top: 2 } : 0,
        };
    });
    const degerEkseni = {
      beginAtZero: true, stacked: !!a.yigin, grid: { color: css("--izgara") }, border: { display: false },
      ticks: { precision: 0, callback: (v) => sayi(v, 1) },
      title: { display: !!a.birim, text: a.birim },
    };
    const adEkseni = {
      stacked: !!a.yigin, grid: { display: false }, border: { color: css("--eksen") },
      ticks: { maxRotation: 0, autoSkip: !yatay, autoSkipPadding: 14 },
    };
    const geriCagrilar = {
      label: (c) => ` ${sayi(c.parsed[yatay ? "x" : "y"], 1)}${birim}${a.seriler.length > 1 ? ` · ${c.dataset.label}` : ""}`,
    };
    if (a.ipucu) geriCagrilar.afterBody = (ogeler) => a.ipucu(ogeler[0].dataIndex);
    chart(kutu, {
      type: cizgi ? "line" : "bar",
      data: { labels: a.etiketler, datasets: kumeler },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, indexAxis: yatay ? "y" : "x",
        interaction: { mode: "index", intersect: false, axis: yatay ? "y" : "x" },
        scales: yatay ? { x: degerEkseni, y: adEkseni } : { x: adEkseni, y: degerEkseni },
        plugins: {
          legend: { display: a.seriler.length > 1, position: "bottom", labels: { usePointStyle: cizgi, boxWidth: 12, boxHeight: 12 } },
          tooltip: { callbacks: geriCagrilar },
        },
      },
    }, a.yukseklik, a.aciklama);

    const sutunlar = [...a.seriler, ...(a.ekSutunlar || [])];
    const ayrinti = el("details", { class: "tablo-ikizi" }, el("summary", { metin: "Tablo olarak göster" }));
    ayrinti.addEventListener("toggle", () => {
      if (!ayrinti.open || ayrinti.querySelector("table")) return;
      tablo(ayrinti, {
        aciklama: a.aciklama,
        sutunlar: [{ ad: a.sutunAdi || "" }, ...sutunlar.map((s) => ({ ad: s.ad, sayi: true }))],
        satirlar: a.etiketler.map((e, i) => [{ metin: e, deger: i }, ...sutunlar.map((s) => s.degerler[i])]),
      });
    });
    kutu.append(ayrinti);
  }

  // ---------------------------------------------------------------- tema

  const TEMA_SIMGE = {
    "": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  };

  function temaOku() {
    try { return JSON.parse(localStorage.getItem("newsesf.tema")) || ""; } catch (e) { return ""; }
  }

  // Ana sayfayla aynı ayar (uygulama.js). Grafik renkleri tema ile değiştiği için panel yeniden çizilir.
  function temaKur() {
    const dugme = $("#temaDugme");
    if (!dugme) return;
    let tema = temaOku();
    const yaz = () => {
      dugme.innerHTML = TEMA_SIMGE[tema] || TEMA_SIMGE[""];
      dugme.title = `Tema: ${tema === "dark" ? "koyu" : tema === "light" ? "açık" : "sistem"}`;
      dugme.setAttribute("aria-label", `${dugme.title}. Temayı değiştir`);
    };
    dugme.addEventListener("click", () => {
      const sira = ["", "light", "dark"];
      tema = sira[(sira.indexOf(tema) + 1) % sira.length];
      try { localStorage.setItem("newsesf.tema", JSON.stringify(tema)); } catch (e) { /* gizli sekme vb. */ }
      if (tema) document.documentElement.dataset.theme = tema; else delete document.documentElement.dataset.theme;
      yaz();
      if ($("#panel")) goster();
    });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if ($("#panel")) goster(); });
    yaz();
  }

  // ---------------------------------------------------------------- paneller

  // Grafik yazıları web yazı tipi gelmeden ölçülürse eksen etiketleri kırpılıyor; en çok 2 sn beklenir.
  const yaziHazir = Promise.race([
    document.fonts.load('12px "Plus Jakarta Sans"', "ağşİı0").catch(() => {}),
    new Promise((bitti) => setTimeout(bitti, 2000)),
  ]);

  function kaydet(panel) {
    paneller.push(panel);
  }

  // Adres: analiz.html#<id> (ardından "/..." panele özel durum olabilir).
  function goster() {
    const istenen = location.hash.slice(1).split("/")[0];
    const panel = paneller.find((p) => p.id === istenen) || paneller[0];
    if (!panel) return;
    grafikler.forEach((g) => g.destroy());
    grafikler = [];
    const secici = $("#panelSecici");
    for (const bag of secici.children) {
      const secili = bag.dataset.panel === panel.id;
      bag.toggleAttribute("data-secili", secili);
      if (secili) { bag.setAttribute("aria-current", "page"); secici.scrollLeft = bag.offsetLeft - secici.offsetLeft - 16; }
      else bag.removeAttribute("aria-current");
    }
    document.title = `${panel.ad} · NewsESF Analiz`;
    $("#panelAd").textContent = panel.ad;
    $("#panelAciklama").textContent = panel.aciklama;
    $("#panelYontem").href = `metodoloji.html#${panel.id}`;
    const bekle = el("p", { class: "bos", metin: "Yükleniyor…" });
    const kutu = el("div", { class: "panel-icerik" });
    $("#panel").replaceChildren(bekle, kutu);
    yaziHazir
      .then(() => panel.ciz(kutu))
      .catch((hata) => {
        if (hata.yok) return bos(kutu, "Veri birikiyor", "Bu panelin sonuçları henüz üretilmedi; bir sonraki toplama çalışmasından sonra görünür.");
        console.error(hata);
        bos(kutu, "Panel yüklenemedi", hata.message);
      })
      .finally(() => {
        bekle.remove();
        // Bitmeden panel değiştirilen çizimlerin sayfaya girmeyen grafikleri.
        grafikler = grafikler.filter((g) => g.canvas.isConnected || (g.destroy(), false));
      });
  }

  // Panel dosyaları bu dosyadan sonra yüklendiği için sayfa hazır olunca başlar.
  document.addEventListener("DOMContentLoaded", () => {
    temaKur();
    // "İçeriğe geç": adresteki # panel seçimi için kullanıldığından değiştirilmez, yalnız odak taşınır.
    const atla = $(".atla");
    if (atla) atla.addEventListener("click", (e) => { e.preventDefault(); $("#icerik").focus(); });
    if (!$("#panel")) return; // Yöntem sayfası ve araştırma masası yalnızca yardımcıları kullanır
    $("#panelSecici").replaceChildren(...paneller.map((p) => el("a", { href: `#${p.id}`, "data-panel": p.id, metin: p.ad })));
    addEventListener("hashchange", goster);
    goster();
  });

  return {
    kaydet, veri, haberler, el, zaman, tarih, gun, sayi, sure, css, renk, kaynakStili,
    bolum, istatistikler, bos, birikiyor, kunye, secim, lejant, tablo, kayanTablo, grafik, temizle,
    SAHIPLIK, KAPSAM,
  };
})();
