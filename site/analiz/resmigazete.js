// Resmî Gazete paneli: veri/analiz/resmigazete.json (toplayici/analiz/resmigazete.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SATIR = 25; // Madde listesinde bir seferde açılan satır
  const DURUM = {
    haber: "Haber oldu", yok: "Bulunamadı", acik: "Henüz erken", veri: "Haber verisi eksik", disi: "Eşleştirilmiyor",
  };
  const NEDEN = {
    yargi: "Yargı kararlarının başlığı yalnız mahkeme ve dosya numarası verdiği için haberlerle eşleştirilmez.",
    numara: "Başlık yalnız kurul kararının numarasını verdiği için haberlerle eşleştirilmez.",
    kalip: "Başlıkta konuyu ayırt eden kelime olmadığı için haberlerle eşleştirilmez.",
  };

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { tur: "", durum: "", adet: SATIR };

  // Yalnızca bu panelin biçimleri. Durum renk yanında yazıyla da ayrılır.
  document.head.append(A.el("style", { metin: `
    .rg-liste { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .rg-liste > li { display: grid; gap: 6px; min-width: 0; padding: 12px 14px; border: 1px solid var(--cizgi); border-radius: 12px; overflow-wrap: anywhere; }
    .rg-ust { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: var(--soluk); font-size: 12.5px; }
    .rg-baslik { color: var(--metin); font-size: 14.5px; font-weight: 700; text-underline-offset: 3px; }
    .rg-sonuc { margin: 0; font-size: 13.5px; }
    .rg-sonuc a { color: var(--metin); text-underline-offset: 3px; }
    .rg-durum { padding: 1px 8px; border: 1px solid var(--cizgi); border-radius: 999px; color: var(--metin); font-weight: 700; }
    .rg-haber { border-width: 2px; border-color: var(--seri-1); }
    .rg-yok { border-style: dashed; border-color: var(--soluk); }
    .rg-liste summary { cursor: pointer; font-size: 13px; font-weight: 700; }
    .rg-haberler { display: grid; gap: 4px; margin: 8px 0 0; padding: 0 0 0 12px; border-left: 3px solid var(--cizgi); list-style: none; font-size: 13.5px; }
    .rg-haberler a { color: var(--metin); text-underline-offset: 3px; }
    .rg-haberler small { display: block; color: var(--soluk); font-size: 12px; }
    .rg-dugme { margin-top: 10px; padding: 8px 16px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font-weight: 700; cursor: pointer; }
    .rg-suzgec { display: flex; flex-wrap: wrap; gap: 0 16px; }
  ` }));

  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const disBag = (adres, ozellik) => (/^https?:\/\//i.test(adres)
    ? A.el("a", { href: adres, target: "_blank", rel: "noopener noreferrer", ...ozellik })
    : A.el("span", ozellik));
  const yuzde = (pay, payda) => Math.round((100 * pay) / payda);

  function oranCiz(kutu, d) {
    const kart = A.bolum(kutu, "Türe göre haberleşme oranı",
      `Yayımlandığı gün ve sonraki iki gün içinde en az bir kaynakta konusu eşleşen haber bulunan maddelerin payı. Yalnızca ${d.ayar.pencere_gun} günlük penceresi dolmuş ve o günlerin haber verisi yeterli olan maddeler sayılır.`);
    const turler = d.turler.filter((t) => t.payda).sort((a, b) => b.payda - a.payda);
    if (!turler.length) return A.birikiyor(kart, d.pencere.baslangic, "Henüz penceresi dolmuş ve karşılaştırılabilen madde yok.");
    const ad = (t) => `${t.ad} (${A.sayi(t.payda)}${t.payda < d.ayar.az_veri ? "*" : ""})`; // Dar ekrana sığsın
    A.grafik(kart, {
      tur: "bar", yatay: true, birim: "%", sutunAdi: "Tür (karşılaştırılan madde)",
      aciklama: "Madde türüne göre haberlerde karşılığı bulunan maddelerin yüzdesi",
      etiketler: turler.map(ad),
      seriler: [{ ad: "Haber olan (%)", degerler: turler.map((t) => yuzde(t.pay, t.payda)), renk: A.renk(0) }],
      ekSutunlar: [
        { ad: "Haber olan", degerler: turler.map((t) => t.pay) },
        { ad: "Karşılaştırılan", degerler: turler.map((t) => t.payda) },
      ],
      ipucu: (i) => [`${A.sayi(turler[i].payda)} maddeden ${A.sayi(turler[i].pay)} tanesi`],
      yukseklik: 70 + turler.length * 34,
    });
    if (turler.some((t) => t.payda < d.ayar.az_veri)) {
      dipnot(kart, `* Az veri: oran ${d.ayar.az_veri} maddeden azına dayanıyor; karşılaştırma için kullanmayın.`);
    }
    dipnot(kart, "Tek bir toplu haber (örneğin “acele kamulaştırma kararları”) aynı günün birden çok maddesini karşılayabilir. Yargı kararları ve yalnız numara veren başlıklar oranda yoktur.");
    if (d.dar_tarama) {
      dipnot(kart, `Sayılan maddelerin ${A.sayi(d.dar_tarama)} tanesi ${A.tarih(d.genis_tarama)} öncesine ait: o günlerde daha az kaynak daha seyrek taranıyordu, “bulunamadı” sayısı bu yüzden yüksek çıkabilir.`);
    }
  }

  function haberOgesi(h, kaynakAdi) {
    return A.el("li", null, disBag(h.l, { metin: h.b }),
      A.el("small", { metin: [kaynakAdi(h.k), A.zaman(h.t), h.rg && "Resmî Gazete’yi anıyor"].filter(Boolean).join(" · ") }));
  }

  function sonucSatiri(m, d, kaynakAdi) {
    const rozet = A.el("span", { class: `rg-durum rg-${m.d}`, metin: DURUM[m.d] });
    if (m.d === "disi") return A.el("p", { class: "rg-sonuc" }, rozet, ` ${NEDEN[m.neden] || ""}`);
    const ara = disBag(`https://www.google.com/search?q=${encodeURIComponent(`${m.a} resmi gazete`)}`, { metin: "Elle doğrula (Google)" });
    if (m.d === "haber") {
      return [
        A.el("p", { class: "rg-sonuc" }, rozet, ` Resmî Gazete’de yayımlandı → ${A.sayi(m.n)} kaynakta haber oldu`, m.s ? "." : " (pencere dolmadığı ya da veri eksik olduğu için orana girmiyor)."),
        A.el("details", null,
          A.el("summary", { metin: m.adet > m.haberler.length ? `Haberleri göster (${m.haberler.length} / ${A.sayi(m.adet)})` : `Haberleri göster (${A.sayi(m.adet)})` }),
          m.ikiz && A.el("p", { class: "dipnot", metin: "Aynı sayıda başlığı neredeyse aynı olan başka madde var; haberin hangisini anlattığı başlıktan ayrılamıyor." }),
          A.el("ul", { class: "rg-haberler" }, m.haberler.map((h) => haberOgesi(h, kaynakAdi)))),
      ];
    }
    const metin = {
      yok: ` Resmî Gazete’de yayımlandı → yayım günü ve sonraki ${d.ayar.pencere_gun - 1} günde taradığımız beslemelerde bulunamadı. `,
      acik: " Şimdiye kadar eşleşen haber yok; üç günlük pencere henüz dolmadı. ",
      veri: " O günlerin haber verisi elimizde yok ya da çok eksik. ",
    }[m.d];
    return A.el("p", { class: "rg-sonuc" }, rozet, metin, ara);
  }

  function maddeCiz(kutu, d, kaynakAdi) {
    const kart = A.bolum(kutu, "Maddeler",
      "En yeni sayı üstte. Eşleştirme otomatiktir: bir haber maddeyi değil aynı konudaki başka bir gelişmeyi anlatıyor olabilir, farklı kelimelerle yazılmış bir haber de gözden kaçabilir. Başlıkları ve Resmî Gazete metnini açıp kontrol edin.");
    const turAdi = new Map(d.turler.map((t) => [t.id, t.ad]));
    const suzgec = A.el("div", { class: "rg-suzgec" });
    const alan = A.el("div");
    function cizdir() {
      alan.replaceChildren();
      // Tür ve durum seçilmeden eşleştirilmeyenler (çoğu yargı kararı) listeyi doldurmasın.
      const gizli = D.tur || D.durum ? 0 : d.maddeler.filter((m) => m.d === "disi").length;
      const liste = d.maddeler.filter((m) => (!D.tur || m.tur === D.tur) && (D.durum ? m.d === D.durum : D.tur || m.d !== "disi"));
      if (!liste.length) return A.bos(alan, "Madde yok", "Bu seçime uyan madde yok.");
      dipnot(alan, `${A.sayi(liste.length)} madde${gizli ? ` · eşleştirilmeyen ${A.sayi(gizli)} madde (çoğu yargı kararı) listede yok; Durum’dan seçilebilir` : ""}`);
      alan.append(A.el("ul", { class: "rg-liste" }, liste.slice(0, D.adet).map((m) => A.el("li", null,
        A.el("div", { class: "rg-ust", metin: [A.tarih(m.g), m.m && `${m.m}. mükerrer sayı`, turAdi.get(m.tur), m.k].filter(Boolean).join(" · ") }),
        disBag(m.l, { class: "rg-baslik", metin: m.b }),
        sonucSatiri(m, d, kaynakAdi)))));
      if (liste.length > D.adet) {
        alan.append(A.el("button", {
          type: "button", class: "rg-dugme", metin: `Daha fazla göster (${A.sayi(liste.length - D.adet)} kaldı)`,
          onclick: () => { D.adet += SATIR; cizdir(); },
        }));
      }
    }
    const sec = (alanAdi, etiket, secenekler) => A.secim(suzgec, {
      etiket, secenekler, deger: D[alanAdi], degisince: (v) => { D[alanAdi] = v; D.adet = SATIR; cizdir(); },
    });
    const adet = (alanAdi, deger) => d.maddeler.filter((m) => m[alanAdi] === deger).length;
    sec("tur", "Tür", [["", "Tümü"], ...d.turler.map((t) => [t.id, `${t.ad} (${A.sayi(adet("tur", t.id))})`])]);
    sec("durum", "Durum", [["", "Hepsi"], ...Object.entries(DURUM).map(([k, ad]) => [k, `${ad} (${A.sayi(adet("d", k))})`])]);
    kart.append(suzgec, alan);
    cizdir();
  }

  function kaynakCiz(kutu, d) {
    const kart = A.bolum(kutu, "Hangi kaynakların listelerinde?",
      "Listelenen maddelerle eşleşen haberi bulunan kaynaklar. Sayılar kaynakların ne kadar haber yayımladığına ve beslemelerinin ne kadarını görebildiğimize de bağlıdır.");
    if (!d.kaynaklar.length) return A.birikiyor(kart, null, "Henüz hiçbir kaynakta eşleşen haber yok.");
    A.tablo(kart, {
      aciklama: "Resmî Gazete maddeleriyle eşleşen haberi bulunan kaynaklar",
      sutunlar: [{ ad: "Kaynak" }, { ad: "Sahiplik" }, { ad: "Eşleşen madde", sayi: true }, { ad: "Eşleşen haber", sayi: true }],
      satirlar: d.kaynaklar.map((k) => [k.ad, A.SAHIPLIK[k.sahiplik] || k.sahiplik, k.madde, k.haber]),
    });
    dipnot(kart, "Bir kaynağın tabloda olmaması, o maddeleri hiç haber yapmadığını göstermez.");
  }

  A.kaydet({
    id: "resmigazete",
    ad: "Resmî Gazete",
    aciklama: "Resmî Gazete’de yayımlananlar haber oluyor mu? Günlük sayıların maddeleri ve taradığımız beslemelerdeki karşılıkları.",
    async ciz(kutu) {
      const d = await A.veri("resmigazete");
      A.kunye(kutu, d);
      if (d.okuma.red) {
        kutu.append(A.el("p", { class: "uyari-notu", metin: "resmigazete.gov.tr toplayıcımızın isteğini reddetti; yeni sayılar eklenmiyor olabilir." }));
      } else if (d.okuma.basarili === false) {
        kutu.append(A.el("p", { class: "uyari-notu", metin: "Resmî Gazete son denemede okunamadı; yeni sayılar eksik olabilir." }));
      }
      if (!d.maddeler.length) return A.birikiyor(kutu, null, "Henüz Resmî Gazete sayısı toplanmadı.");
      const say = (durum) => d.maddeler.filter((m) => m.d === durum).length;
      const payda = d.turler.reduce((t, x) => t + x.payda, 0);
      const pay = d.turler.reduce((t, x) => t + x.pay, 0);
      const disi = say("disi");
      A.istatistikler(kutu, [
        { etiket: "Madde (ilanlar hariç)", deger: A.sayi(d.maddeler.length), not: `Son ${d.ayar.gun} günde ${A.sayi(d.sayi)} sayı` },
        { etiket: "Eşleştirilebilen", deger: A.sayi(d.maddeler.length - disi), not: `${A.sayi(disi)} madde başlığından eşleştirilemiyor` },
        { etiket: "Haber olan", deger: payda ? `%${yuzde(pay, payda)}` : "—", not: payda ? `Karşılaştırılan ${A.sayi(payda)} maddenin ${A.sayi(pay)} tanesi${payda < d.ayar.az_veri ? " (az veri)" : ""}` : "Henüz penceresi dolan madde yok" },
        { etiket: "Henüz erken / veri eksik", deger: `${A.sayi(say("acik"))} / ${A.sayi(say("veri"))}`, not: "Orana girmez" },
      ]);
      const adlar = new Map(d.kaynaklar.map((k) => [k.id, k.ad]));
      const icerik = A.el("div", { class: "panel-icerik" });
      oranCiz(icerik, d);
      maddeCiz(icerik, d, (id) => adlar.get(id) || id);
      kaynakCiz(icerik, d);
      kutu.append(icerik);
    },
  });
})();
