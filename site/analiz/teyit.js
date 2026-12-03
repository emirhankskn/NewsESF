// Teyit paneli: veri/analiz/teyit.json (toplayici/analiz/teyit.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SATIR = 20; // Yazı listesinde bir seferde açılan satır
  const SINIF = { yanlis: "Yanlış", dogru: "Doğru", diger: "Diğer etiket", etiketsiz: "Etiket okunamadı" };

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { site: "", hukum: "", adet: SATIR };

  // Yalnızca bu panelin biçimleri. Hüküm renk yanında yazıyla da ayrılır.
  document.head.append(A.el("style", { metin: `
    .ty-liste { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .ty-liste > li { display: grid; gap: 6px; min-width: 0; padding: 12px 14px; border: 1px solid var(--cizgi); border-radius: 12px; overflow-wrap: anywhere; }
    .ty-ust { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: var(--soluk); font-size: 12.5px; }
    .ty-baslik { color: var(--metin); font-size: 14.5px; font-weight: 700; text-underline-offset: 3px; }
    .ty-haberler { display: grid; gap: 4px; margin: 0; padding: 0 0 0 12px; border-left: 3px solid var(--cizgi); list-style: none; font-size: 13.5px; }
    .ty-haberler a { color: var(--metin); text-underline-offset: 3px; }
    .ty-haberler small { display: block; color: var(--soluk); font-size: 12px; }
    .ty-dugme { margin-top: 10px; padding: 8px 16px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font-weight: 700; cursor: pointer; }
    .ty-suzgec { display: flex; flex-wrap: wrap; gap: 0 16px; }
  ` }));

  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const disBag = (adres, ozellik) => (/^https?:\/\//i.test(adres)
    ? A.el("a", { href: adres, target: "_blank", rel: "noopener noreferrer", ...ozellik })
    : A.el("span", ozellik));
  const hukumRozeti = (y) => A.el("span", { class: `rozet teyit teyit-${y.k || "etiketsiz"}`, metin: y.h || "etiket okunamadı" });

  function fark(haberZamani, yaziZamani) {
    const saat = Math.round((Date.parse(haberZamani) - Date.parse(yaziZamani)) / 3600e3);
    if (!saat) return "yazıyla aynı saatte";
    return `yazıdan ${A.sure(Math.abs(saat) * 60)} ${saat < 0 ? "önce" : "sonra"}`;
  }

  function konuCiz(kutu, d) {
    const kart = A.bolum(kutu, "Doğrulama yazılarının konuları",
      `Son ${d.pencere.gun} günde yayımlanan yazılar, Gündem panelinin konu sözlüğüyle sınıflanır; bir yazı birden çok konuya girebilir. Sayılar bu üç sitenin incelemeyi seçtiği yazıları gösterir, hangi konuda ne kadar yanlış bilgi dolaştığını değil.`);
    const konulu = d.konular.filter((k) => k.id);
    const eslesmeyen = d.konular.find((k) => !k.id);
    const toplam = (k) => Object.keys(SINIF).reduce((t, s) => t + (k[s] || 0), 0);
    if (!konulu.length) {
      A.birikiyor(kart, null, "Henüz konu sözlüğüyle eşleşen yazı yok.");
    } else {
      const seriler = Object.entries(SINIF).filter(([s]) => konulu.some((k) => k[s]))
        .map(([s, ad]) => ({ ad, degerler: konulu.map((k) => k[s] || 0), renk: A.css(`--teyit-${s}`) }));
      A.grafik(kart, {
        tur: "bar", yatay: true, yigin: true, birim: "yazı", sutunAdi: "Konu", aciklama: "Konulara göre doğrulama yazısı sayısı",
        etiketler: konulu.map((k) => k.ad), seriler, yukseklik: 90 + konulu.length * 28,
      });
    }
    if (eslesmeyen) dipnot(kart, `${A.sayi(toplam(eslesmeyen))} yazı konu sözlüğündeki hiçbir kelimeyle eşleşmediği için grafikte yok.`);
  }

  function eslesmeOgesi(y, siteAdi, kaynakAdi) {
    return A.el("li", null,
      A.el("div", { class: "ty-ust" }, hukumRozeti(y), A.el("span", { metin: `${siteAdi} · ${A.tarih(y.t)}` })),
      disBag(y.l, { class: "ty-baslik", metin: y.b }),
      A.el("ul", { class: "ty-haberler", "aria-label": "Eşleşen haber başlıkları" }, y.haberler.map((h) => A.el("li", null,
        disBag(h.l, { metin: h.b }),
        A.el("small", { metin: `${kaynakAdi(h.k)} · ${A.zaman(h.t)} · ${fark(h.t, y.t)}` })))),
      y.adet > y.haberler.length && A.el("p", { class: "dipnot", metin: `Benzerliği en yüksek ${y.haberler.length} haber gösteriliyor (eşleşen ${A.sayi(y.adet)}).` }));
  }

  function eslesmeCiz(kutu, d, siteAdi, kaynakAdi) {
    const kart = A.bolum(kutu, "İncelenen iddialarla eşleşen haber başlıkları",
      "Eşleştirme otomatiktir ve bilerek dardır. Listedeki bir haber iddiayı doğru diye vermiş olmayabilir: aktarıyor, sorguluyor ya da yalanlıyor olabilir. Hüküm doğrulama sitesinin iddia hakkındaki kendi etiketidir; başlığı ve yazıyı açıp kontrol edin.");
    const eslesen = d.yazilar.filter((y) => y.haberler.length);
    if (!eslesen.length) {
      A.bos(kart, "Eşleşme bulunamadı",
        `Karşılaştırılabilen ${A.sayi(d.eslestirilen)} iddianın hiçbiri için taradığımız beslemelerde yeterince yakın bir haber bulunamadı. Bu, iddiaların haber olmadığını göstermez.`);
    } else {
      kart.append(A.el("ul", { class: "ty-liste" }, eslesen.map((y) => eslesmeOgesi(y, siteAdi(y.s), kaynakAdi))));
    }
    dipnot(kart, `Karşılaştırma: ${A.sayi(d.yazilar.length)} yazıdan ${A.sayi(d.eslestirilen)} tanesi. ${A.sayi(d.gorsel)} görsel ya da video iddiası metinle eşleştirilmez; geri kalanlarda iddia çok kısa ya da ayırt edici özel isim yok.`);
  }

  function kaynakCiz(kutu, d) {
    const kart = A.bolum(kutu, "Hangi kaynakların listelerinde?",
      "İncelenen iddialarla eşleşen haberi bulunan kaynaklar ve bu iddialardan kaçının “Yanlış” etiketi aldığı. Haberin iddiayı nasıl sunduğuna bakılmaz; sayı bir kaynağın güvenilirliğini ölçmez.");
    if (!d.kaynaklar.length) return A.birikiyor(kart, null, "Henüz hiçbir kaynakta eşleşen haber yok.");
    A.tablo(kart, {
      aciklama: "İncelenen iddialarla eşleşen haberi bulunan kaynaklar",
      sutunlar: [{ ad: "Kaynak" }, { ad: "Sahiplik" }, { ad: "“Yanlış” etiketli iddia", sayi: true }, { ad: "İncelenen iddia (tümü)", sayi: true }, { ad: "Eşleşen haber", sayi: true }],
      satirlar: [...d.kaynaklar].sort((a, b) => b.yanlis - a.yanlis || b.yazi - a.yazi || a.ad.localeCompare(b.ad, "tr"))
        .map((k) => [k.ad, A.SAHIPLIK[k.sahiplik] || k.sahiplik, k.yanlis, k.yazi, k.haber]),
    });
    dipnot(kart, "Bir kaynağın tabloda olmaması, o iddiaları hiç haber yapmadığını göstermez.");
  }

  function yaziCiz(kutu, d, siteAdi) {
    const kart = A.bolum(kutu, "Doğrulama yazıları", "En yeni üstte. Etiketler sitelerin kendi ifadesidir.");
    const suzgec = A.el("div", { class: "ty-suzgec" });
    const alan = A.el("div");
    function cizdir() {
      alan.replaceChildren();
      const liste = d.yazilar.filter((y) => (!D.site || y.s === D.site) && (!D.hukum || (y.k || "etiketsiz") === D.hukum));
      if (!liste.length) return A.bos(alan, "Yazı yok", "Bu seçime uyan yazı yok.");
      dipnot(alan, `${A.sayi(liste.length)} yazı`);
      alan.append(A.el("ul", { class: "ty-liste" }, liste.slice(0, D.adet).map((y) => A.el("li", null,
        A.el("div", { class: "ty-ust" }, hukumRozeti(y),
          A.el("span", { metin: [siteAdi(y.s), A.tarih(y.t), y.g && "görsel/video iddiası", y.adet && `${A.sayi(y.adet)} haberle eşleşiyor`].filter(Boolean).join(" · ") })),
        disBag(y.l, { class: "ty-baslik", metin: y.b })))));
      if (liste.length > D.adet) {
        alan.append(A.el("button", {
          type: "button", class: "ty-dugme", metin: `Daha fazla göster (${A.sayi(liste.length - D.adet)} kaldı)`,
          onclick: () => { D.adet += SATIR; cizdir(); },
        }));
      }
    }
    const sec = (alanAdi, etiket, secenekler) => A.secim(suzgec, {
      etiket, secenekler, deger: D[alanAdi], degisince: (v) => { D[alanAdi] = v; D.adet = SATIR; cizdir(); },
    });
    sec("site", "Site", [["", "Tümü"], ...d.siteler.map((s) => [s.id, `${s.ad} (${A.sayi(s.yazi)})`])]);
    sec("hukum", "Etiket", [["", "Hepsi"], ...Object.entries(SINIF)]);
    kart.append(suzgec, alan);
    cizdir();
  }

  A.kaydet({
    id: "teyit",
    ad: "Teyit",
    aciklama: "Doğrulama sitelerinin incelediği iddialar: hangi konularda, hangi etiketle, ve taradığımız haber beslemelerinde karşılıkları var mı?",
    async ciz(kutu) {
      const d = await A.veri("teyit");
      A.kunye(kutu, { ...d, pencere: { ...d.pencere, haber: null } });
      if (!d.yazilar.length) return A.birikiyor(kutu, null, "Henüz doğrulama yazısı toplanmadı.");
      const siteler = new Map(d.siteler.map((s) => [s.id, s.ad]));
      const siteAdi = (id) => siteler.get(id) || id;
      // Kaynak adları canlı veriden büyük dosya indirmemek için eşleşme tablosundan okunur.
      const adlar = new Map(d.kaynaklar.map((k) => [k.id, k.ad]));
      const kaynakAdi = (id) => adlar.get(id) || id;
      const topla = (alan) => d.siteler.reduce((t, s) => t + s[alan], 0);
      A.istatistikler(kutu, [
        { etiket: "Doğrulama yazısı", deger: A.sayi(topla("yazi")), not: `Son ${d.pencere.gun} gün · ${d.siteler.filter((s) => s.yazi).map((s) => `${s.ad} ${s.yazi}`).join(", ")}` },
        { etiket: "Etiketi okunan", deger: A.sayi(topla("etiketli")), not: `${A.sayi(topla("yanlis"))} tanesi “Yanlış”` },
        { etiket: "Karşılaştırılabilen iddia", deger: A.sayi(d.eslestirilen), not: "Görsel/video ve ayırt edilemeyen iddialar dışarıda" },
        { etiket: "Haberlerde eşleşen iddia", deger: A.sayi(d.yazilar.filter((y) => y.haberler.length).length), not: "Dar eşleştirme; kaçanlar olabilir" },
      ]);
      const reddeden = d.siteler.filter((s) => s.reddedildi).map((s) => s.ad);
      if (reddeden.length) {
        kutu.append(A.el("p", { class: "uyari-notu", metin: `${reddeden.join(", ")} yazı sayfalarına toplayıcımızın erişimini reddediyor. Bu sitenin yazıları beslemesinden listelenir; etiketleri okunamadığı için haber kartlarında rozet çıkmaz.` }));
      }
      const icerik = A.el("div", { class: "panel-icerik" });
      eslesmeCiz(icerik, d, siteAdi, kaynakAdi);
      kaynakCiz(icerik, d);
      konuCiz(icerik, d);
      yaziCiz(icerik, d, siteAdi);
      kutu.append(icerik);
    },
  });
})();
