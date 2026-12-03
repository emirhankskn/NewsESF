// Gündem takibi paneli: veri/analiz/gundem.json (toplayici/analiz/gundem.py).
// Serbest kelime grafiği tarayıcıda, canlı veriden (son 7 gün) hesaplanır.
(() => {
  "use strict";

  const A = ANALIZ;
  const EN_COK_CIZGI = 6;
  const EN_COK_KELIME = 5;
  const TEK_KAYNAK_EN_AZ = 5; // Tek kaynak grafiğinde bir günün payı için en az haber

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { gun: null, seri: "g:tr-genel", konular: null /* id -> renk sırası */, donem: "7", kelime: "", kelimeSeri: "g:tr-genel" };

  // Yalnızca bu panelin biçimleri
  document.head.append(A.el("style", { metin: `
    .gundem-h3 { margin: 16px 0 2px; font-size: 14px; font-weight: 800; }
    .gundem-tek { min-width: 104px; }
    .gundem-konular { display: grid; gap: 14px; margin: 10px 0 0; padding: 0; list-style: none; }
    .gundem-konular > li { display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; }
    .gundem-cubuk { display: grid; grid-template-columns: 52px minmax(0, 420px) 44px; align-items: center; gap: 8px; color: var(--ikincil); font-size: 12px; }
    .gundem-cubuk i { display: block; height: 8px; min-width: 2px; border-radius: 0 4px 4px 0; background: var(--seri-1); }
    .gundem-cubuk.olagan i { background: var(--eksen); }
    .gundem-ornek { display: grid; gap: 3px; margin: 3px 0 0; padding-left: 18px; font-size: 13px; overflow-wrap: anywhere; }
    .gundem-ornek a { color: var(--metin); text-decoration-color: var(--cizgi); text-underline-offset: 3px; }
    .gundem-ornek small { color: var(--soluk); }
    .gundem-cipler { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; }
    .gundem-cip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border: 1px solid var(--cizgi); border-radius: 999px; background: var(--yuzey); color: var(--ikincil); font-size: 12.5px; font-weight: 600; cursor: pointer; }
    .gundem-cip[aria-pressed="true"] { border-color: var(--metin); color: var(--metin); }
    .gundem-cip:disabled { opacity: .45; cursor: default; }
    .gundem-cip i { width: 10px; height: 10px; border-radius: 3px; }
    .gundem-isi { border-collapse: separate; border-spacing: 2px; font-size: 12px; }
    .gundem-isi thead th { vertical-align: bottom; color: var(--ikincil); font-weight: 600; }
    .gundem-isi thead th span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; }
    .gundem-isi tbody th { position: sticky; left: 0; z-index: 1; padding-right: 8px; background: var(--yuzey); font-weight: 600; text-align: left; white-space: nowrap; }
    .gundem-isi td { min-width: 30px; height: 24px; padding: 0 3px; border-radius: 4px; text-align: center; font-variant-numeric: tabular-nums; cursor: pointer; }
    .gundem-isi td.sayi { min-width: 44px; color: var(--soluk); text-align: right; cursor: default; }
    .gundem-isi tr.ortalama th, .gundem-isi tr.ortalama td { font-weight: 800; }
    .gundem-isi tr.ara th { padding-top: 10px; color: var(--soluk); font-size: 11.5px; }
    .gundem-formu { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
    .gundem-formu input { flex: 1 1 220px; min-width: 0; padding: 8px 12px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); }
    .gundem-formu button { padding: 8px 18px; border: 0; border-radius: 10px; background: var(--metin); color: var(--yuzey); font-weight: 700; cursor: pointer; }
    @media (max-width: 640px) { .gundem-cubuk { grid-template-columns: 48px minmax(0, 1fr) 42px; } }
  ` }));

  const yuzde = (p, basamak = 1) => (p == null ? "—" : `%${A.sayi(p * 100, basamak)}`);
  const ortalama = (liste) => liste.reduce((t, x) => t + x, 0) / liste.length;
  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const bugun = (d) => d.gunler[d.gunler.length - 1];
  const gunAdi = (d, g) => A.gun(g) + (g === bugun(d) ? " (bugün, bitmedi)" : "");

  function haberBaglantisi(h, kaynakAdi) {
    const adres = /^https?:\/\//i.test(h.link) ? h.link : "#";
    return A.el("li", null, A.el("a", { href: adres, target: "_blank", rel: "noopener noreferrer", metin: h.baslik }),
      A.el("small", { metin: ` ${kaynakAdi}` }));
  }

  // ---------------------------------------------------------------- öne çıkan ve düşük kalan

  function cubuk(etiket, pay, enBuyuk, sinif) {
    return A.el("div", { class: `gundem-cubuk ${sinif || ""}` }, A.el("span", { metin: etiket }),
      A.el("span", null, A.el("i", { style: `width:${(pay / enBuyuk) * 100}%` })), A.el("span", { metin: yuzde(pay) }));
  }

  function oneCikanCiz(kart, d, kayit, adlar) {
    for (const grup of d.gruplar) {
      const s = kayit.gruplar[grup.id];
      kart.append(A.el("h3", { class: "gundem-h3", metin: grup.ad }));
      if (!s.liste) {
        dipnot(kart, `Veri birikiyor (başlangıç: ${A.tarih(d.pencere.ilk_haber)}): karşılaştırma için hem bu gün hem önceki günlerde yeterli haberi olan en az 3 kaynak ve en az ${d.ayar.en_az_taban} günlük taban gerekiyor (şu an ${s.kaynak} kaynak, ${s.taban_gun} gün).`);
        continue;
      }
      dipnot(kart, `${s.kaynak} kaynak · ${A.sayi(s.haber)} haber · ${s.taban_gun} günlük karşılaştırma tabanı${s.taban_gun < d.ayar.taban_gun ? ` (hedef ${d.ayar.taban_gun}; kısa tabanda sonuç daha oynaktır)` : ""}`);
      if (!s.liste.length) {
        kart.append(A.el("p", { metin: "Bu gün eşiği geçen konu yok." }));
        continue;
      }
      const enBuyuk = Math.max(...s.liste.flatMap((o) => [o.pay, o.ortalama]));
      kart.append(A.el("ul", { class: "gundem-konular" }, s.liste.map((o) => A.el("li", null,
        A.el("b", { metin: d.konular[o.konu].ad }),
        cubuk("o gün", o.pay, enBuyuk),
        cubuk("olağan", o.ortalama, enBuyuk, "olagan"),
        A.el("span", { class: "dipnot", metin: `${A.sayi(o.haber)} haber · z = ${A.sayi(o.z, 1)}` }),
        A.el("ul", { class: "gundem-ornek" }, o.ornekler.map((h) => haberBaglantisi(h, adlar[h.kaynak] || h.kaynak)))))));
    }
  }

  function olaganaGore(x) {
    if (x.olagan == null) return { metin: "taban yetersiz", deger: 1 };
    if (x.pay <= x.olagan * 0.6) return { metin: "olağanının da altında", deger: 0 };
    if (x.pay >= x.olagan * 1.4) return { metin: "olağanının üstünde", deger: 3 };
    return { metin: "olağanına yakın", deger: 2 };
  }

  function dusukCiz(kart, d, kayit, adlar) {
    if (!kayit.dusuk_degerlendirilen) return dipnot(kart, `Bu gün ${d.ayar.dusuk_en_az_haber} ya da daha çok haberi olan kaynak yok.`);
    if (!kayit.dusuk.length) return kart.append(A.el("p", { metin: `Değerlendirilen ${kayit.dusuk_degerlendirilen} kaynakta eşiği geçen kaynak–konu yok.` }));
    const satirlar = [...kayit.dusuk]
      .sort((a, b) => olaganaGore(a).deger - olaganaGore(b).deger || a.z - b.z)
      .map((x) => [
        { metin: adlar[x.kaynak] || x.kaynak, sinif: "gundem-tek" }, { metin: d.konular[x.konu].ad, sinif: "gundem-tek" },
        { metin: yuzde(x.pay), deger: x.pay, baslik: `${x.adet}/${x.haber} haber` },
        { metin: yuzde(x.genel), deger: x.genel },
        { metin: yuzde(x.olagan), deger: x.olagan },
        olaganaGore(x),
      ]);
    A.tablo(kart, {
      aciklama: "Konu payı diğer kaynaklara göre belirgin düşük kalan kaynaklar",
      sutunlar: [{ ad: "Kaynak" }, { ad: "Konu" }, { ad: "Kaynakta", sayi: true }, { ad: "Diğerlerinde", sayi: true },
        { ad: "Kaynağın olağanı", sayi: true }, { ad: "Kendi olağanına göre" }],
      satirlar,
    });
    dipnot(kart, `${kayit.dusuk_degerlendirilen} kaynak değerlendirildi. “Olağanına yakın” satırlar kaynağın o güne özgü olmayan, süregelen konu dağılımını gösterir.`);
  }

  function gunCiz(kutu, d, adlar) {
    const kart = A.bolum(kutu, "Öne çıkan konular",
      `Konunun payı önceki ${d.ayar.taban_gun} günün ortalamasından belirgin yüksekse (z ≥ ${A.sayi(d.ayar.z_esik)}, en az ${d.ayar.en_az_konu} haber) listelenir. Örnek başlıkları açıp eşleşmeyi kontrol edin.`);
    const dusukKart = A.bolum(kutu, "Düşük payda kalan kaynaklar (“gömülen” konular)",
      `Türkçe genel yayınlarda, diğer kaynakların ortalamasında en az ${yuzde(d.ayar.dusuk_genel_pay, 0)} paya ulaşan bir konuya payının en çok yarısını ayıran kaynaklar (en az ${d.ayar.dusuk_en_az_haber} haberi olanlar). Yalnızca taranan listelerdeki payı gösterir; kaynağın konuyu vermediği ya da bilerek geri planda tuttuğu anlamına gelmez.`);
    if (!d.gunluk.length) { A.birikiyor(kart, d.pencere.ilk_haber); A.birikiyor(dusukKart, d.pencere.ilk_haber); return; }
    const hazir = d.gunluk.filter((k) => k.tamam && Object.values(k.gruplar).some((s) => s.liste));
    const varsayilan = (hazir[hazir.length - 1] || d.gunluk[d.gunluk.length - 1]).gun;
    const alan = A.el("div"), dusukAlan = A.el("div"), secilenGun = A.el("p", { class: "dipnot" });
    const cizdir = () => {
      const kayit = d.gunluk.find((k) => k.gun === D.gun) || d.gunluk.find((k) => k.gun === varsayilan);
      alan.replaceChildren();
      dusukAlan.replaceChildren();
      secilenGun.textContent = `Seçili gün: ${gunAdi(d, kayit.gun)} (yukarıdaki listeden değişir).`;
      oneCikanCiz(alan, d, kayit, adlar);
      dusukCiz(dusukAlan, d, kayit, adlar);
    };
    A.secim(kart, {
      etiket: "Gün", deger: d.gunluk.some((k) => k.gun === D.gun) ? D.gun : varsayilan,
      secenekler: [...d.gunluk].reverse().map((k) => [k.gun, gunAdi(d, k.gun)]),
      degisince: (g) => { D.gun = g; cizdir(); },
    });
    kart.append(alan);
    dusukKart.append(secilenGun, dusukAlan);
    cizdir();
  }

  // ---------------------------------------------------------------- zaman içinde

  const seriSecenekleri = (d) => [
    ...d.gruplar.map((g) => [`g:${g.id}`, `${g.ad} (ortalama)`]),
    ...[...d.kaynaklar].sort((a, b) => a.ad.localeCompare(b.ad, "tr")).map((k) => [`k:${k.id}`, k.ad]),
  ];

  function seriBul(d, anahtar) {
    const [tur, id] = anahtar.split(":");
    if (tur === "k") {
      const k = d.kaynaklar.find((x) => x.id === id);
      if (k) {
        return {
          kaynak: k,
          paylar: k.haber.map((n, i) => (n >= TEK_KAYNAK_EN_AZ ? k.konu[i].map((c) => c / n) : null)),
          ipucu: (i) => [k.haber[i] ? `${A.sayi(k.haber[i])} haber` : "Veri yok"],
        };
      }
    }
    const g = d.gruplar.find((x) => x.id === id) || d.gruplar[0];
    return { grup: g, paylar: g.pay, ipucu: (i) => (g.pay[i] ? [`${g.kaynak[i]} kaynak · ${A.sayi(g.haber[i])} haber`] : ["Yeterli veri yok"]) };
  }

  const konuOrtalamalari = (d, paylar) => {
    const dolu = paylar.filter(Boolean);
    return d.konular.map((_, no) => (dolu.length ? ortalama(dolu.map((p) => p[no])) : 0));
  };

  function zamanCiz(kutu, d) {
    const kart = A.bolum(kutu, "Konu payı, zaman içinde",
      `Seçilen kaynağın (ya da grubun) o günkü haberlerinin yüzde kaçı konuya giriyor? Aynı anda en çok ${EN_COK_CIZGI} konu çizilir.`);
    if (!D.konular) {
      const ort = konuOrtalamalari(d, d.gruplar[0].pay);
      D.konular = new Map(d.konular.map((k, no) => [k.id, no]).sort((a, b) => ort[b[1]] - ort[a[1]]).slice(0, 4).map(([id], sira) => [id, sira]));
    }
    const cipler = A.el("div", { class: "gundem-cipler", role: "group", "aria-label": "Konular" });
    const alan = A.el("div");

    function degistir(id) {
      if (D.konular.has(id)) D.konular.delete(id);
      else {
        const dolu = new Set(D.konular.values()); // Renk konuya bağlı kalır; ilk boş sıra verilir
        let sira = 0;
        while (dolu.has(sira)) sira++;
        D.konular.set(id, sira);
      }
      cizdir();
      cipler.querySelector(`[data-konu="${id}"]`)?.focus();
    }

    function cizdir() {
      const seri = seriBul(d, D.seri);
      const ort = konuOrtalamalari(d, seri.paylar);
      const sirali = d.konular.map((k, no) => ({ ...k, no })).sort((a, b) => ort[b.no] - ort[a.no]);
      cipler.replaceChildren(...sirali.map((k) => {
        const secili = D.konular.has(k.id);
        return A.el("button", {
          type: "button", class: "gundem-cip", "aria-pressed": String(secili), "data-konu": k.id,
          disabled: !secili && D.konular.size >= EN_COK_CIZGI, title: `Dönem ortalaması: ${yuzde(ort[k.no])}`,
          onclick: () => degistir(k.id),
        }, secili && A.el("i", { style: `background:${A.renk(D.konular.get(k.id))}`, "aria-hidden": "true" }), k.ad);
      }));
      A.temizle(alan);
      const ilk = seri.paylar.findIndex(Boolean);
      if (ilk < 0 || seri.paylar.filter(Boolean).length < 2) {
        return A.birikiyor(alan, ilk < 0 ? seri.kaynak?.baslangic || d.pencere.ilk_haber : d.gunler[ilk],
          "Çizgi grafiği için en az iki günün yeterli haberi gerekiyor.");
      }
      if (!D.konular.size) return A.bos(alan, "Konu seçilmedi", "Grafik için yukarıdan en az bir konu seçin.");
      const gunler = d.gunler.slice(ilk), paylar = seri.paylar.slice(ilk);
      A.grafik(alan, {
        tur: "line", birim: "%", sutunAdi: "Gün", yukseklik: 320, aciklama: "Konu payı (yüzde), gün gün",
        etiketler: gunler.map((g) => A.gun(g) + (g === bugun(d) ? "*" : "")),
        seriler: d.konular.map((k, no) => ({ k, no })).filter((x) => D.konular.has(x.k.id)).map(({ k, no }) => ({
          ad: k.ad, renk: A.renk(D.konular.get(k.id)),
          degerler: paylar.map((p) => (p ? Math.round(p[no] * 1000) / 10 : null)),
        })),
        ipucu: (i) => seri.ipucu(i + ilk),
      });
      dipnot(alan, `* Bugün henüz bitmedi. Boşluk: o gün veri yok ya da yeterli haber yok.${seri.grup ? " Grup ortalamasına giren kaynaklar günden güne değişebilir (3 Aralık 2026'da yeni kaynaklar eklendi); kaynak sayısı noktanın üzerine gelince görünür." : ""}`);
    }

    A.secim(kart, { etiket: "Kaynak", deger: D.seri, secenekler: seriSecenekleri(d), degisince: (v) => { D.seri = v; cizdir(); } });
    kart.append(cipler, alan);
    cizdir();
  }

  // ---------------------------------------------------------------- ısı haritası

  function isiCiz(kutu, d) {
    const kart = A.bolum(kutu, "Kaynak × konu ısı haritası",
      `Hücre, kaynağın seçilen dönemdeki haberlerinin yüzde kaçının konuya girdiğini gösterir. En az ${d.ayar.en_az_haber} haberi olan kaynaklar listelenir. Hücreye basınca ayrıntı altta yazar.`);
    const alan = A.el("div");

    function cizdir() {
      alan.replaceChildren();
      const sira = D.donem === "7" ? d.gunler.map((_, i) => i).slice(-7) : [d.gunler.indexOf(D.donem)];
      const satir = d.kaynaklar.map((k) => {
        const n = sira.reduce((t, i) => t + (k.haber[i] || 0), 0);
        const adet = d.konular.map((_, no) => sira.reduce((t, i) => t + (k.konu[i] ? k.konu[i][no] : 0), 0));
        return { k, n, adet, pay: adet.map((c) => c / n) };
      }).filter((s) => s.n >= d.ayar.en_az_haber);
      if (!satir.length) return A.birikiyor(alan, d.pencere.ilk_haber);
      const ortalamaSatiri = (ad, liste) => liste.length >= 3 && { ad: `${ad} (ort.)`, pay: d.konular.map((_, no) => ortalama(liste.map((s) => s.pay[no]))), ortalamaMi: true };
      const trGenel = satir.filter((s) => s.k.dil === "tr" && s.k.kapsam === "genel");
      const trDiger = satir.filter((s) => s.k.dil === "tr" && s.k.kapsam !== "genel");
      const en = satir.filter((s) => s.k.dil !== "tr");
      const trOrt = ortalamaSatiri("Türkçe genel", trGenel), enOrt = ortalamaSatiri("İngilizce", en);
      const sutun = d.konular.map((_, no) => no).sort((a, b) => (trOrt ? trOrt.pay[b] - trOrt.pay[a] : a - b));
      const enBuyuk = Math.max(...satir.flatMap((s) => s.pay), 0.01);
      const ayrinti = A.el("p", { class: "dipnot izgara-ayrinti", "aria-live": "polite" });
      const donemIlk = d.gunler[sira[0]];
      let yildiz = false;

      const tr = (s) => {
        const yeni = s.k && s.k.baslangic > donemIlk;
        yildiz = yildiz || yeni;
        const ad = s.k ? s.k.ad + (yeni ? " *" : "") : s.ad;
        return A.el("tr", { class: s.ortalamaMi ? "ortalama" : null }, A.el("th", { scope: "row", metin: ad }),
          A.el("td", { class: "sayi", metin: s.n ? A.sayi(s.n) : "" }),
          sutun.map((no) => {
            const p = s.pay[no];
            // Karekök ölçek: küçük paylar arasındaki fark da seçilebilsin
            const koyu = Math.round(Math.sqrt(Math.min(p / enBuyuk, 1)) * 70);
            const metin = `${s.k ? s.k.ad : s.ad} · ${d.konular[no].ad}: ${yuzde(p)}${s.adet ? ` (${A.sayi(s.adet[no])}/${A.sayi(s.n)} haber)` : ""}`;
            return A.el("td", {
              style: `background:color-mix(in srgb, var(--seri-1) ${koyu}%, var(--yuzey-2))`, title: metin,
              metin: p > 0 && p < 0.005 ? "<1" : String(Math.round(p * 100)),
              onclick: () => { ayrinti.textContent = metin; },
            });
          }));
      };
      const baslik = (metin) => A.el("tr", { class: "ara" }, A.el("th", { scope: "rowgroup", metin }), A.el("td", { class: "sayi" }));
      const adaGore = (liste) => liste.sort((a, b) => a.k.ad.localeCompare(b.k.ad, "tr"));
      const govde = [
        trOrt && tr(trOrt), enOrt && tr(enOrt),
        trGenel.length && [baslik("Türkçe genel"), ...adaGore(trGenel).map(tr)],
        trDiger.length && [baslik("Türkçe, uzmanlık"), ...adaGore(trDiger).map(tr)],
        en.length && [baslik("İngilizce"), ...adaGore(en).map(tr)],
      ].flat().filter(Boolean);
      alan.append(A.el("div", { class: "tablo-sar" }, A.el("table", { class: "gundem-isi", "aria-label": "Kaynak ve konu bazında pay (yüzde)" },
        A.el("thead", null, A.el("tr", null, A.el("th"), A.el("th", { scope: "col" }, A.el("span", { metin: "Haber" })),
          sutun.map((no) => A.el("th", { scope: "col" }, A.el("span", { metin: d.konular[no].ad }))))),
        A.el("tbody", null, govde))), ayrinti);
      dipnot(alan, `Sayılar yüzdedir; renk koyulaştıkça pay artar (en yüksek hücre ${yuzde(enBuyuk, 0)}). Bir haber birden çok konuya girebilir.${yildiz ? " * Kaynağın sayılan ilk günü dönemin içinde; dönemin tamamını yansıtmaz." : ""}`);
    }

    A.secim(kart, {
      etiket: "Dönem", deger: D.donem === "7" || d.gunluk.some((k) => k.gun === D.donem) ? D.donem : (D.donem = "7"),
      secenekler: [["7", "Son 7 gün"], ...[...d.gunluk].reverse().map((k) => [k.gun, gunAdi(d, k.gun)])],
      degisince: (v) => { D.donem = v; cizdir(); },
    });
    kart.append(alan);
    cizdir();
  }

  // ---------------------------------------------------------------- serbest kelime

  // Eşleşme kuralları site/uygulama.js'deki sadelestir ve kelimeDerle ile aynıdır.
  function sadelestir(metin) {
    return String(metin || "")
      .replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase().replace(/ı/g, "i")
      .normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  function kelimeDerle(ham) {
    let metin = String(ham).trim();
    let tam = false;
    const tirnak = metin.match(/^["“”'‘’](.+)["“”'‘’]$/);
    if (tirnak) { metin = tirnak[1]; tam = true; }
    const sade = sadelestir(metin);
    if (!sade) return null;
    if (!tam && sade.length <= 3 && !sade.includes(" ") && /\p{Lu}/u.test(metin) && metin === metin.toLocaleUpperCase("tr-TR")) tam = true;
    return { ham: metin, aranan: ` ${sade}${tam ? " " : ""}` };
  }

  const hazirlanan = new WeakMap(); // canlı veri -> sadeleştirilmiş metinler (bir kez)

  function metinleriHazirla(canli) {
    if (!hazirlanan.has(canli)) {
      hazirlanan.set(canli, canli.haberler.map((h) => ({
        h, gun: new Date(Date.parse(h.tarih) + 3 * 3600e3).toISOString().slice(0, 10), // Türkiye saati (UTC+3)
        metin: ` ${sadelestir(h.baslik)}  ${sadelestir(h.ozet)} `,
      })));
    }
    return hazirlanan.get(canli);
  }

  function kelimeSonucu(alan, d, canli, kelimeler) {
    A.temizle(alan);
    const [tur, id] = D.kelimeSeri.split(":");
    const grup = tur === "g" ? d.gruplar.find((g) => g.id === id) : null;
    const uyeler = new Set(grup ? grup.kaynaklar : [id]);
    const baslangic = Object.fromEntries(d.kaynaklar.map((k) => [k.id, k.baslangic]));
    const gunler = d.gunler.slice(-8);
    const sayim = new Map(); // gün -> kaynak -> { n, adet[] }
    const bulunanlar = [];
    for (const s of metinleriHazirla(canli)) {
      const kaynak = s.h.kaynak;
      if (!uyeler.has(kaynak) || !gunler.includes(s.gun) || !(s.gun >= baslangic[kaynak])) continue;
      if (!sayim.has(s.gun)) sayim.set(s.gun, new Map());
      const g = sayim.get(s.gun);
      if (!g.has(kaynak)) g.set(kaynak, { n: 0, adet: kelimeler.map(() => 0) });
      const k = g.get(kaynak);
      k.n++;
      let gecti = false;
      kelimeler.forEach((kel, i) => { if (s.metin.includes(kel.aranan)) { k.adet[i]++; gecti = true; } });
      if (gecti) bulunanlar.push(s.h);
    }
    const gunluk = gunler.map((gun) => {
      const liste = [...(sayim.get(gun)?.values() || [])].filter((k) => k.n >= (grup ? d.ayar.en_az_haber : TEK_KAYNAK_EN_AZ));
      if (liste.length < (grup ? 3 : 1)) return null;
      return {
        n: liste.reduce((t, k) => t + k.n, 0), kaynak: liste.length,
        adet: kelimeler.map((_, i) => liste.reduce((t, k) => t + k.adet[i], 0)),
        pay: kelimeler.map((_, i) => ortalama(liste.map((k) => k.adet[i] / k.n))),
      };
    });
    const ilk = gunluk.findIndex(Boolean);
    if (gunluk.filter(Boolean).length < 2) { // Tek günle çizgi grafiği anlamsız; eşleşen haberler yine listelenir
      A.birikiyor(alan, ilk < 0 ? null : gunler[ilk], "Çizgi grafiği için seçilen kaynakta en az iki günün yeterli haberi gerekiyor.");
    } else {
      const dilim = gunluk.slice(ilk);
      A.grafik(alan, {
        tur: "line", birim: "%", sutunAdi: "Gün", aciklama: "Kelimenin geçtiği haberlerin payı (yüzde)",
        etiketler: gunler.slice(ilk).map((g) => A.gun(g) + (g === bugun(d) ? "*" : "")),
        seriler: kelimeler.map((kel, i) => ({ ad: kel.ham, degerler: dilim.map((g) => (g ? Math.round(g.pay[i] * 1000) / 10 : null)) })),
        ekSutunlar: kelimeler.map((kel, i) => ({ ad: `${kel.ham} (haber)`, degerler: dilim.map((g) => (g ? g.adet[i] : null)) })),
        ipucu: (j) => (dilim[j] ? [...kelimeler.map((kel, i) => `${kel.ham}: ${A.sayi(dilim[j].adet[i])} haber`),
          `Toplam ${A.sayi(dilim[j].n)} haber${grup ? ` · ${dilim[j].kaynak} kaynak` : ""}`] : ["Yeterli veri yok"]),
      });
      dipnot(alan, "* Bugün henüz bitmedi. Canlı veri son 7 günü tutar; ilk günün tamamı olmayabilir.");
    }
    if (!bulunanlar.length) return alan.append(A.el("p", { metin: "Bu kelimeler taradığımız beslemelerde bulunamadı." }));
    const adlar = Object.fromEntries(d.kaynaklar.map((k) => [k.id, k.ad]));
    const son = bulunanlar.sort((a, b) => (a.tarih < b.tarih ? 1 : -1)).slice(0, 8);
    alan.append(A.el("h3", { class: "gundem-h3", metin: `Eşleşen son haberler (${A.sayi(bulunanlar.length)} haberden)` }),
      A.el("ul", { class: "gundem-ornek" }, son.map((h) => haberBaglantisi(h, `${adlar[h.kaynak]} · ${A.zaman(h.tarih)}`))));
  }

  function kelimeCiz(kutu, d) {
    const kart = A.bolum(kutu, "Serbest kelime (son 7 gün)",
      `İstediğiniz kelimenin başlık ya da özette geçtiği haberlerin payı. Virgülle en çok ${EN_COK_KELIME} kelime yazabilirsiniz. Kelime başından eşleşir (“seçim” → “seçimde”); tırnak içindekiler ve AB gibi büyük harfli kısaltmalar tam eşleşir.`);
    const giris = A.el("input", { type: "search", placeholder: "ör. asgari ücret, enflasyon", "aria-label": "Aranacak kelimeler", autocomplete: "off" });
    giris.value = D.kelime;
    const alan = A.el("div");
    let istek = 0;
    async function ara() {
      D.kelime = giris.value;
      const kelimeler = D.kelime.split(",").map(kelimeDerle).filter(Boolean).slice(0, EN_COK_KELIME);
      const bu = ++istek;
      A.temizle(alan);
      if (!kelimeler.length) return;
      alan.append(A.el("p", { class: "dipnot", metin: "Son 7 günün haberleri indiriliyor (büyük dosya)…" }));
      try {
        const canli = await A.haberler();
        if (bu === istek && alan.isConnected) kelimeSonucu(alan, d, canli, kelimeler);
      } catch (hata) {
        A.temizle(alan);
        A.bos(alan, "Haberler indirilemedi", hata.message);
      }
    }
    kart.append(A.el("form", { class: "gundem-formu", onsubmit: (e) => { e.preventDefault(); ara(); } }, giris, A.el("button", { type: "submit", metin: "Çiz" })));
    A.secim(kart, { etiket: "Kaynak", deger: D.kelimeSeri, secenekler: seriSecenekleri(d), degisince: (v) => { D.kelimeSeri = v; ara(); } });
    kart.append(alan);
    if (D.kelime) setTimeout(ara); // Sayfaya girdikten sonra çizilsin
  }

  A.kaydet({
    id: "gundem",
    ad: "Gündem",
    aciklama: "Hangi konular öne çıkıyor, hangi kaynak hangi konuya ne kadar yer veriyor? Konular başlık ve özetlerdeki kelimelerden otomatik belirlenir; hata içerebilir.",
    async ciz(kutu) {
      const d = await A.veri("gundem");
      A.kunye(kutu, d);
      if (!d.pencere.haber) return A.birikiyor(kutu);
      const adlar = Object.fromEntries(d.kaynaklar.map((k) => [k.id, k.ad]));
      A.istatistikler(kutu, [
        { etiket: "Sayılan haber", deger: A.sayi(d.pencere.haber), not: `Son ${d.gunler.length} günlük pencerede` },
        { etiket: "En az bir konuya giren", deger: yuzde(d.eslesen / d.pencere.haber, 0), not: "Kalanı sözlükte karşılık bulmadı" },
        { etiket: "Konu başlığı", deger: A.sayi(d.konular.length), not: "Comparative Agendas Project'ten uyarlama" },
      ]);
      gunCiz(kutu, d, adlar);
      zamanCiz(kutu, d);
      isiCiz(kutu, d);
      kelimeCiz(kutu, d);
    },
  });
})();
