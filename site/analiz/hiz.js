// İlk kim verdi ve ajans bağımlılığı paneli: veri/analiz/hiz.json (toplayici/analiz/hiz.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SATIR = 8;        // Olay listesinde bir seferde açılan
  const AZ_OLGUN = 100;   // Medyanlara giren olay bundan azsa panelin başında uyarı çıkar
  const EN_AZ_EKSEN = 60; // Zaman çizelgesinin en kısa ekseni (dakika)
  const DILLER = { tr: "Türkçe", en: "İngilizce" };
  // Zaman çizelgesinde medyana girmeyen satırların nedeni (toplayici/analiz/hiz.py)
  const DURUM = {
    g: "okuma boşluğu: daha erken bir haberi kaçmış olabilir",
    s: "çok geç: sonraki bir gelişme olabilir",
    t: "yayın saati yok, yalnız toplandığı an biliniyor",
    c: "bu dönemde CNN Türk beslemesinin saati güvenilir değildi",
    y: "yalnız yayın günü belli",
    p: "aynı saat birçok habere topluca verilmiş",
  };

  // Panel yeniden çizilince (tema, sekme) korunan seçimler
  const D = { dil: "tr", kat: "tum", ara: "", adet: SATIR, olay: null, kaynak: null };

  // Yalnızca bu panelin biçimleri
  document.head.append(A.el("style", { metin: `
    .hz-isi { border-collapse: separate; border-spacing: 2px; font-size: 12px; }
    .hz-isi thead th { vertical-align: bottom; color: var(--ikincil); font-weight: 600; }
    .hz-isi thead th span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; }
    .hz-isi tbody th { position: sticky; left: 0; z-index: 1; padding: 0 8px 0 0; background: var(--yuzey); text-align: left; font-weight: 600; white-space: nowrap; }
    .hz-isi td { min-width: 58px; padding: 3px 4px; border-radius: 4px; text-align: center; white-space: nowrap; font-variant-numeric: tabular-nums; line-height: 1.25; }
    .hz-isi td small { display: block; color: var(--ikincil); font-size: 10.5px; }
    .hz-isi td.hz-az { outline: 1px dashed var(--soluk); outline-offset: -2px; }
    .hz-isi td.hz-yok { color: var(--soluk); }
    .hz-suzgec { display: flex; flex-wrap: wrap; gap: 0 16px; }
    .hz-suzgec input { flex: 1 1 200px; min-width: 0; margin-bottom: 12px; padding: 8px 12px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); }
    .hz-olaylar { display: grid; gap: 6px; max-height: 300px; margin: 0; padding: 0 2px 0 0; overflow-y: auto; list-style: none; }
    .hz-olaylar button { display: flex; gap: 10px; align-items: baseline; width: 100%; padding: 8px 12px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font: inherit; text-align: left; cursor: pointer; }
    .hz-olaylar button[aria-pressed="true"] { border-color: var(--metin); box-shadow: inset 3px 0 0 var(--kirmizi); }
    .hz-olaylar b { flex: 0 0 2.2em; font-variant-numeric: tabular-nums; text-align: right; }
    .hz-olaylar span { min-width: 0; font-size: 13.5px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
    .hz-olaylar small { display: block; color: var(--soluk); font-weight: 500; }
    .hz-dugme { margin-top: 10px; padding: 8px 16px; border: 1px solid var(--cizgi); border-radius: 10px; background: var(--yuzey-2); color: var(--metin); font-weight: 700; cursor: pointer; }
    .hz-cizelge { margin-top: 14px; }
    .hz-cizelge h3 { margin: 0 0 2px; font-size: 15.5px; font-weight: 800; line-height: 1.35; }
    .hz-satirlar { display: grid; margin: 10px 0 0; padding: 0; list-style: none; }
    .hz-satirlar li { display: grid; grid-template-columns: minmax(92px, 150px) minmax(0, 1fr) 76px; gap: 2px 12px; align-items: center; padding: 8px 0; border-top: 1px solid var(--cizgi); }
    .hz-kaynak { font-size: 13px; font-weight: 700; overflow-wrap: anywhere; }
    .hz-iz { position: relative; height: 12px; margin: 0 6px; }
    .hz-iz::before { content: ""; position: absolute; top: 5px; left: 0; right: 0; height: 2px; background: var(--cizgi); }
    .hz-cubuk { position: absolute; top: 5px; left: 0; height: 2px; background: var(--seri-1); }
    .hz-nokta { position: absolute; top: 0; width: 12px; height: 12px; margin-left: -6px; border: 2px solid var(--seri-1); border-radius: 50%; background: var(--seri-1); }
    .hz-disi .hz-nokta { background: var(--yuzey); border-color: var(--soluk); }
    .hz-disi .hz-cubuk { background: var(--soluk); opacity: 0.5; }
    .hz-fark { font-size: 12.5px; font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .hz-disi .hz-fark { color: var(--soluk); font-weight: 500; }
    .hz-metin { grid-column: 2 / -1; min-width: 0; font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
    .hz-metin a, .hz-ornek a { color: var(--metin); text-decoration-color: var(--cizgi); text-underline-offset: 3px; }
    .hz-metin small { display: block; color: var(--soluk); font-size: 12px; }
    .hz-aa { display: inline-block; margin-left: 6px; padding: 0 7px; border: 1px solid var(--cizgi); border-radius: 999px; background: var(--yuzey-2); color: var(--ikincil); font-size: 11px; font-weight: 700; white-space: nowrap; }
    .hz-ornek { display: grid; gap: 10px; margin: 0; padding: 0; font-size: 13px; list-style: none; }
    .hz-ornek li { padding: 10px 12px; border: 1px solid var(--cizgi); border-radius: 10px; overflow-wrap: anywhere; }
    .hz-ornek p { margin: 0 0 3px; }
    .hz-ornek small { color: var(--soluk); }
    .hz-az-etiket { display: inline-block; margin-left: 6px; color: var(--soluk); font-size: 11px; white-space: nowrap; }
    @media (max-width: 560px) {
      .hz-satirlar li { grid-template-columns: minmax(0, 1fr) 76px; }
      .hz-iz { grid-column: 1 / -1; grid-row: 2; }
      .hz-fark { grid-column: 2; grid-row: 1; }
      .hz-metin { grid-column: 1 / -1; }
    }
  ` }));

  const dipnot = (kutu, metin) => kutu.append(A.el("p", { class: "dipnot", metin }));
  const uyari = (kutu, metin) => kutu.append(A.el("p", { class: "uyari-notu", metin }));
  const disBag = (link, ozellikler, ...icerik) => A.el("a", {
    href: /^https?:\/\//i.test(link) ? link : "#", target: "_blank", rel: "noopener noreferrer", ...ozellikler,
  }, ...icerik);
  const yuzde = (pay, toplam) => (toplam ? `%${A.sayi((pay / toplam) * 100, 0)}` : "—");
  const kisa = (dk) => (dk < 120 ? `${A.sayi(dk)} dk` : `${A.sayi(dk / 60, 1)} sa`);
  const katAdi = (d, id) => d.kategoriler.find((k) => k.id === id)?.ad || id;
  const dildekiler = (d) => d.kaynaklar.filter((k) => k.dil === D.dil);

  // [olay sayısı, medyan, ilk olduğu olay, alt çeyrek, üst çeyrek]
  const ozet = (kaynak, kat) => {
    const g = kaynak.gecikme[kat];
    return g ? { n: g[0], medyan: g[1], ilk: g[2], alt: g[3], ust: g[4] } : { n: 0 };
  };

  // ---------------------------------------------------------------- en hızlı kaynaklar

  function siralamaCiz(kutu, d) {
    const kart = A.bolum(kutu, "En hızlı kaynaklar",
      `Bir olayda kaynağın ilk haberi, o olayın bilinen ilk haberinden kaç dakika sonra yayımlanmış? Çubuk, kaynağın verdiği olaylardaki medyan gecikmedir; kısa çubuk daha erken demektir. En az ${d.ayar.en_az_ornek} olayı olan kaynaklar sıralanır.`);
    const alan = A.el("div");
    function cizdir() {
      A.temizle(alan);
      const hepsi = dildekiler(d).map((k) => ({ k, s: ozet(k, D.kat) })).filter((x) => x.s.n);
      const sirali = hepsi.filter((x) => x.s.n >= d.ayar.en_az_ornek)
        .sort((a, b) => a.s.medyan - b.s.medyan || b.s.ilk / b.s.n - a.s.ilk / a.s.n || b.s.n - a.s.n);
      const yetersiz = hepsi.filter((x) => x.s.n < d.ayar.en_az_ornek);
      if (!sirali.length) {
        A.bos(alan, "Veri birikiyor", `Bu seçimde henüz ${d.ayar.en_az_ornek} olaya ulaşan kaynak yok (karşılaştırma başlangıcı: ${A.zaman(d.pencere.baslangic)}).`);
      } else {
        if (sirali.every((x) => x.s.n < d.ayar.az_veri)) {
          uyari(alan, `Az veri: bu seçimde hiçbir kaynağın olay sayısı ${d.ayar.az_veri}’ye ulaşmadı. Sıralama birkaç haberle büyük ölçüde değişir.`);
        }
        A.grafik(alan, {
          tur: "bar", yatay: true, birim: "dk", sutunAdi: "Kaynak", yukseklik: sirali.length * 26 + 70,
          aciklama: `İlk habere göre medyan gecikme, ${D.kat === "tum" ? "bütün konular" : katAdi(d, D.kat)}`,
          etiketler: sirali.map((x) => `${x.k.ad} (${x.s.n})`),
          seriler: [{ ad: "Medyan gecikme (dk)", degerler: sirali.map((x) => x.s.medyan) }],
          ekSutunlar: [
            { ad: "Olay", degerler: sirali.map((x) => x.s.n) },
            { ad: "İlk verdiği olay", degerler: sirali.map((x) => x.s.ilk) },
            { ad: "Alt çeyrek (dk)", degerler: sirali.map((x) => x.s.alt) },
            { ad: "Üst çeyrek (dk)", degerler: sirali.map((x) => x.s.ust) },
          ],
          ipucu: (i) => {
            const s = sirali[i].s;
            return [`${A.sayi(s.n)} olay, ${A.sayi(s.ilk)} tanesinde ilk (aynı dakika dahil)`, `Olayların orta yarısı: ${kisa(s.alt)} – ${kisa(s.ust)}`];
          },
        });
        dipnot(alan, "Parantez içindeki sayı, medyanın dayandığı olay sayısıdır. Her kaynak yalnız kendi verdiği olaylarla ölçülür; kaynakların olayları aynı değildir.");
      }
      if (yetersiz.length) dipnot(alan, `Olay sayısı yetmediği için sıralanmayanlar: ${yetersiz.map((x) => `${x.k.ad} (${x.s.n})`).join(", ")}.`);
    }
    A.secim(kart, {
      etiket: "Konu", deger: D.kat, secenekler: [["tum", "Tümü"], ...d.kategoriler.map((k) => [k.id, k.ad])],
      degisince: (v) => { D.kat = v; cizdir(); },
    });
    kart.append(alan);
    cizdir();
  }

  function isiCiz(kutu, d) {
    const kart = A.bolum(kutu, "Konu × kaynak: medyan gecikme",
      "Konular ana sayfanın kategorileridir. Üstteki değer medyan gecikme, alttaki “n” dayandığı olay sayısıdır; koyu hücre daha erken demektir.");
    const satirlar = dildekiler(d).filter((k) => ozet(k, "tum").n).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
    if (!satirlar.length) return A.birikiyor(kart, d.pencere.baslangic);
    const katlar = [{ id: "tum", ad: "Tümü" }, ...d.kategoriler.filter((kat) => satirlar.some((k) => ozet(k, kat.id).n))];
    const hucre = (k, kat) => {
      const s = ozet(k, kat.id);
      if (!s.n) return A.el("td", { class: "hz-yok", title: `${k.ad} · ${kat.ad}: örnek yok`, metin: "·" });
      const baslik = `${k.ad} · ${kat.ad}: ${s.n} olay, ${s.ilk} tanesinde ilk`;
      if (s.n < d.ayar.en_az_ornek) return A.el("td", { class: "hz-yok", title: baslik }, "—", A.el("small", { metin: `n=${s.n}` }));
      const az = s.n < d.ayar.az_veri;
      const guc = Math.round(Math.max(0, 1 - s.medyan / 240) * (az ? 22 : 55)); // 4 saat ve üstü renksiz
      return A.el("td", {
        class: az ? "hz-az" : null, title: `${baslik}${az ? " (az veri)" : ""}`,
        style: `background:color-mix(in srgb, var(--seri-1) ${guc}%, var(--yuzey-2))`,
      }, kisa(s.medyan), A.el("small", { metin: `n=${s.n}` }));
    };
    kart.append(A.el("div", { class: "tablo-sar" }, A.el("table", { class: "hz-isi", "aria-label": "Kaynak ve konu bazında medyan gecikme" },
      A.el("thead", null, A.el("tr", null, A.el("th"), katlar.map((kat) => A.el("th", { scope: "col" }, A.el("span", { metin: kat.ad }))))),
      A.el("tbody", null, satirlar.map((k) => A.el("tr", null, A.el("th", { scope: "row", metin: k.ad }), katlar.map((kat) => hucre(k, kat))))))));
    dipnot(kart, `Kesik çerçeve: ${d.ayar.az_veri} olaydan küçük örnek (az veri). ${d.ayar.en_az_ornek} olaydan küçük örnekte medyan yazılmaz. Bir olay birden çok konuya girebilir.`);
  }

  // ---------------------------------------------------------------- olay zaman çizelgesi

  function cizelge(alan, d, olay) {
    const adlar = new Map(d.kaynaklar.map((k) => [k.id, k.ad]));
    const eksen = Math.max(EN_AZ_EKSEN, ...olay.satirlar.map((s) => s[1] || 0));
    const satir = ([kaynak, dk, kod, baslik, link, aa]) => {
      const yer = dk == null ? null : (dk / eksen) * 100;
      return A.el("li", { class: kod ? "hz-disi" : null },
        A.el("span", { class: "hz-kaynak", metin: adlar.get(kaynak) || kaynak }),
        A.el("span", { class: "hz-iz", "aria-hidden": "true" }, yer != null && [
          A.el("span", { class: "hz-cubuk", style: `width:${yer}%` }), A.el("span", { class: "hz-nokta", style: `left:${yer}%` })]),
        A.el("span", { class: "hz-fark", metin: dk == null ? "saat ?" : dk === 0 ? "ilk" : `+${kisa(dk)}` }),
        A.el("span", { class: "hz-metin" }, disBag(link, { metin: baslik }),
          aa === 1 && A.el("span", { class: "hz-aa", title: "Başlığı ve özeti aynı olaydaki bir AA haberine çok yakın", metin: "AA metnine yakın" }),
          kod && A.el("small", { metin: `Medyana girmez: ${DURUM[kod] || kod}.` })));
    };
    alan.replaceChildren(
      A.el("h3", { metin: olay.baslik }),
      A.el("p", { class: "dipnot", metin: `Bilinen ilk haber: ${A.zaman(olay.zaman)} (Türkiye saati) · saati bilinen ${olay.kaynak} kaynak · ${olay.kat.map((k) => katAdi(d, k)).join(", ")} · eksen: ${kisa(eksen)}${olay.olgun ? "" : ` · ilk haberin üzerinden ${d.ayar.bekleme_saat} saat geçmedi, yeni kaynaklar eklenebilir; olay henüz medyanlara girmiyor`}` }),
      A.el("ol", { class: "hz-satirlar" }, olay.satirlar.map(satir)),
    );
  }

  function olayCiz(kutu, d) {
    const kart = A.bolum(kutu, "Olayın yayılma zaman çizelgesi",
      "Bir olay seçin: her kaynağın o olaydaki ilk haberinin yayın saati, bilinen ilk habere göre sıralanır. Saatler kaynakların beyanıdır.");
    const suzgec = A.el("div", { class: "hz-suzgec" });
    const liste = A.el("div");
    const alan = A.el("div", { class: "hz-cizelge" });

    function listele() {
      const aranan = D.ara.trim().toLocaleLowerCase("tr-TR");
      const olaylar = d.olaylar.filter((o) => o.dil === D.dil
        && (!aranan || [o.baslik, ...o.satirlar.map((s) => s[3])].some((m) => m.toLocaleLowerCase("tr-TR").includes(aranan))));
      liste.replaceChildren();
      if (!olaylar.length) {
        alan.replaceChildren();
        return A.bos(liste, "Olay yok", aranan ? "Aramaya uyan olay yok." : "Karşılaştırılacak olay henüz birikmedi.");
      }
      const secili = olaylar.find((o) => o.id === D.olay) || olaylar[0];
      const gorunen = olaylar.slice(0, D.adet);
      const ul = A.el("ul", { class: "hz-olaylar" }, gorunen.map((o) => A.el("li", null, A.el("button", {
        type: "button", "aria-pressed": String(o === secili), "data-olay": o.id, title: `${o.kaynak} kaynak`,
        onclick() {
          D.olay = o.id;
          ul.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.olay === o.id)));
          cizelge(alan, d, o);
        },
      }, A.el("b", { metin: String(o.kaynak) }), A.el("span", null, o.baslik, A.el("small", { metin: A.zaman(o.zaman) }))))));
      liste.append(ul);
      if (olaylar.length > gorunen.length) {
        liste.append(A.el("button", {
          type: "button", class: "hz-dugme", metin: `Daha fazla olay göster (${A.sayi(olaylar.length - gorunen.length)} kaldı)`,
          onclick: () => { D.adet += SATIR * 3; listele(); },
        }));
      }
      cizelge(alan, d, secili);
    }

    const giris = A.el("input", { type: "search", placeholder: "Olay ya da başlıkta ara", "aria-label": "Olay başlıklarında ara", autocomplete: "off", oninput: (e) => { D.ara = e.target.value; D.adet = SATIR; listele(); } });
    giris.value = D.ara;
    suzgec.append(giris);
    kart.append(suzgec, liste, alan);
    const listelenen = d.olaylar.filter((o) => o.dil === D.dil).length, tum = d.olay.dil[D.dil] || 0;
    if (tum > listelenen) dipnot(kart, `Sayfa küçük kalsın diye ${A.sayi(tum)} olayın ${A.sayi(listelenen)} tanesi listelenir: en çok kaynakta yer alanlar ve en yeniler. Medyanlar bütün olaylardan hesaplanır.`);
    listele();
  }

  // ---------------------------------------------------------------- ajans bağımlılığı

  function ajansCiz(kutu, d) {
    const a = d.ajans, ayar = a.ayar;
    const kart = A.bolum(kutu, "AA metnine yakınlık (Türkçe kaynaklar)",
      `Kaynağın haberlerinin ne kadarında başlık ve özet, aynı olaydaki bir Anadolu Ajansı haberine ±${ayar.pencere_saat} saat içinde çok benziyor? Yakınlık otomatik ölçülür; metnin kimden kime geçtiğini göstermez.`);
    const hepsi = a.kaynaklar.filter((k) => k.haber);
    const uygun = hepsi.filter((k) => k.haber >= ayar.en_az_haber).sort((x, y) => y.yakin / y.haber - x.yakin / x.haber || y.haber - x.haber);
    if (!uygun.length) return A.birikiyor(kart, d.pencere.baslangic);
    if (uygun.every((k) => k.haber < ayar.az_veri)) uyari(kart, `Az veri: hiçbir kaynakta ${ayar.az_veri} habere ulaşılmadı.`);
    if (uygun.some((k) => k.yakin)) {
      A.grafik(kart, {
        tur: "bar", yatay: true, birim: "%", sutunAdi: "Kaynak", yukseklik: uygun.length * 26 + 70,
        aciklama: "Haberlerinin AA metnine çok yakın olanlarının payı",
        etiketler: uygun.map((k) => k.ad),
        seriler: [{ ad: "AA metnine çok yakın (%)", degerler: uygun.map((k) => Math.round((k.yakin / k.haber) * 1000) / 10) }],
        ipucu: (i) => [`${A.sayi(uygun[i].haber)} haberin ${A.sayi(uygun[i].yakin)} tanesi`],
      });
    } else {
      A.birikiyor(kart, d.pencere.baslangic, "Henüz eşiği geçen haber bulunamadı.");
    }
    A.tablo(kart, {
      aciklama: "Kaynak başına AA metnine yakınlık sayıları",
      sutunlar: [{ ad: "Kaynak" }, { ad: "Sahiplik" }, { ad: "Haber", sayi: true }, { ad: "AA ile aynı olayda", sayi: true },
        { ad: "AA metnine çok yakın", sayi: true }, { ad: "Oran", sayi: true }, { ad: "AA saati daha erken", sayi: true }],
      satirlar: hepsi.sort((x, y) => x.ad.localeCompare(y.ad, "tr")).map((k) => [
        k.kapsam === "genel" ? k.ad : `${k.ad} (${A.KAPSAM[k.kapsam] || k.kapsam})`,
        A.SAHIPLIK[k.sahiplik] || k.sahiplik, k.haber, k.ortak, k.yakin,
        {
          deger: k.haber >= ayar.en_az_haber ? k.yakin / k.haber : null,
          dugum: A.el("span", null, k.haber >= ayar.en_az_haber ? yuzde(k.yakin, k.haber) : "—",
            k.haber < ayar.az_veri && A.el("span", { class: "hz-az-etiket", metin: "⚠ az veri" })),
        },
        { metin: k.saatli ? `${A.sayi(k.aa_once)} / ${A.sayi(k.saatli)}` : "—", deger: k.saatli ? k.aa_once / k.saatli : null },
      ]),
    });
    dipnot(kart, `“Haber”: özeti olan haberler (köşe yazıları hariç). “AA saati daha erken”: saati bilinen yakın çiftlerin kaçında AA’nın yayın saati kaynağınkinden önce. Dönemde ${A.sayi(a.aa_haber)} AA haberi toplandı${a.aa_bosluk_dk ? `; AA beslemelerinde toplam ${A.sure(a.aa_bosluk_dk)} olası okuma boşluğu var` : ""}. Toplanamayan AA haberiyle eşleşme kurulamayacağı için oranlar alt sınır sayılmalıdır. DHA ve İHA taranmadığı için bu ajanslara yakınlık ölçülmez.`);

    const ornekli = uygun.filter((k) => k.ornek.length);
    if (!ornekli.length) return;
    const ornekKart = A.bolum(kutu, "Eşleşme örnekleri",
      "Sonucu gözle denetlemek için: kaynağın en yeni yakın haberleri ve eşiğe en yakın örneği. Benzerlik 0 (ortak parça yok) ile 1 (aynı metin) arasındadır.");
    if (!ornekli.some((k) => k.id === D.kaynak)) D.kaynak = ornekli[0].id;
    const alan = A.el("div");
    function cizdir() {
      const k = ornekli.find((x) => x.id === D.kaynak);
      alan.replaceChildren(A.el("ul", { class: "hz-ornek" }, k.ornek.map(([baslik, link, aaBaslik, aaLink, benzerlik, dk]) => A.el("li", null,
        A.el("p", null, A.el("b", { metin: `${k.ad}: ` }), disBag(link, { metin: baslik })),
        A.el("p", null, A.el("b", { metin: "AA: " }), disBag(aaLink, { metin: aaBaslik })),
        A.el("small", { metin: `Benzerlik ${A.sayi(benzerlik, 2)}${dk == null ? "" : dk > 0 ? ` · AA’nın saati ${kisa(dk)} önce` : dk < 0 ? ` · AA’nın saati ${kisa(-dk)} sonra` : " · aynı dakika"}` })))));
    }
    A.secim(ornekKart, { etiket: "Kaynak", deger: D.kaynak, secenekler: ornekli.map((k) => [k.id, k.ad]), degisince: (v) => { D.kaynak = v; cizdir(); } });
    ornekKart.append(alan);
    cizdir();
  }

  A.kaydet({
    id: "hiz",
    ad: "İlk kim verdi",
    aciklama: "Çok kaynaklı olaylar kaynaklar arasında ne hızda yayılıyor ve hangi haberler Anadolu Ajansı metnine çok yakın? Saatler kaynakların beyanıdır, eşleşme otomatiktir; erken yayımlamak haberin kaynağı olmak anlamına gelmez.",
    async ciz(kutu) {
      const d = await A.veri("hiz");
      A.kunye(kutu, d);
      const aaToplam = d.ajans.kaynaklar.reduce((t, k) => [t[0] + k.yakin, t[1] + k.haber], [0, 0]);
      A.istatistikler(kutu, [
        { etiket: "Çok kaynaklı olay", deger: A.sayi(d.olay.toplam), not: `Saati bilinen en az ${d.ayar.en_az_kaynak} kaynak; ${A.zaman(d.pencere.baslangic)} sonrasında başlayan` },
        { etiket: "Medyanlara giren", deger: A.sayi(d.olay.olgun), not: `İlk haberinin üzerinden en az ${d.ayar.bekleme_saat} saat geçen` },
        { etiket: "AA metnine çok yakın", deger: yuzde(aaToplam[0], aaToplam[1]), not: `Diğer Türkçe kaynakların ${A.sayi(aaToplam[1])} haberinin ${A.sayi(aaToplam[0])} tanesi` },
      ]);
      if (d.olay.olgun < AZ_OLGUN) {
        uyari(kutu, `Veri henüz az: karşılaştırma ${A.zaman(d.pencere.baslangic)} tarihinden itibaren yapılabiliyor ve medyanlara giren ${A.sayi(d.olay.olgun)} olay var. Sıralamalar kaynakları karşılaştırmak için henüz güvenilir değil.`);
      }
      const icerik = A.el("div", { class: "panel-icerik" });
      function cizdir() {
        A.temizle(icerik);
        if (d.olay.toplam) {
          siralamaCiz(icerik, d);
          isiCiz(icerik, d);
          olayCiz(icerik, d);
        } else {
          A.birikiyor(icerik, d.pencere.baslangic);
        }
      }
      const diller = Object.keys(DILLER).filter((dil) => d.olay.dil[dil]);
      if (diller.length && !diller.includes(D.dil)) D.dil = diller[0];
      if (diller.length > 1) {
        A.secim(kutu, {
          etiket: "Olayların dili", deger: D.dil, secenekler: diller.map((dil) => [dil, `${DILLER[dil]} (${A.sayi(d.olay.dil[dil])} olay)`]),
          degisince: (v) => { D.dil = v; D.kat = "tum"; D.adet = SATIR; D.olay = null; cizdir(); },
        });
      }
      kutu.append(icerik);
      cizdir();
      const ajans = A.el("div", { class: "panel-icerik" });
      kutu.append(ajans);
      ajansCiz(ajans, d);
    },
  });
})();
