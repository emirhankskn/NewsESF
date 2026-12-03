// Başlık değişikliği paneli: veri/analiz/baslik.json (toplayici/analiz/baslik.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SATIR = 20;      // Listede bir seferde açılan değişiklik
  const AZ_GUN = 7;      // İzleme bundan kısaysa panelin başında uyarı çıkar
  const EN_AZ_DAGILIM = 10; // Süre dağılımı grafiği için en az içerik değişikliği
  const TURLER = { icerik: "İçerik değişiklikleri", bicim: "Biçimsel değişiklikler", tum: "Hepsi" };
  // İşaret kodları (toplayici/analiz/baslik.py): [etiket, açıklama]
  const ISARET = {
    sayi: ["rakamlar farklı", "Eski ve yeni başlıktaki rakamlar aynı değil (güncellenen sayı, eklenen ya da çıkarılan tarih vb.)"],
    yeniden: ["büyük ölçüde yeniden yazılmış", "İki başlığın kelimelerinin çoğu farklı"],
    donus: ["önceki başlığa dönüş", "Haber daha önce görülen bir başlığına geri döndü"],
    canli: ["canlı anlatım", "Başlığı gelişmelerle birlikte güncellenen canlı anlatım sayfası"],
  };

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { tur: "icerik", kaynak: "", isaret: "", ara: "", adet: SATIR };

  // Yalnızca bu panelin biçimleri. Silinen ve eklenen kelimeler renk yanında çizgi biçimiyle de ayrılır.
  document.head.append(A.el("style", { metin: `
    .bs-suzgec { display: flex; flex-wrap: wrap; gap: 0 16px; }
    .bs-suzgec input { flex: 1 1 200px; min-width: 0; margin-bottom: 12px; padding: 8px 12px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); }
    .bs-liste { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .bs-liste li { display: grid; gap: 5px; min-width: 0; padding: 12px 14px; border: 1px solid var(--cizgi); border-radius: 12px; }
    .bs-ust { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; font-size: 13px; }
    .bs-ust small { color: var(--soluk); font-size: 12px; }
    .bs-satir { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 8px; margin: 0; font-size: 14.5px; font-weight: 600; line-height: 1.65; overflow-wrap: anywhere; }
    .bs-satir b { padding-top: 2px; color: var(--soluk); font-size: 11px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; }
    .bs-satir.bs-eski span { color: var(--ikincil); font-weight: 500; }
    .bs-liste del, .bs-liste ins, .bs-ornek { padding: 0 2px; border-radius: 3px; color: var(--metin); }
    .bs-liste del, del.bs-ornek { background: color-mix(in srgb, var(--seri-2) 26%, transparent); text-decoration: line-through 1.5px; }
    .bs-liste ins, ins.bs-ornek { background: color-mix(in srgb, var(--seri-1) 24%, transparent); text-decoration: underline 2px; text-underline-offset: 3px; }
    .bs-alt { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12.5px; }
    .bs-isaret { padding: 1px 9px; border: 1px solid var(--cizgi); border-radius: 999px; background: var(--yuzey-2); color: var(--ikincil); font-size: 11.5px; font-weight: 700; }
    .bs-alt a { margin-left: auto; color: var(--ikincil); font-weight: 600; text-underline-offset: 3px; }
    .bs-dugme { margin-top: 10px; padding: 8px 16px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font-weight: 700; cursor: pointer; }
    .bs-az { display: inline-block; margin-left: 6px; color: var(--soluk); font-size: 11px; white-space: nowrap; }
  ` }));

  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const yuzde = (p) => `%${A.sayi(p * 100, 1)}`;
  const duzMetin = (parcalar) => parcalar.map((p) => (typeof p === "string" ? p : p[0])).join(" ");
  // Parça düz metindir; değişen bölüm [metin] olarak gelir.
  const isaretli = (parcalar, etiket) => parcalar.flatMap((p, i) => [i ? " " : "", typeof p === "string" ? p : A.el(etiket, { metin: p[0] })]);

  function kayitOgesi(kaynakAdi, k) {
    const ust = [
      `${A.zaman(k.z)} çalışmasında görüldü`,
      k.dk != null && `yayından ${A.sure(k.dk)} sonra`,
      k.toplam && `bu haberdeki ${k.sira}. değişiklik (toplam ${k.toplam})`,
    ].filter(Boolean).join(" · ");
    const satir = (sinif, ad, parcalar, etiket) => A.el("p", { class: `bs-satir ${sinif}` },
      A.el("b", { metin: ad }), A.el("span", null, isaretli(parcalar, etiket)));
    return A.el("li", null,
      A.el("div", { class: "bs-ust" }, A.el("b", { metin: kaynakAdi }), A.el("small", { metin: ust })),
      satir("bs-eski", "Önce", k.e, "del"),
      satir("bs-yeni", "Sonra", k.y, "ins"),
      A.el("div", { class: "bs-alt" },
        k.tur === "bicim" && A.el("span", { class: "bs-isaret", metin: "biçimsel" }),
        (k.f || []).map((f) => A.el("span", { class: "bs-isaret", title: ISARET[f][1], metin: ISARET[f][0] })),
        /^https?:\/\//i.test(k.l) && A.el("a", { href: k.l, target: "_blank", rel: "noopener noreferrer", "aria-label": `Haberi aç: ${duzMetin(k.y)}`, metin: "Haberi aç ↗" })));
  }

  function listeCiz(kutu, d) {
    const kart = A.bolum(kutu, "Değişen başlıklar",
      "En son görülen üstte. Üstü çizili kelimeler eski başlıkta olup yenisinde olmayanlar, altı çizili kelimeler sonradan gelenlerdir. Bir değişiklik düzeltme, güncelleme ya da başlık denemesi olabilir; tek başına hata ya da kasıt göstermez.");
    const adi = new Map(d.kaynaklar.map((k) => [k.id, k.ad]));
    const suzgec = A.el("div", { class: "bs-suzgec" });
    const alan = A.el("div");

    function cizdir() {
      alan.replaceChildren();
      const aranan = D.ara.trim().toLocaleLowerCase("tr-TR");
      const liste = d.degisiklikler.filter((k) => (D.tur === "tum" || k.tur === D.tur)
        && (!D.kaynak || k.k === D.kaynak)
        && (!D.isaret || (D.isaret === "canlisiz" ? !k.f?.includes("canli") : k.f?.includes(D.isaret)))
        && (!aranan || `${duzMetin(k.e)} ${duzMetin(k.y)}`.toLocaleLowerCase("tr-TR").includes(aranan)));
      if (!liste.length) return A.bos(alan, "Değişiklik yok", "Bu seçime uyan kayıt yok.");
      dipnot(alan, `${A.sayi(liste.length)} kayıt`);
      alan.append(A.el("ul", { class: "bs-liste" }, liste.slice(0, D.adet).map((k) => kayitOgesi(adi.get(k.k) || k.k, k))));
      if (liste.length > D.adet) {
        alan.append(A.el("button", {
          type: "button", class: "bs-dugme", metin: `Daha fazla göster (${A.sayi(liste.length - D.adet)} kaldı)`,
          onclick: () => { D.adet += SATIR; cizdir(); },
        }));
      }
    }

    const sec = (alanAdi, etiket, secenekler) => A.secim(suzgec, {
      etiket, secenekler, deger: D[alanAdi], degisince: (v) => { D[alanAdi] = v; D.adet = SATIR; cizdir(); },
    });
    const degisenKaynaklar = d.kaynaklar.filter((k) => k.icerik + k.bicim).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
    if (D.kaynak && !degisenKaynaklar.some((k) => k.id === D.kaynak)) D.kaynak = "";
    sec("tur", "Tür", Object.entries(TURLER));
    sec("kaynak", "Kaynak", [["", "Tümü"], ...degisenKaynaklar.map((k) => [k.id, `${k.ad} (${A.sayi(k.icerik + k.bicim)})`])]);
    sec("isaret", "İşaret", [["", "Hepsi"], ...Object.entries(ISARET).map(([kod, [ad]]) => [kod, `Yalnız: ${ad}`]), ["canlisiz", "Canlı anlatım hariç"]]);
    const giris = A.el("input", { type: "search", placeholder: "Başlıklarda ara", "aria-label": "Başlıklarda ara", autocomplete: "off", oninput: (e) => { D.ara = e.target.value; D.adet = SATIR; cizdir(); } });
    giris.value = D.ara;
    suzgec.append(giris);
    kart.append(suzgec, alan);
    const kesilen = d.ozet.icerik + d.ozet.bicim - d.degisiklikler.length;
    if (kesilen > 0) dipnot(kart, `Sayfa küçük kalsın diye en eski ${A.sayi(kesilen)} kayıt listelenmiyor; sayılara dahildir.`);
    cizdir();
  }

  function kaynakCiz(kutu, d) {
    const kart = A.bolum(kutu, "Kaynak başına",
      `Oran: ${A.zaman(d.pencere.baslangic)} sonrasında ilk kez görülen haberlerin ne kadarında en az bir içerik değişikliği görüldü. Değişiklik sayıları ise daha önce yayımlanmış haberlerdekileri de kapsar.`);
    const oranli = d.kaynaklar.filter((k) => k.oran > 0).sort((a, b) => b.oran - a.oran);
    if (oranli.length) {
      A.grafik(kart, {
        tur: "bar", yatay: true, birim: "%", sutunAdi: "Kaynak", aciklama: "Başlığında içerik değişikliği görülen haberlerin oranı",
        etiketler: oranli.map((k) => k.ad),
        seriler: [{ ad: "Başlığı değişen haber oranı", degerler: oranli.map((k) => Math.round(k.oran * 1000) / 10) }],
        ekSutunlar: [{ ad: "Haber", degerler: oranli.map((k) => k.haber) }, { ad: "Başlığı değişen", degerler: oranli.map((k) => k.degisen) }],
        ipucu: (i) => [`${A.sayi(oranli[i].haber)} haberin ${A.sayi(oranli[i].degisen)} tanesi${oranli[i].haber < d.ayar.az_veri ? " (az veri)" : ""}`],
        yukseklik: 60 + oranli.length * 28,
      });
    } else {
      A.birikiyor(kart, d.pencere.baslangic, "Henüz oran hesaplanabilen bir kaynakta değişiklik görülmedi.");
    }
    A.tablo(kart, {
      aciklama: "Kaynak başına başlık değişikliği sayısı ve oranı",
      sutunlar: [{ ad: "Kaynak" }, { ad: "Sahiplik" }, { ad: "İçerik değişikliği", sayi: true }, { ad: "Biçimsel", sayi: true },
        { ad: "Haber", sayi: true }, { ad: "Başlığı değişen haber", sayi: true }, { ad: "Oran", sayi: true }, { ad: "Tipik süre", sayi: true }],
      satirlar: [...d.kaynaklar].sort((a, b) => a.ad.localeCompare(b.ad, "tr")).map((k) => [
        k.ad, A.SAHIPLIK[k.sahiplik] || k.sahiplik, k.icerik, k.bicim, k.haber, k.degisen,
        {
          deger: k.oran,
          dugum: A.el("span", null, !k.izlenir ? "izlenmiyor" : k.oran == null ? "—" : yuzde(k.oran),
            k.oran != null && k.haber < d.ayar.az_veri && A.el("span", { class: "bs-az", metin: "⚠ az veri" })),
        },
        { metin: A.sure(k.medyan_dk), deger: k.medyan_dk },
      ]),
    });
    dipnot(kart, `“⚠ az veri”: oran ${d.ayar.az_veri} haberden azına dayanıyor; ${d.ayar.en_az_haber} haberden azında oran yazılmaz.${d.izlenmeyen.length ? ` ${d.izlenmeyen.join(", ")} sayfa taramasıyla okunduğu için başlık değişikliği izlenmiyor.` : ""} Beslemede uzun kalan haberlerde değişikliği yakalama olasılığı daha yüksektir; oranlar kaynaklar arasında kesin bir karşılaştırma değildir.`);
  }

  function sureCiz(kutu, d) {
    const kart = A.bolum(kutu, "Yayından ne kadar sonra görüldü?",
      "İçerik değişikliklerinin, haberin yayın zamanından değişikliğin fark edildiği toplama çalışmasına kadar geçen süreye göre dağılımı. Değişiklik bu süre içinde herhangi bir anda yapılmış olabilir; toplama seyrekleşince süreler uzar.");
    const toplam = d.sureler.reduce((t, s) => t + s.adet, 0);
    if (toplam < EN_AZ_DAGILIM) {
      return A.birikiyor(kart, d.pencere.baslangic, `Dağılım grafiği için en az ${EN_AZ_DAGILIM} içerik değişikliği gerekiyor (şu an ${A.sayi(toplam)}).`);
    }
    A.grafik(kart, {
      tur: "bar", sutunAdi: "Süre", birim: "kayıt", aciklama: "Yayından değişikliğin görülmesine kadar geçen süre",
      etiketler: d.sureler.map((s) => s.ad), seriler: [{ ad: "İçerik değişikliği", degerler: d.sureler.map((s) => s.adet) }],
      yukseklik: 220,
    });
  }

  A.kaydet({
    id: "baslik",
    ad: "Başlık değişikliği",
    aciklama: "Yayımlandıktan sonra taradığımız beslemelerde başlığı değiştiği görülen haberler: ne değişti, ne kadar sonra, hangi kaynakta ne sıklıkla?",
    async ciz(kutu) {
      const d = await A.veri("baslik");
      A.kunye(kutu, { ...d, pencere: { ...d.pencere, haber: null } });
      const o = d.ozet;
      if (!o.icerik && !o.bicim) return A.birikiyor(kutu, d.pencere.baslangic);
      A.istatistikler(kutu, [
        { etiket: "İçerik değişikliği", deger: A.sayi(o.icerik), not: `${A.sayi(o.haber)} haberde` },
        { etiket: "Biçimsel değişiklik", deger: A.sayi(o.bicim), not: "Büyük/küçük harf, simge, “son dakika” etiketi" },
        {
          etiket: "Başlığı değişen haber", deger: d.pencere.haber ? yuzde(o.orneklem_degisen / d.pencere.haber) : "—",
          not: `İzleme döneminde ilk görülen ${A.sayi(d.pencere.haber)} haberin ${A.sayi(o.orneklem_degisen)} tanesi (içerik)`,
        },
        { etiket: "Tipik süre", deger: A.sure(o.medyan_dk), not: "Yayından değişikliğin görülmesine (medyan)" },
      ]);
      if (Date.parse(d.pencere.bitis) - Date.parse(d.pencere.baslangic) < AZ_GUN * 86400e3) {
        kutu.append(A.el("p", { class: "uyari-notu", metin: `Veri henüz az: oranlar ${A.zaman(d.pencere.baslangic)} sonrasında ilk görülen haberlere dayanıyor. Birkaç yayın serisi sayıları büyük ölçüde belirleyebilir.` }));
      }
      const icerik = A.el("div", { class: "panel-icerik" });
      listeCiz(icerik, d);
      kaynakCiz(icerik, d);
      sureCiz(icerik, d);
      kutu.append(icerik);
    },
  });
})();
