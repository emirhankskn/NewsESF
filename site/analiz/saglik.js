// Veri sağlığı paneli: veri/analiz/saglik.json (toplayici/analiz/saglik.py).
(() => {
  "use strict";

  const A = ANALIZ;
  const SON_CALISMA = 96; // Toplama aralığı grafiğinde gösterilen son çalışma sayısı
  const DURUM = {
    t: { ad: "Okundu", simge: "" },
    k: { ad: "Kısmen (bazı adresler okunamadı)", simge: "!" },
    b: { ad: "Olası boşluk", simge: "≈" },
    y: { ad: "Okunamadı", simge: "✕" },
    "-": { ad: "O çalışmada taranmıyordu", simge: "" },
  };
  let secilenKaynak = ""; // Günlük grafikte seçili kaynak; tema değişince korunur

  function ozetCiz(kutu, d) {
    const o = d.ozet, veriSeti = d.veri_seti;
    A.istatistikler(kutu, [
      { etiket: "Arşivdeki haber", deger: A.sayi(veriSeti.haber), not: `${A.tarih(veriSeti.ilk_gun)} tarihinden beri` },
      {
        etiket: "Son toplama", deger: A.zaman(o.son_calisma),
        not: o.son ? `${o.son.kaynak - o.son.okunamayan}/${o.son.kaynak} kaynak okundu` : "Kayıt yok",
      },
      { etiket: "Tipik toplama aralığı", deger: A.sure(o.medyan_aralik_dk), not: `${A.sayi(o.calisma)} çalışmanın medyanı` },
      { etiket: "En uzun ara", deger: A.sure(o.en_uzun_aralik_dk), not: o.en_uzun_aralik_bitis ? `${A.zaman(o.en_uzun_aralik_bitis)} öncesinde` : "" },
    ]);
  }

  function zamanCiz(kutu, d) {
    const kart = A.bolum(kutu, "Toplama zamanları",
      "Her sütun bir çalışmadır; yüksekliği bir önceki çalışmadan bu yana geçen süreyi gösterir. Uzun aralarda kısa listeli kaynaklarda haber kaçabilir.");
    const liste = d.calismalar.filter((c) => c.aralik_dk != null).slice(-SON_CALISMA);
    if (liste.length < 2) return A.birikiyor(kart, d.ozet.ilk_calisma);
    A.grafik(kart, {
      tur: "bar", birim: "dk", sutunAdi: "Çalışma", aciklama: "Çalışmalar arasındaki süre (dakika)",
      etiketler: liste.map((c) => A.zaman(c.zaman)),
      seriler: [{ ad: "Önceki çalışmadan bu yana (dk)", degerler: liste.map((c) => c.aralik_dk) }],
      ekSutunlar: [
        { ad: "Yeni haber", degerler: liste.map((c) => c.yeni) },
        { ad: "Süre (sn)", degerler: liste.map((c) => c.sure) },
        { ad: "Okunamayan", degerler: liste.map((c) => c.okunamayan) },
        { ad: "Kısmen", degerler: liste.map((c) => c.kismi) },
        { ad: "Boşluk", degerler: liste.map((c) => c.bosluk) },
      ],
      ipucu: (i) => [
        `Yeni haber: ${A.sayi(liste[i].yeni)}`, `Çalışma süresi: ${A.sayi(liste[i].sure, 1)} sn`,
        `Okunamayan: ${liste[i].okunamayan} · kısmen: ${liste[i].kismi} · boşluk: ${liste[i].bosluk}`,
      ],
    });
  }

  function kaynakCiz(kutu, d) {
    const kart = A.bolum(kutu, "Kaynak başına haber sayısı",
      `Son ${d.pencere.gun} günde arşive giren haberler. Kaynakların yayın hacmi ve bize açtığı listeler farklıdır; bu sayılar önem ya da nitelik ölçüsü değildir.`);
    const liste = d.kaynaklar.filter((k) => k.haber).sort((a, b) => b.haber - a.haber);
    if (!liste.length) return A.birikiyor(kart, d.veri_seti.ilk_gun);
    A.grafik(kart, {
      tur: "bar", yatay: true, sutunAdi: "Kaynak", aciklama: "Kaynak başına haber sayısı",
      yukseklik: liste.length * 22 + 40,
      etiketler: liste.map((k) => k.ad + (k.sonradan ? " *" : "")),
      seriler: [{ ad: "Haber", degerler: liste.map((k) => k.haber) }],
      ekSutunlar: [{ ad: "Yayın zamanı bilinmeyen", degerler: liste.map((k) => k.tarih_toplama) }],
      ipucu: (i) => {
        const k = liste[i];
        return [`Sahiplik: ${A.SAHIPLIK[k.sahiplik] || k.sahiplik} · kapsam: ${A.KAPSAM[k.kapsam] || k.kapsam}`,
          ...(k.tarih_toplama ? [`Yayın zamanı bilinmeyen: ${A.sayi(k.tarih_toplama)}`] : []),
          ...(k.sonradan ? [`Arşive ilk giriş: ${A.tarih(k.ilk_gorulme)}`] : [])];
      },
    });
    // Pencere içinde sonradan eklenen kaynakların toplamı diğerleriyle karşılaştırılamaz.
    if (liste.some((k) => k.sonradan)) {
      kart.append(A.el("p", { class: "dipnot", metin: "* Pencere içinde sonradan eklenen kaynak: önceki günlerinden yalnızca listelerinde hâlâ duran haberler alınabildi; toplamı diğerleriyle karşılaştırılamaz." }));
    }
  }

  function gunlukCiz(kutu, d) {
    const kart = A.bolum(kutu, "Günlük haber sayısı",
      "Yayın tarihine göre (Türkiye saati). Boş günlerde veri yoktur; bu, o gün haber yayımlanmadığı anlamına gelmez. Bugünün sayısı henüz tamamlanmadı.");
    const liste = d.kaynaklar.filter((k) => k.haber).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
    if (!liste.length) return A.birikiyor(kart, d.veri_seti.ilk_gun);
    const alan = A.el("div");
    const cizdir = () => {
      A.temizle(alan);
      const kaynak = liste.find((k) => k.id === secilenKaynak);
      const degerler = d.gunler.map((_, i) => {
        if (kaynak) return kaynak.gunluk[i];
        const dolu = liste.map((k) => k.gunluk[i]).filter((n) => n != null);
        return dolu.length ? dolu.reduce((t, n) => t + n, 0) : null;
      });
      const eksikMi = (i) => kaynak && degerler[i] != null && d.gunler[i] < kaynak.ilk_gorulme;
      if (degerler.filter((n) => n != null).length < 2) {
        const ilk = d.gunler[degerler.findIndex((n) => n != null)] || d.veri_seti.ilk_gun;
        return A.birikiyor(alan, ilk, "Günleri karşılaştırmak için en az iki günün verisi gerekiyor.");
      }
      A.grafik(alan, {
        tur: "bar", sutunAdi: "Gün", aciklama: `Günlük haber sayısı: ${kaynak ? kaynak.ad : "tüm kaynaklar"}`,
        etiketler: d.gunler.map(A.gun),
        seriler: [{ ad: kaynak ? kaynak.ad : "Tüm kaynaklar", degerler, renk: kaynak ? A.kaynakStili(kaynak.id).renk : A.renk(0) }],
        ipucu: (i) => [
          ...(degerler[i] == null ? ["Veri yok"] : []),
          ...(eksikMi(i) ? ["Kaynak henüz taranmıyordu; geriye dönük, eksik kayıt"] : []),
          ...(i === d.gunler.length - 1 ? ["Gün henüz bitmedi"] : []),
        ],
      });
      if (d.gunler.some((_, i) => eksikMi(i))) {
        alan.append(A.el("p", { class: "dipnot", metin: `${kaynak.ad} ${A.tarih(kaynak.ilk_gorulme)} tarihinden beri toplanıyor; önceki günler eksiktir.` }));
      }
    };
    A.secim(kart, {
      etiket: "Kaynak", deger: secilenKaynak,
      secenekler: [["", "Tüm kaynaklar"], ...liste.map((k) => [k.id, k.ad])],
      degisince: (id) => { secilenKaynak = id; cizdir(); },
    });
    kart.append(alan);
    cizdir();
  }

  function izgaraCiz(kutu, d) {
    const { zamanlar, durum, ayrinti } = d.izgara;
    const kart = A.bolum(kutu, "Kaynak durumu, son çalışmalar",
      "Her kare bir çalışmadır (soldan sağa eskiden yeniye). İşaretli bir kareye basınca ayrıntısı altta yazar.");
    if (!zamanlar.length) return A.birikiyor(kart);
    const sorun = (id) => [...durum[id]].filter((h) => "kby".includes(h)).length;
    const liste = d.kaynaklar.filter((k) => durum[k.id]).sort((a, b) => sorun(b.id) - sorun(a.id) || a.ad.localeCompare(b.ad, "tr"));
    const aciklama = A.el("p", { class: "dipnot izgara-ayrinti", "aria-live": "polite" });
    const satirlar = liste.map((k) => A.el("tr", null, A.el("th", { scope: "row", metin: k.ad }),
      [...durum[k.id]].map((h, i) => {
        const not = (ayrinti[k.id] || {})[i];
        const metin = `${k.ad}, ${A.zaman(zamanlar[i])}: ${DURUM[h].ad}${not ? ` (${not})` : ""}`;
        const sorunlu = "kby".includes(h);
        return A.el("td", { title: metin }, A.el(sorunlu ? "button" : "span", {
          class: `kare d-${h === "-" ? "yok" : h}`, "aria-label": metin, role: sorunlu ? null : "img", type: sorunlu ? "button" : null,
          metin: DURUM[h].simge, onclick: sorunlu ? () => { aciklama.textContent = metin; } : null,
        }));
      })));
    const sar = A.kayanTablo(A.el("table", { class: "durum-izgara", "aria-label": "Toplama çalışmaları ve kaynak durumları" }, A.el("tbody", null, satirlar)));
    kart.append(A.el("p", { class: "dipnot", metin: `${A.zaman(zamanlar[0])} – ${A.zaman(zamanlar[zamanlar.length - 1])} · ${zamanlar.length} çalışma` }), sar, aciklama);
    A.lejant(kart, ["t", "k", "b", "y", "-"].map((h) => ({ ad: DURUM[h].ad, sinif: `kare d-${h === "-" ? "yok" : h}`, simge: DURUM[h].simge })));
    sar.scrollLeft = sar.scrollWidth; // En yeni çalışmalar görünsün
  }

  function sorunCiz(kutu, d) {
    const kart = A.bolum(kutu, "Okuma sorunları ve boşluklar",
      `Son ${d.pencere.gun} günün çalışma kayıtlarından. “Boşluk”, kaynağın listesindeki en eski haberin bile önceki başarılı okumadan yeni olmasıdır: arada haber kaçmış olabilir. Kesin kayıp ölçümü değildir.`);
    const okunan = d.kaynaklar.filter((k) => k.calisma);
    if (!okunan.length) return A.birikiyor(kart);
    const sorunSayisi = (k) => k.okunamayan + k.kismi + k.bosluk;
    const liste = okunan.filter(sorunSayisi).sort((a, b) => sorunSayisi(b) - sorunSayisi(a) || a.ad.localeCompare(b.ad, "tr"));
    const temiz = okunan.filter((k) => !sorunSayisi(k)).map((k) => k.ad).sort((a, b) => a.localeCompare(b, "tr"));
    if (liste.length) A.tablo(kart, {
      aciklama: "Kaynak başına okuma sorunları",
      sutunlar: [
        { ad: "Kaynak" }, { ad: "Çalışma", sayi: true }, { ad: "Okunamadı", sayi: true }, { ad: "Kısmen", sayi: true },
        { ad: "Boşluk", sayi: true }, { ad: "En uzun boşluk", sayi: true }, { ad: "Son başarılı okuma" }, { ad: "Son hata" },
      ],
      satirlar: liste.map((k) => {
        const hata = k.son_hata;
        return [
          k.ad, k.calisma, k.okunamayan, k.kismi, k.bosluk,
          { metin: k.en_uzun_bosluk_dk ? A.sure(k.en_uzun_bosluk_dk) : "—", deger: k.en_uzun_bosluk_dk },
          { metin: A.zaman(k.son_basarili), deger: k.son_basarili },
          hata
            ? { metin: `${A.zaman(hata.zaman)}: ${hata.metin.length > 90 ? `${hata.metin.slice(0, 90)}…` : hata.metin}`, baslik: hata.metin, deger: hata.zaman, sinif: "uzun-metin" }
            : { metin: "—", deger: null },
        ];
      }),
    });
    if (temiz.length) kart.append(A.el("p", { class: "dipnot", metin: `Sorun kaydı olmayan ${temiz.length} kaynak: ${temiz.join(", ")}.` }));
    const kapali = d.kaynaklar.filter((k) => !k.aktif).map((k) => k.ad);
    if (kapali.length) kart.append(A.el("p", { class: "dipnot", metin: `Şu an taranmayan (kapalı) kaynaklar: ${kapali.join(", ")}.` }));
  }

  A.kaydet({
    id: "saglik",
    ad: "Veri sağlığı",
    aciklama: "Toplayıcı ne zaman çalıştı, hangi kaynaktan kaç haber geldi, nerede okunamadı? Diğer sonuçları yorumlamadan önce verinin eksiklerini gösterir.",
    async ciz(kutu) {
      const d = await A.veri("saglik");
      A.kunye(kutu, d);
      ozetCiz(kutu, d);
      zamanCiz(kutu, d);
      kaynakCiz(kutu, d);
      gunlukCiz(kutu, d);
      izgaraCiz(kutu, d);
      sorunCiz(kutu, d);
    },
  });
})();
