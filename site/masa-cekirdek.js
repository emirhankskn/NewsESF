// Araştırma masasının hesap kuralları: kelime eşleşmesi, otomatik sınıflama, örnekleme, CSV ve uyum ölçüleri.
// Sayfaya dokunmaz; Node'da da yüklenir (test/masa_denk.py).
const MASA = (() => {
  "use strict";

  // ---------------------------------------------------------------- kelime eşleşmesi (kurallar uygulama.js ile aynı)

  function sadelestir(metin) {
    return String(metin || "")
      .replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase().replace(/ı/g, "i")
      .normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  // Sözlük ya da arama kelimesi -> { ham, sade, tam, aranan }; boşsa null.
  function kelimeDerle(ham) {
    let metin = String(ham).trim();
    let tam = false;
    const tirnak = metin.match(/^["“”'‘’](.+)["“”'‘’]$/);
    if (tirnak) { metin = tirnak[1]; tam = true; }
    const sade = sadelestir(metin);
    if (!sade) return null;
    // "AB", "BM" gibi büyük harfli kısa kısaltmalar tam eşleşir ("ABD"yi yakalamasın diye).
    if (!tam && sade.length <= 3 && !sade.includes(" ") && /\p{Lu}/u.test(metin) && metin === metin.toLocaleUpperCase("tr-TR")) tam = true;
    return { ham: metin, sade, tam, aranan: " " + sade + (tam ? " " : "") };
  }

  const kelimeListesi = (metin) => String(metin || "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const aramaMetni = (metin) => ` ${sadelestir(metin)} `;

  // ---------------------------------------------------------------- site kategorileri (uygulama.js: puanla)

  function kategoriDerle(filtre) {
    return filtre.kategoriler.filter((k) => k.aktif !== false).map((k) => ({
      id: k.id, ad: k.ad, agirlik: Number(k.agirlik) || 1, kelimeler: k.kelimeler.map(kelimeDerle).filter(Boolean),
    }));
  }

  // Kelimeler tek tek aranmaz; hepsi bir önek ağacındadır (uygulama.js: agacKur, agactaAra). Sonuç includes() ile aynıdır.
  const agaclar = new WeakMap(); // derli -> { kok, sahip: kelime sırası -> kategori sırası }

  function agacBul(derli) {
    let agac = agaclar.get(derli);
    if (agac) return agac;
    const kok = Object.create(null), sahip = [];
    derli.forEach((kat, no) => {
      for (const kel of kat.kelimeler) {
        let dugum = kok;
        for (const harf of kel.aranan.slice(1)) dugum = dugum[harf] || (dugum[harf] = Object.create(null));
        (dugum.son || (dugum.son = [])).push(sahip.push(no) - 1);
      }
    });
    agaclar.set(derli, (agac = { kok, sahip }));
    return agac;
  }

  // Haberin uyduğu kategorilerin kimlikleri, puanı yüksek olan önce. Ana sayfadaki "kaç kaynakta" ek puanı yoktur.
  function kategoriBul(derli, baslik, ozet) {
    const { kok, sahip } = agacBul(derli);
    const degerler = new Map(); // kelime sırası -> başlıkta 3, yalnız özette 1
    for (const [metin, deger] of [[aramaMetni(ozet), 1], [aramaMetni(baslik), 3]]) {
      for (let bas = metin.indexOf(" "); bas >= 0; bas = metin.indexOf(" ", bas + 1)) {
        let dugum = kok;
        for (let i = bas + 1; i < metin.length && (dugum = dugum[metin[i]]); i++) {
          if (dugum.son) for (const sira of dugum.son) degerler.set(sira, deger);
        }
      }
    }
    const ham = derli.map(() => 0);
    for (const [sira, deger] of degerler) ham[sahip[sira]] += deger;
    return derli.map((kat, no) => ({ id: kat.id, puan: Math.min(ham[no], 6) * kat.agirlik }))
      .filter((e) => e.puan > 0).sort((x, y) => y.puan - x.puan).map((e) => e.id);
  }

  // ---------------------------------------------------------------- konular (toplayici/analiz/gundem.py: Arama)

  const kumeEkle = (harita, anahtar, deger) => (harita.get(anahtar) || harita.set(anahtar, new Set()).get(anahtar)).add(deger);

  class KonuArama {
    constructor(sozluk, dil) {
      this.ozetKelime = sozluk.ozet_kelime;
      this.ozetEsik = sozluk.ozet_esik;
      this.kimlik = sozluk.konular.map((k) => k.id);
      this.tam = new Map(); this.onek = new Map(); this.coklu = new Map();
      sozluk.konular.forEach((konu, no) => {
        for (const d of (konu[dil] || []).map(kelimeDerle)) {
          if (!d) continue;
          const sozler = d.sade.split(" ");
          if (sozler.length > 1) {
            if (!this.coklu.has(sozler[0])) this.coklu.set(sozler[0], []);
            this.coklu.get(sozler[0]).push([d.aranan, no]);
          } else kumeEkle(d.tam ? this.tam : this.onek, d.sade, no);
        }
      });
      this.boylar = [...new Set([...this.onek.keys()].map((s) => s.length))].sort((a, b) => a - b);
      this.cikar = sozluk.konular.map((k) => (k.cikar || []).map(sadelestir).filter(Boolean).map((s) => ` ${s}`));
    }

    // {konu sırası: eşleşmelerin başladığı yerler}; metin iki yanında boşluk olan sadeleştirilmiş metin.
    bul(metin) {
      const bulunan = new Map();
      let yer = 0;
      for (const soz of metin.split(" ").filter(Boolean)) {
        for (const no of this.tam.get(soz) || []) kumeEkle(bulunan, no, yer);
        for (const boy of this.boylar) {
          if (boy > soz.length) break;
          for (const no of this.onek.get(soz.slice(0, boy)) || []) kumeEkle(bulunan, no, yer);
        }
        for (const [aranan, no] of this.coklu.get(soz) || []) if (metin.startsWith(aranan, yer)) kumeEkle(bulunan, no, yer);
        yer += soz.length + 1;
      }
      return bulunan;
    }

    // [{ no, baslikta, adet, yer }]: ana konu önce (başlıkta geçen, çok yerde eşleşen, başlıkta önce geçen).
    konular(baslik, ozet) {
      const metinler = [aramaMetni(baslik), aramaMetni(String(ozet || "").split(/\s+/).filter(Boolean).slice(0, this.ozetKelime).join(" "))];
      const eslesme = metinler.map((m) => this.bul(m));
      const sonuc = [];
      for (const no of new Set([...eslesme[0].keys(), ...eslesme[1].keys()])) {
        const yerler = metinler.map((metin, i) => {
          let temiz = metin;
          for (const ifade of this.cikar[no]) if (temiz.includes(ifade)) temiz = temiz.split(ifade).join(" ");
          const bulunan = temiz === metin ? eslesme[i] : this.bul(` ${temiz.split(" ").filter(Boolean).join(" ")} `);
          return [...(bulunan.get(no) || [])];
        });
        if (yerler[0].length || yerler[1].length >= this.ozetEsik) {
          sonuc.push({ no, baslikta: yerler[0].length > 0, adet: yerler[0].length + yerler[1].length, yer: Math.min(...yerler[0], 1e9) });
        }
      }
      return sonuc.sort((a, b) => b.baslikta - a.baslikta || b.adet - a.adet || a.yer - b.yer || a.no - b.no);
    }
  }

  // ---------------------------------------------------------------- çerçeveleme (toplayici/analiz/cerceve.py: Kaliplar)

  const KELIME = /([\p{L}\p{N}]+)(?:['’‘ʼ´`]([\p{L}\p{Nl}\p{No}]+))?/gu;
  const AYIRICI = /[.!?:;…|]/;
  const SAPKA = { "â": "a", "î": "i", "û": "u" };

  // Küçük harf; Türkçede I->ı, İ->i. Türkçe karakterler korunur (öldü ile oldu ayrı kalsın).
  function kucuk(metin, dil) {
    if (dil !== "en") metin = metin.replace(/İ/g, "i").replace(/I/g, "ı");
    return metin.toLowerCase().replace(/i̇/g, "i").replace(/[âîû]/g, (c) => SAPKA[c]);
  }

  const buyukMu = (metin) => /^\p{Uppercase}/u.test(metin);

  const sozcukler = (metin, dil) => [...metin.matchAll(KELIME)].map((m) => ({
    ad: kucuk(m[1], dil), ek: kucuk(m[2] || "", dil), bas: m.index, son: m.index + m[0].length, buyuk: buyukMu(m[1]),
  }));

  class Kaliplar {
    constructor(listeler, dil) { // [[etiket, kalıp listesi]]
      this.tam = new Map(); this.onek = new Map();
      for (const [etiket, liste] of listeler) {
        for (const kalip of liste) {
          const sozler = kalip.split(/\s+/).filter(Boolean).map((ham) => {
            const soz = ham.replace(/[*']+$/, "");
            return { ad: kucuk(soz, dil), onek: ham.endsWith("*"), kesme: ham.endsWith("'"), buyuk: buyukMu(soz) };
          });
          const hedef = sozler[0].onek ? this.onek : this.tam;
          if (!hedef.has(sozler[0].ad)) hedef.set(sozler[0].ad, []);
          hedef.get(sozler[0].ad).push({ sozler, etiket });
        }
      }
      this.boylar = [...new Set([...this.onek.keys()].map((s) => s.length))].sort((a, b) => a - b);
    }

    // Çakışmayan eşleşmeler [[ilk kelime, son kelime, etiket]]; aynı yerde uzun kalıp kazanır.
    bul(metin, liste) {
      const uyar = (k, s) => (s.onek ? k.ad.startsWith(s.ad) : k.ad === s.ad) && (!s.kesme || !!k.ek) && (!s.buyuk || k.buyuk);
      const sonuc = [];
      for (let i = 0; i < liste.length;) {
        const ad = liste[i].ad;
        const adaylar = [...(this.tam.get(ad) || [])];
        for (const boy of this.boylar) {
          if (boy > ad.length) break;
          adaylar.push(...(this.onek.get(ad.slice(0, boy)) || []));
        }
        let iyi = null;
        for (const { sozler, etiket } of adaylar) {
          const n = sozler.length;
          if (i + n > liste.length || !sozler.every((s, j) => uyar(liste[i + j], s))) continue;
          if (AYIRICI.test(metin.slice(liste[i].bas, liste[i + n - 1].son))) continue;
          const harf = sozler.reduce((t, s) => t + s.ad.length, 0);
          if (!iyi || n > iyi.n || (n === iyi.n && harf > iyi.harf)) iyi = { n, harf, etiket };
        }
        if (iyi) { sonuc.push([i, i + iyi.n - 1, iyi.etiket]); i += iyi.n; } else i += 1;
      }
      return sonuc;
    }
  }

  class CerceveArama {
    constructor(sozluk, dil) {
      this.dil = dil;
      this.gruplar = new Kaliplar(sozluk.gruplar.map((g) => [g.id, g[dil] || []]), dil);
      this.haric = new Kaliplar([["haric", sozluk.haric[dil] || []]], dil);
    }

    // Başlıkta işaretlenen grupların kimlikleri, başlıktaki sırayla (yinelenebilir).
    isaretler(baslik) {
      const liste = sozcukler(baslik, this.dil);
      const cikar = this.haric.bul(baslik, liste);
      return this.gruplar.bul(baslik, liste)
        .filter(([a, b]) => !cikar.some(([c, d]) => a <= d && c <= b))
        .map((e) => e[2]);
    }
  }

  // ---------------------------------------------------------------- otomatik sınıflandırıcılar

  const YOK = "yok"; // Hiçbir etikete uymayan haber

  /* [{ id, ad, aciklama, ozet (özet de okunabilir mi), etiketler: [{ id, ad }],
       bul(haber, dil, ozetli) -> etiket kimlikleri, ana etiket önce; boş dizi: eşleşme yok }]
     "sozluk": veri/analiz/masa.json; yoksa yalnız site kategorileri döner. */
  function siniflandiricilar(filtre, sozluk) {
    const derli = kategoriDerle(filtre);
    const yok = { id: YOK, ad: "Eşleşme yok" };
    const liste = [{
      id: "kategori", ad: "Site kategorileri (ana sayfa filtreleri)", ozet: true,
      aciklama: "Ana etiket, puanı en yüksek kategoridir (başlıkta geçen kelime 3, özette geçen 1 puan; kategori ağırlığıyla çarpılır).",
      etiketler: [...derli.map((k) => ({ id: k.id, ad: k.ad })), yok],
      bul: (h, dil, ozetli) => kategoriBul(derli, h.baslik, ozetli ? h.ozet : ""),
    }];
    if (sozluk && sozluk.konu) {
      const arama = { tr: new KonuArama(sozluk.konu, "tr"), en: new KonuArama(sozluk.konu, "en") };
      liste.push({
        id: "konu", ad: "Konu başlıkları (Gündem paneli sözlüğü)", ozet: true,
        aciklama: "Ana etiket: başlıkta geçen konular önce; aralarında en çok yerde eşleşen; eşitlikte başlıkta önce geçen.",
        etiketler: [...sozluk.konu.konular.map((k) => ({ id: k.id, ad: k.ad })), yok],
        bul(h, dil, ozetli) {
          const a = arama[dil === "en" ? "en" : "tr"];
          return a.konular(h.baslik, ozetli ? h.ozet : "").map((e) => a.kimlik[e.no]);
        },
      });
    }
    if (sozluk && sozluk.cerceve) {
      const arama = { tr: new CerceveArama(sozluk.cerceve, "tr"), en: new CerceveArama(sozluk.cerceve, "en") };
      for (const kume of sozluk.cerceve.kumeler) {
        const gruplar = sozluk.cerceve.gruplar.filter((g) => g.kume === kume.id);
        const kimlikler = new Set(gruplar.map((g) => g.id));
        liste.push({
          id: kume.id, ad: `${kume.ad} (Çerçeveleme paneli sözlüğü)`, kisa: kume.ad, ozet: false,
          aciklama: "Yalnız başlığa bakılır. Birden çok sınıf eşleşirse ana etiket başlıkta ilk geçendir.",
          etiketler: [...gruplar.map((g) => ({ id: g.id, ad: g.ad })), yok],
          bul: (h, dil) => [...new Set(arama[dil === "en" ? "en" : "tr"].isaretler(h.baslik).filter((g) => kimlikler.has(g)))],
        });
      }
    }
    return liste;
  }

  // ---------------------------------------------------------------- tarih

  // Türkiye saatine göre gün (yaz saati uygulanmadığı için sabit +3).
  const trZaman = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString();
  const trGun = (iso) => trZaman(iso).slice(0, 10);
  const gunEkle = (gun, n) => new Date(Date.parse(`${gun}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

  /* [a, b] aralığında (Türkiye saati) yayımlanan haberlerin bulunabileceği arşiv dosyaları. Dosya, haberin ilk
     görüldüğü UTC günüdür: yayın gününden bir gün önce (gece yarısından sonrası) ile sekiz gün sonrası arasında
     (liste 7 günden eski haber tutmaz). "bilinen": masa.json'daki dosya günleri; ondan yeni günler de denenir. */
  function dosyaGunleri(a, b, bilinen, bugun) {
    const ilk = gunEkle(a, -1);
    const son = [gunEkle(b, 8), bugun].sort()[0];
    const var_olan = bilinen && bilinen.length ? new Set(bilinen) : null;
    const enYeni = var_olan ? [...var_olan].sort().pop() : "";
    const sonuc = [];
    for (let g = ilk; g <= son; g = gunEkle(g, 1)) if (!var_olan || var_olan.has(g) || g > enYeni) sonuc.push(g);
    return sonuc;
  }

  // ---------------------------------------------------------------- örnekleme

  // FNV-1a ve son karıştırma: aynı tohum ve haber kimliği her zaman aynı sayıyı verir.
  function karma(metin) {
    let h = 0x811c9dc5;
    for (let i = 0; i < metin.length; i++) h = Math.imul(h ^ metin.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  /* Rastgele örneklem: haberler karma(tohum:kimlik) sırasına dizilir, ilk n tanesi alınır (listenin sırasından
     bağımsız). "esit": kaynaklardan sırayla birer haber alınarak dağıtılır. */
  function orneklem(haberler, n, tohum, yontem = "basit") {
    const sirala = (liste, anahtar) => liste.map((x) => [karma(`${tohum}:${anahtar(x)}`), String(anahtar(x)), x])
      .sort((p, q) => p[0] - q[0] || (p[1] < q[1] ? -1 : 1)).map((p) => p[2]);
    const karisik = sirala(haberler, (h) => h.id);
    if (yontem !== "esit") return karisik.slice(0, n);
    const kaynaklar = new Map();
    for (const h of karisik) {
      if (!kaynaklar.has(h.kaynak)) kaynaklar.set(h.kaynak, []);
      kaynaklar.get(h.kaynak).push(h);
    }
    const sira = sirala([...kaynaklar.keys()], (k) => k);
    const secilen = [];
    for (let tur = 0; secilen.length < Math.min(n, karisik.length); tur++) {
      for (const k of sira) if (tur < kaynaklar.get(k).length && secilen.length < n) secilen.push(kaynaklar.get(k)[tur]);
    }
    return sirala(secilen, (h) => h.id); // Kodlama sırası kaynaklara göre dizilmesin
  }

  // ---------------------------------------------------------------- CSV

  // UTF-8 BOM'lu CSV metni. Formül gibi başlayan hücre (=, +, -, @) tablo programında çalışmasın diye ' alır.
  function csv(satirlar, ayirici = ";") {
    const hucre = (d) => {
      if (typeof d === "number") return String(d);
      let m = String(d ?? "").replace(/\s*[\r\n]+\s*/g, " ");
      if (/^[=+\-@\t]/.test(m)) m = `'${m}`;
      return `"${m.replace(/"/g, '""')}"`;
    };
    return "﻿" + satirlar.map((s) => s.map(hucre).join(ayirici)).join("\r\n") + "\r\n";
  }

  // ---------------------------------------------------------------- uyum

  /* İki kodlamanın uyumu. ciftler: [[sizin kategori, otomatik kategori]].
     Cohen (1960): kappa = (po - pe) / (1 - pe); büyük örneklem standart hatası ile yaklaşık %95 aralık.
     pe = 1 ise (iki taraf da tek kategori kullanmışsa) kappa tanımsızdır. */
  function uyum(ciftler) {
    const n = ciftler.length;
    const bir = new Map(), iki = new Map(), ortak = new Map();
    const say = (h, k) => h.set(k, (h.get(k) || 0) + 1);
    let ayni = 0;
    for (const [x, y] of ciftler) {
      say(bir, x); say(iki, y);
      if (x === y) { ayni += 1; say(ortak, x); }
    }
    const kategoriler = [...new Set([...bir.keys(), ...iki.keys()])];
    const sonuc = { n, ayni, po: n ? ayni / n : null, pe: null, kappa: null, alt: null, ust: null,
      kategoriler: kategoriler.map((k) => ({ id: k, bir: bir.get(k) || 0, iki: iki.get(k) || 0, ortak: ortak.get(k) || 0 })) };
    if (!n) return sonuc;
    sonuc.pe = kategoriler.reduce((t, k) => t + ((bir.get(k) || 0) / n) * ((iki.get(k) || 0) / n), 0);
    if (1 - sonuc.pe < 1e-12) return sonuc;
    sonuc.kappa = (sonuc.po - sonuc.pe) / (1 - sonuc.pe);
    const hata = Math.sqrt((sonuc.po * (1 - sonuc.po)) / (n * (1 - sonuc.pe) ** 2));
    if (hata > 0) { // Tam uyumda ya da hiç uyum yokken bu formül sıfır genişlik verir; aralık yazılmaz
      sonuc.alt = Math.max(-1, sonuc.kappa - 1.96 * hata);
      sonuc.ust = Math.min(1, sonuc.kappa + 1.96 * hata);
    }
    return sonuc;
  }

  // Landis ve Koch'un (1977) yaygın adlandırması; kesin eşik değildir.
  function kappaAdi(k) {
    if (k == null) return "hesaplanamaz";
    if (k < 0) return "rastlantıdan düşük";
    if (k <= 0.2) return "çok düşük";
    if (k <= 0.4) return "düşük";
    if (k <= 0.6) return "orta";
    if (k <= 0.8) return "yüksek";
    return "neredeyse tam";
  }

  return {
    YOK, sadelestir, kelimeDerle, kelimeListesi, aramaMetni, kategoriDerle, kategoriBul, KonuArama, CerceveArama,
    siniflandiricilar, trZaman, trGun, gunEkle, dosyaGunleri, karma, orneklem, csv, uyum, kappaAdi,
  };
})();

if (typeof module !== "undefined") module.exports = MASA;
