// Aktör görünürlüğü paneli: veri/analiz/aktor.json (toplayici/analiz/aktor.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const EN_COK_CIZGI = 6;
  const EN_COK_CIP = 24;
  const TEK_KAYNAK_EN_AZ = 5; // Tek kaynak grafiğinde bir günün payı için en az haber
  const SIRA_ADIMI = 15;      // Sıralamada ilk gösterilen ve "daha fazla" ile eklenen aktör
  const SUTUN = 12;           // Isı haritasındaki aktör
  const ISI_EN_AZ_ANMA = 5;   // "Başlıkta olma oranı" için kaynakta aktörü anan en az haber

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = {
    seri: "g:tr-genel", donem: "7", tur: "", adet: SIRA_ADIMI,
    cizgiSeri: "g:tr-genel", secili: null /* aktör sırası -> renk sırası */,
    isiDonem: "7", isiTur: "", olcu: "pay",
    ciftDil: "tr", ciftDonem: "7", ciftTur: "tum",
  };

  // Yalnızca bu panelin biçimleri
  document.head.append(A.el("style", { metin: `
    .aktor-secimler { display: flex; flex-wrap: wrap; gap: 0 18px; }
    .aktor-secimler .secim-satiri { min-width: 0; max-width: 100%; } /* Uzun seçenek adı mobilde sayfayı taşırmasın */
    .aktor-liste { display: grid; gap: 8px; margin: 12px 0 0; padding: 0; list-style: none; }
    .aktor-liste li { display: grid; grid-template-columns: minmax(0, 210px) minmax(0, 1fr) 52px; align-items: center; gap: 3px 10px; }
    .aktor-liste b { font-size: 13.5px; font-weight: 700; overflow-wrap: anywhere; }
    .aktor-cubuk { display: flex; gap: 2px; height: 12px; }
    .aktor-cubuk i { display: block; min-width: 2px; height: 100%; }
    .aktor-cubuk i:last-child { border-radius: 0 4px 4px 0; }
    .aktor-baslikta { background: var(--seri-1); }
    .aktor-ozette { background: var(--seri-2); }
    .aktor-pay { font-size: 13px; font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; }
    .aktor-liste small { grid-column: 2 / -1; color: var(--soluk); font-size: 12px; }
    .aktor-dugme { margin-top: 12px; padding: 7px 16px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font-weight: 700; cursor: pointer; }
    .aktor-cipler { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; }
    .aktor-cip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border: 1px solid var(--cizgi); border-radius: 999px; background: var(--yuzey); color: var(--ikincil); font-size: 12.5px; font-weight: 600; cursor: pointer; }
    .aktor-cip[aria-pressed="true"] { border-color: var(--metin); color: var(--metin); }
    .aktor-cip:disabled { opacity: .45; cursor: default; }
    .aktor-cip i { width: 10px; height: 10px; border-radius: 3px; }
    .aktor-isi { border-collapse: separate; border-spacing: 2px; font-size: 12px; }
    .aktor-isi thead th { vertical-align: bottom; color: var(--ikincil); font-weight: 600; }
    .aktor-isi thead th span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; }
    .aktor-isi tbody th { position: sticky; left: 0; z-index: 1; padding-right: 8px; background: var(--yuzey); font-weight: 600; text-align: left; white-space: nowrap; }
    .aktor-isi td { min-width: 30px; height: 24px; padding: 0 3px; border-radius: 4px; text-align: center; font-variant-numeric: tabular-nums; cursor: pointer; }
    .aktor-isi td.sayi { min-width: 44px; color: var(--soluk); text-align: right; cursor: default; }
    .aktor-isi tr.ortalama th, .aktor-isi tr.ortalama td { font-weight: 800; }
    .aktor-isi tr.ara th { padding-top: 10px; color: var(--soluk); font-size: 11.5px; }
    .aktor-cift { min-width: 170px; font-weight: 700; }
    .aktor-ornekler summary { cursor: pointer; color: var(--ikincil); white-space: nowrap; }
    .aktor-ornekler ul { display: grid; gap: 4px; min-width: 240px; max-width: 360px; margin: 6px 0 0; padding-left: 16px; overflow-wrap: anywhere; }
    .aktor-ornekler a { color: var(--metin); text-decoration-color: var(--cizgi); text-underline-offset: 3px; }
    .aktor-ornekler small { color: var(--soluk); }
    @media (max-width: 640px) {
      .aktor-liste li { grid-template-columns: minmax(0, 1fr) 52px; }
      .aktor-liste b { grid-column: 1 / -1; }
      .aktor-liste small { grid-column: 1 / -1; }
    }
  ` }));

  const yuzde = (p, basamak = 1) => (p == null ? "—" : `%${A.sayi(p * 100, basamak)}`);
  const ortalama = (liste) => liste.reduce((t, x) => t + x, 0) / liste.length;
  const topla = (liste) => liste.reduce((t, x) => t + x, 0);
  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const bugun = (d) => d.gunler[d.gunler.length - 1];
  const sonGunler = (d, n) => d.gunler.map((_, i) => i).slice(-n);
  const donemSecenekleri = (d) => d.ayar.donemler.map((n) => [String(n), `Son ${n} gün`]);
  const turSecenekleri = (d) => [["", "Tümü"], ...d.turler.map((t) => [t.id, t.ad])];

  const seriSecenekleri = (d) => [
    ...d.gruplar.map((g) => [`g:${g.id}`, `${g.ad} (ortalama)`]),
    ...[...d.kaynaklar].sort((a, b) => a.ad.localeCompare(b.ad, "tr")).map((k) => [`k:${k.id}`, k.ad]),
  ];

  // ---------------------------------------------------------------- hesap

  const dizinler = new WeakMap(); // veri -> kaynak başına gün gün Map(aktör -> [başlıkta, yalnız özette])

  function dizin(d) {
    if (!dizinler.has(d)) {
      dizinler.set(d, new Map(d.kaynaklar.map((k) => [k.id, k.anilan.map((g) => new Map((g || []).map(([i, b, o]) => [i, [b, o]])))])));
    }
    return dizinler.get(d);
  }

  // Bir kaynağın verilen günlerdeki toplamı: { k, n, ozetli, adet: Map(aktör -> [b, o]) }
  function kaynakToplami(d, k, sira) {
    const adet = new Map();
    for (const g of sira) {
      for (const [i, [b, o]] of dizin(d).get(k.id)[g]) {
        const x = adet.get(i) || adet.set(i, [0, 0]).get(i);
        x[0] += b;
        x[1] += o;
      }
    }
    return { k, n: topla(sira.map((g) => k.haber[g] || 0)), ozetli: topla(sira.map((g) => k.ozetli[g] || 0)), adet };
  }

  /* Seçilen kaynak ya da grup için aktör payları. Grup payı, yeterli haberi olan kaynakların paylarının düz
     ortalamasıdır (en az 3 kaynak). Veri yetmezse null.
     { n, kaynak, ozetli, aktor: Map(aktör -> { b, o (pay), habers (aktörü anan haber) }) } */
  function seriOzeti(d, anahtar, sira, enAz) {
    const [tur, id] = anahtar.split(":");
    const grup = tur === "g" ? d.gruplar.find((g) => g.id === id) || d.gruplar[0] : null;
    const uyeler = d.kaynaklar.filter((k) => (grup ? grup.kaynaklar.includes(k.id) : k.id === id))
      .map((k) => kaynakToplami(d, k, sira)).filter((s) => s.n >= enAz);
    if (uyeler.length < (grup ? 3 : 1)) return null;
    const aktor = new Map();
    for (const s of uyeler) {
      for (const [i, [b, o]] of s.adet) {
        const x = aktor.get(i) || aktor.set(i, { b: 0, o: 0, haber: 0 }).get(i);
        x.b += b / s.n / uyeler.length;
        x.o += o / s.n / uyeler.length;
        x.haber += b + o;
      }
    }
    const n = topla(uyeler.map((s) => s.n));
    return { grup, n, kaynak: uyeler.length, ozetli: topla(uyeler.map((s) => s.ozetli)) / n, aktor };
  }

  const turde = (d, i, tur) => !tur || d.aktorler[i].tur === tur;
  const sirala = (d, ozet, tur) => [...ozet.aktor.entries()].filter(([i]) => turde(d, i, tur))
    .sort((a, b) => b[1].b + b[1].o - (a[1].b + a[1].o) || b[1].haber - a[1].haber);

  // ---------------------------------------------------------------- sıralama: başlıkta mı, özette mi

  function siraCiz(kutu, d) {
    const kart = A.bolum(kutu, "En görünür aktörler",
      "Seçilen kaynağın (ya da grubun) haberlerinin yüzde kaçında aktörün adı geçiyor? Çubuğun mavi kısmı adın başlıkta, turuncu kısmı yalnız özette geçtiği haberlerdir. Anılma olumlu ya da olumsuz bir anlam taşımaz.");
    const secimler = A.el("div", { class: "aktor-secimler" });
    const alan = A.el("div");

    function cizdir() {
      alan.replaceChildren();
      const sira = sonGunler(d, Number(D.donem));
      const ozet = seriOzeti(d, D.seri, sira, d.ayar.en_az_haber);
      if (!ozet) {
        return A.birikiyor(alan, d.pencere.ilk_haber, `Bu seçimde en az ${d.ayar.en_az_haber} haberi olan ${D.seri.startsWith("g:") ? "en az 3 kaynak" : "dönem"} yok.`);
      }
      const liste = sirala(d, ozet, D.tur);
      if (!liste.length) return alan.append(A.el("p", { metin: "Bu türdeki aktörler seçilen kaynakta bu dönemde taradığımız beslemelerde bulunamadı." }));
      const enBuyuk = liste[0][1].b + liste[0][1].o;
      A.lejant(alan, [{ ad: "Başlıkta", sinif: "aktor-baslikta" }, { ad: "Yalnız özette", sinif: "aktor-ozette" }]);
      alan.append(A.el("ol", { class: "aktor-liste" }, liste.slice(0, D.adet).map(([i, x]) => {
        const toplam = x.b + x.o;
        return A.el("li", null,
          A.el("b", { metin: d.aktorler[i].ad }),
          A.el("span", { class: "aktor-cubuk", "aria-hidden": "true" },
            x.b > 0 && A.el("i", { class: "aktor-baslikta", style: `width:${(x.b / enBuyuk) * 100}%` }),
            x.o > 0 && A.el("i", { class: "aktor-ozette", style: `width:${(x.o / enBuyuk) * 100}%` })),
          A.el("span", { class: "aktor-pay", metin: yuzde(toplam) }),
          A.el("small", { metin: `${A.sayi(x.haber)} haber · başlıkta ${yuzde(x.b)}, yalnız özette ${yuzde(x.o)}` }));
      })));
      if (liste.length > D.adet) {
        alan.append(A.el("button", {
          type: "button", class: "aktor-dugme", metin: `Daha fazla göster (${liste.length - D.adet} aktör daha)`,
          onclick: () => { D.adet += SIRA_ADIMI; cizdir(); },
        }));
      }
      dipnot(alan, `${ozet.grup ? `${ozet.kaynak} kaynağın ortalaması · ` : ""}${A.sayi(ozet.n)} haber · haberlerin ${yuzde(ozet.ozetli, 0)} kadarında özet var. Özeti olmayan haberde ad yalnız başlıkta bulunabilir.`);
    }

    const yenile = (alanAdi) => (v) => { D[alanAdi] = v; D.adet = SIRA_ADIMI; cizdir(); };
    A.secim(secimler, { etiket: "Kaynak", deger: D.seri, secenekler: seriSecenekleri(d), degisince: yenile("seri") });
    A.secim(secimler, { etiket: "Dönem", deger: D.donem, secenekler: donemSecenekleri(d), degisince: yenile("donem") });
    A.secim(secimler, { etiket: "Aktör türü", deger: D.tur, secenekler: turSecenekleri(d), degisince: yenile("tur") });
    kart.append(secimler, alan);
    cizdir();
  }

  // ---------------------------------------------------------------- zaman içinde

  function zamanCiz(kutu, d) {
    const kart = A.bolum(kutu, "Görünürlük payı, zaman içinde",
      `Seçilen aktörlerin adı o günkü haberlerin yüzde kaçında geçiyor (başlık ya da özet)? Aynı anda en çok ${EN_COK_CIZGI} aktör çizilir.`);
    const tumu = d.gunler.map((_, i) => i);
    if (!D.secili) {
      const ozet = seriOzeti(d, D.cizgiSeri, sonGunler(d, 7), d.ayar.en_az_haber);
      D.secili = new Map((ozet ? sirala(d, ozet, "") : []).slice(0, 4).map(([i], sira) => [i, sira]));
    }
    const cipler = A.el("div", { class: "aktor-cipler", role: "group", "aria-label": "Aktörler" });
    const alan = A.el("div");

    function degistir(i) {
      if (D.secili.has(i)) D.secili.delete(i);
      else {
        const dolu = new Set(D.secili.values()); // Renk aktöre bağlı kalır; ilk boş sıra verilir
        let sira = 0;
        while (dolu.has(sira)) sira++;
        D.secili.set(i, sira);
      }
      cizdir();
      cipler.querySelector(`[data-aktor="${i}"]`)?.focus();
    }

    function cizdir() {
      const tek = D.cizgiSeri.startsWith("k:");
      const gunluk = tumu.map((g) => seriOzeti(d, D.cizgiSeri, [g], tek ? TEK_KAYNAK_EN_AZ : d.ayar.en_az_haber));
      const donem = seriOzeti(d, D.cizgiSeri, tumu, 1);
      const onde = (donem ? sirala(d, donem, "") : []).slice(0, EN_COK_CIP).map(([i]) => i);
      const gosterilen = [...onde, ...[...D.secili.keys()].filter((i) => !onde.includes(i))];
      cipler.replaceChildren(...gosterilen.map((i) => {
        const secili = D.secili.has(i);
        return A.el("button", {
          type: "button", class: "aktor-cip", "aria-pressed": String(secili), "data-aktor": i,
          disabled: !secili && D.secili.size >= EN_COK_CIZGI, onclick: () => degistir(i),
        }, secili && A.el("i", { style: `background:${A.renk(D.secili.get(i))}`, "aria-hidden": "true" }), d.aktorler[i].ad);
      }));
      A.temizle(alan);
      const ilk = gunluk.findIndex(Boolean);
      if (ilk < 0 || gunluk.filter(Boolean).length < 2) {
        return A.birikiyor(alan, ilk < 0 ? d.pencere.ilk_haber : d.gunler[ilk], "Çizgi grafiği için en az iki günün yeterli haberi gerekiyor.");
      }
      if (!D.secili.size) return A.bos(alan, "Aktör seçilmedi", "Grafik için yukarıdan en az bir aktör seçin.");
      const gunler = d.gunler.slice(ilk), dilim = gunluk.slice(ilk);
      A.grafik(alan, {
        tur: "line", birim: "%", sutunAdi: "Gün", yukseklik: 320, aciklama: "Aktör görünürlük payı (yüzde), gün gün",
        etiketler: gunler.map((g) => A.gun(g) + (g === bugun(d) ? "*" : "")),
        seriler: [...D.secili].map(([i, sira]) => ({
          ad: d.aktorler[i].ad, renk: A.renk(sira),
          degerler: dilim.map((o) => {
            if (!o) return null;
            const x = o.aktor.get(i);
            return x ? Math.round((x.b + x.o) * 1000) / 10 : 0;
          }),
        })),
        ipucu: (j) => (dilim[j] ? [`${dilim[j].grup ? `${dilim[j].kaynak} kaynak · ` : ""}${A.sayi(dilim[j].n)} haber`] : ["Yeterli veri yok"]),
      });
      dipnot(alan, `* Bugün henüz bitmedi. Boşluk: o gün veri yok ya da yeterli haber yok.${tek ? "" : " Grup ortalamasına giren kaynaklar günden güne değişebilir (3 Aralık 2026'da yeni kaynaklar eklendi); kaynak sayısı noktanın üzerine gelince görünür."}`);
    }

    A.secim(kart, { etiket: "Kaynak", deger: D.cizgiSeri, secenekler: seriSecenekleri(d), degisince: (v) => { D.cizgiSeri = v; cizdir(); } });
    kart.append(cipler, alan);
    cizdir();
  }

  // ---------------------------------------------------------------- kaynak × aktör

  function isiCiz(kutu, d) {
    const kart = A.bolum(kutu, "Kaynak × aktör",
      `Sütunlar, seçilen türde Türkçe genel yayınlarda en görünür ${SUTUN} aktördür. En az ${d.ayar.en_az_haber} haberi olan kaynaklar listelenir. Hücreye basınca ayrıntı altta yazar.`);
    const secimler = A.el("div", { class: "aktor-secimler" });
    const alan = A.el("div");

    function cizdir() {
      alan.replaceChildren();
      const sira = sonGunler(d, Number(D.isiDonem));
      const satirlar = d.kaynaklar.map((k) => kaynakToplami(d, k, sira)).filter((s) => s.n >= d.ayar.en_az_haber);
      const temel = seriOzeti(d, "g:tr-genel", sira, d.ayar.en_az_haber);
      if (!satirlar.length || !temel) return A.birikiyor(alan, d.pencere.ilk_haber);
      const sutun = sirala(d, temel, D.isiTur).slice(0, SUTUN).map(([i]) => i);
      if (!sutun.length) return alan.append(A.el("p", { metin: "Bu türdeki aktörler bu dönemde taradığımız beslemelerde bulunamadı." }));
      const baslikOrani = D.olcu === "baslik";
      const hucre = (s, i) => {
        const [b, o] = s.adet.get(i) || [0, 0];
        if (!baslikOrani) return { p: (b + o) / s.n, ayrinti: `${yuzde((b + o) / s.n)} (${A.sayi(b + o)}/${A.sayi(s.n)} haber; başlıkta ${A.sayi(b)}, yalnız özette ${A.sayi(o)})` };
        if (b + o < ISI_EN_AZ_ANMA) return { p: null, ayrinti: `az veri (aktörü anan ${A.sayi(b + o)} haber)` };
        return { p: b / (b + o), ayrinti: `anan ${A.sayi(b + o)} haberin ${A.sayi(b)} tanesinde ad başlıkta (${yuzde(b / (b + o), 0)})` };
      };
      const enBuyuk = baslikOrani ? 1 : Math.max(...satirlar.flatMap((s) => sutun.map((i) => hucre(s, i).p)), 0.01);
      const ayrinti = A.el("p", { class: "dipnot", "aria-live": "polite" });
      const ilkGun = d.gunler[sira[0]];
      let yildiz = false;

      // Isı rengi: paylarda küçük farklar da seçilebilsin diye karekök ölçek
      const boya = (p) => (p == null ? 0 : Math.round((baslikOrani ? p : Math.sqrt(Math.min(p / enBuyuk, 1))) * 70));
      const satirCiz = (ad, hucreler, n, ortalamaMi) => A.el("tr", { class: ortalamaMi ? "ortalama" : null },
        A.el("th", { scope: "row", metin: ad }), A.el("td", { class: "sayi", metin: n ? A.sayi(n) : "" }),
        hucreler.map((h, j) => {
          const metin = `${ad} · ${d.aktorler[sutun[j]].ad}: ${h.ayrinti}`;
          return A.el("td", {
            style: `background:color-mix(in srgb, var(--seri-1) ${boya(h.p)}%, var(--yuzey-2))`, title: metin,
            metin: h.p == null ? "·" : h.p > 0 && h.p < 0.005 ? "<1" : String(Math.round(h.p * 100)),
            onclick: () => { ayrinti.textContent = metin; },
          });
        }));
      const kaynakSatiri = (s) => {
        const yeni = s.k.baslangic > ilkGun;
        yildiz = yildiz || yeni;
        return satirCiz(s.k.ad + (yeni ? " *" : ""), sutun.map((i) => hucre(s, i)), s.n);
      };
      const ortalamaSatiri = (ad, liste) => liste.length >= 3 && satirCiz(`${ad} (ort.)`, sutun.map((i) => {
        const paylar = liste.map((s) => hucre(s, i).p).filter((p) => p != null);
        if (baslikOrani && paylar.length < 3) return { p: null, ayrinti: "az veri" };
        const p = ortalama(paylar);
        return { p, ayrinti: `${yuzde(p, baslikOrani ? 0 : 1)} (${paylar.length} kaynağın ortalaması)` };
      }), null, true);

      const trGenel = satirlar.filter((s) => s.k.dil === "tr" && s.k.kapsam === "genel");
      const trDiger = satirlar.filter((s) => s.k.dil === "tr" && s.k.kapsam !== "genel");
      const en = satirlar.filter((s) => s.k.dil !== "tr");
      const adaGore = (liste) => [...liste].sort((a, b) => a.k.ad.localeCompare(b.k.ad, "tr")).map(kaynakSatiri);
      const bolumBasi = (metin) => A.el("tr", { class: "ara" }, A.el("th", { scope: "rowgroup", metin }), A.el("td", { class: "sayi" }));
      const govde = [
        ortalamaSatiri("Türkçe genel", trGenel), ortalamaSatiri("İngilizce", en),
        trGenel.length && [bolumBasi("Türkçe genel"), ...adaGore(trGenel)],
        trDiger.length && [bolumBasi("Türkçe, uzmanlık"), ...adaGore(trDiger)],
        en.length && [bolumBasi("İngilizce"), ...adaGore(en)],
      ].flat().filter(Boolean);
      alan.append(A.el("div", { class: "tablo-sar" }, A.el("table", { class: "aktor-isi", "aria-label": "Kaynak ve aktör bazında yüzde" },
        A.el("thead", null, A.el("tr", null, A.el("th"), A.el("th", { scope: "col" }, A.el("span", { metin: "Haber" })),
          sutun.map((i) => A.el("th", { scope: "col" }, A.el("span", { metin: d.aktorler[i].ad }))))),
        A.el("tbody", null, govde))), ayrinti);
      dipnot(alan, (baslikOrani
        ? `Sayılar yüzdedir: aktörü anan haberlerin kaçında ad başlıkta geçiyor. Aktörü anan ${ISI_EN_AZ_ANMA} haberden azı “·” ile gösterilir. Özetsiz haber yayımlayan kaynakta oran doğal olarak yüksektir.`
        : `Sayılar yüzdedir; renk koyulaştıkça pay artar (en yüksek hücre ${yuzde(enBuyuk, 0)}). 0, adın taradığımız beslemelerde bulunamadığını gösterir.`)
        + (yildiz ? " * Kaynağın sayılan ilk günü dönemin içinde; dönemin tamamını yansıtmaz." : ""));
    }

    const yenile = (alanAdi) => (v) => { D[alanAdi] = v; cizdir(); };
    A.secim(secimler, { etiket: "Dönem", deger: D.isiDonem, secenekler: donemSecenekleri(d), degisince: yenile("isiDonem") });
    A.secim(secimler, { etiket: "Aktör türü", deger: D.isiTur, secenekler: turSecenekleri(d), degisince: yenile("isiTur") });
    A.secim(secimler, { etiket: "Gösterge", deger: D.olcu, secenekler: [["pay", "Görünürlük payı"], ["baslik", "Anmaların başlıkta olma oranı"]], degisince: yenile("olcu") });
    kart.append(secimler, alan);
    cizdir();
  }

  // ---------------------------------------------------------------- birlikte anılma

  function ciftCiz(kutu, d, adlar) {
    const kart = A.bolum(kutu, "En sık birlikte anılan aktörler",
      `Aynı haberin başlık ya da özetinde ikisinin de adı geçen çiftler (en az ${d.ayar.cift_en_az} haber). Birlikte anılmak ittifak, yakınlık ya da çatışma anlamına gelmez; yalnızca aynı haberde geçtiklerini gösterir.`);
    const secimler = A.el("div", { class: "aktor-secimler" });
    const alan = A.el("div");

    function ornekler(liste) {
      return A.el("details", { class: "aktor-ornekler" }, A.el("summary", { metin: "Başlıklar" }),
        A.el("ul", null, liste.map((h) => A.el("li", null,
          A.el("a", { href: /^https?:\/\//i.test(h.link) ? h.link : "#", target: "_blank", rel: "noopener noreferrer", metin: h.baslik }),
          A.el("small", { metin: ` ${adlar[h.kaynak] || h.kaynak}` })))));
    }

    function cizdir() {
      alan.replaceChildren();
      const v = (d.ciftler.find((c) => c.id === D.ciftDil) || d.ciftler[0]).donemler[D.ciftDonem];
      const liste = v[D.ciftTur];
      if (!liste.length) {
        return A.birikiyor(alan, d.pencere.ilk_haber, `Bu seçimde en az ${d.ayar.cift_en_az} haberde birlikte anılan çift yok.`);
      }
      A.tablo(alan, {
        aciklama: "En sık birlikte anılan aktör çiftleri",
        sutunlar: [{ ad: "Çift" }, { ad: "Haber", sayi: true }, { ad: "Kaynak", sayi: true }, { ad: "Az anılanın haberlerinde", sayi: true }, { ad: "Örnek" }],
        satirlar: liste.map((c) => {
          const az = Math.min(c.a_haber, c.b_haber);
          return [
            { metin: `${d.aktorler[c.a].ad} – ${d.aktorler[c.b].ad}`, sinif: "aktor-cift" },
            c.haber, c.kaynak,
            { metin: yuzde(c.haber / az, 0), deger: c.haber / az, baslik: `${d.aktorler[c.a].ad}: ${c.a_haber} haber · ${d.aktorler[c.b].ad}: ${c.b_haber} haber` },
            { dugum: ornekler(c.ornekler), deger: c.haber },
          ];
        }),
      });
      dipnot(alan, `${A.sayi(v.haber)} haber içinden. Çiftler ham haber sayısıyla sıralanır; çok haber yayımlayan kaynaklar ve aynı ajans metnini yayımlayanlar sayıyı büyütür. “Kaynak” sütunu çifti kaç kaynağın birlikte andığını gösterir.`);
    }

    const yenile = (alanAdi) => (x) => { D[alanAdi] = x; cizdir(); };
    A.secim(secimler, { etiket: "Dil", deger: D.ciftDil, secenekler: d.ciftler.map((c) => [c.id, c.ad]), degisince: yenile("ciftDil") });
    A.secim(secimler, { etiket: "Dönem", deger: D.ciftDonem, secenekler: donemSecenekleri(d), degisince: yenile("ciftDonem") });
    A.secim(secimler, { etiket: "Çiftler", deger: D.ciftTur, secenekler: [["tum", "Tümü"], ["kisi", "Yalnız kişiler"]], degisince: yenile("ciftTur") });
    kart.append(secimler, alan);
    cizdir();
  }

  A.kaydet({
    id: "aktor",
    ad: "Aktörler",
    aciklama: "Hangi partiler ve siyasetçiler ne sıklıkla anılıyor, adları başlıkta mı özette mi geçiyor, kimler birlikte anılıyor? Adlar bir sözlükle otomatik bulunur; hata ve eksik içerebilir.",
    async ciz(kutu) {
      const d = await A.veri("aktor");
      A.kunye(kutu, d);
      if (!d.pencere.haber) return A.birikiyor(kutu);
      const adlar = Object.fromEntries(d.kaynaklar.map((k) => [k.id, k.ad]));
      A.istatistikler(kutu, [
        { etiket: "Sayılan haber", deger: A.sayi(d.pencere.haber), not: `Son ${d.gunler.length} günlük pencerede` },
        { etiket: "En az bir aktör anılan", deger: yuzde(d.eslesen / d.pencere.haber, 0), not: "Başlıkta ya da özette" },
        { etiket: "Sözlükteki aktör", deger: A.sayi(d.aktorler.length), not: "Listede olmayanlar sayılmaz" },
      ]);
      siraCiz(kutu, d);
      zamanCiz(kutu, d);
      isiCiz(kutu, d);
      ciftCiz(kutu, d, adlar);
    },
  });
})();
