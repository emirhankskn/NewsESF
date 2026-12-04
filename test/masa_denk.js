// test/masa_denk.py'nin yazdığı beklenen sonuçları site/masa-cekirdek.js ile karşılaştırır; ardından küçük sınamalar.
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const MASA = require(path.join(__dirname, "..", "site", "masa-cekirdek.js"));

const { sozluk, haberler } = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const filtre = new Function(`${fs.readFileSync(path.join(__dirname, "..", "site", "filtreler.js"), "utf8")}; return VARSAYILAN_FILTRELER;`)();
const siniflar = Object.fromEntries(MASA.siniflandiricilar(filtre, sozluk).map((s) => [s.id, s]));

// ---------------------------------------------------------------- Python ile denklik
const arama = { tr: new MASA.KonuArama(sozluk.konu, "tr"), en: new MASA.KonuArama(sozluk.konu, "en") };
const cerceve = { tr: new MASA.CerceveArama(sozluk.cerceve, "tr"), en: new MASA.CerceveArama(sozluk.cerceve, "en") };
const farklar = { konu: [], konu_baslik: [], isaret: [] };
let eslesen = { konu: 0, isaret: 0 };
for (const h of haberler) {
  const a = arama[h.dil];
  const konu = Object.fromEntries(a.konular(h.baslik, h.ozet).map((e) => [a.kimlik[e.no], e.baslikta]));
  const baslik = a.konular(h.baslik, "").map((e) => a.kimlik[e.no]).sort();
  const isaret = cerceve[h.dil].isaretler(h.baslik);
  const sirali = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
  if (sirali(konu) !== sirali(h.konu)) farklar.konu.push([h.baslik, h.konu, konu]);
  if (JSON.stringify(baslik) !== JSON.stringify(h.konu_baslik)) farklar.konu_baslik.push([h.baslik, h.konu_baslik, baslik]);
  if (JSON.stringify(isaret) !== JSON.stringify(h.isaret)) farklar.isaret.push([h.baslik, h.isaret, isaret]);
  eslesen.konu += Object.keys(konu).length > 0;
  eslesen.isaret += isaret.length > 0;
}
console.log(`${haberler.length} haber; konusu olan ${eslesen.konu}, çerçeveleme işareti olan ${eslesen.isaret}.`);
for (const [ad, liste] of Object.entries(farklar)) {
  console.log(`${ad}: ${liste.length} fark`);
  for (const f of liste.slice(0, 5)) console.log("  ", JSON.stringify(f));
}

// ---------------------------------------------------------------- site kategorileri: önek ağacı = kelime kelime arama
const derli = MASA.kategoriDerle(filtre);
const dogrudan = (baslik, ozet) => {
  const b = MASA.aramaMetni(baslik), o = MASA.aramaMetni(ozet);
  return derli.map((k) => {
    const ham = k.kelimeler.reduce((t, kel) => t + (b.includes(kel.aranan) ? 3 : o.includes(kel.aranan) ? 1 : 0), 0);
    return { id: k.id, puan: Math.min(ham, 6) * k.agirlik };
  }).filter((e) => e.puan > 0).sort((x, y) => y.puan - x.puan).map((e) => e.id);
};
const ornek = haberler.filter((_, i) => i % 5 === 0); // doğrudan arama yavaş; beşte biri yeter
const ayrisan = ornek.filter((h) => JSON.stringify(MASA.kategoriBul(derli, h.baslik, h.ozet)) !== JSON.stringify(dogrudan(h.baslik, h.ozet)));
console.log(`kategori: ${ornek.length} haberde ${ayrisan.length} fark`);
for (const h of ayrisan.slice(0, 5)) console.log("  ", h.baslik);
farklar.kategori = ayrisan;

// ---------------------------------------------------------------- örnek eşleşmeler, örnekleme, CSV, uyum
const kat = siniflar.kategori;
assert.deepStrictEqual(kat.bul({ baslik: "ABD'nin kararı", ozet: "" }, "tr", true), ["dis-politika"]);
assert.ok(!MASA.kategoriBul(MASA.kategoriDerle({ kategoriler: [{ id: "ab", kelimeler: ["AB"] }] }), "ABD açıkladı", "").length);
assert.deepStrictEqual(kat.bul({ baslik: "Hiçbir şey", ozet: "TBMM'de görüşüldü" }, "tr", false), []);
assert.strictEqual(kat.bul({ baslik: "Hiçbir şey", ozet: "TBMM'de görüşüldü" }, "tr", true)[0], "siyaset");
assert.deepStrictEqual(siniflar.atif.bul({ baslik: "Bakan iddiaları yalanladı: \"Yok\" dedi" }, "tr"), ["mesafeli", "notr"]);

const liste = Array.from({ length: 300 }, (_, i) => ({ id: `h${i}`, kaynak: i < 250 ? "a" : i < 290 ? "b" : "c" }));
const kimlikler = (l) => l.map((h) => h.id);
const bir = MASA.orneklem(liste, 30, 7);
assert.strictEqual(new Set(kimlikler(bir)).size, 30);
assert.deepStrictEqual(kimlikler(MASA.orneklem([...liste].reverse(), 30, 7)), kimlikler(bir)); // sıradan bağımsız
assert.notDeepStrictEqual(kimlikler(MASA.orneklem(liste, 30, 8)), kimlikler(bir));
const esit = MASA.orneklem(liste, 30, 7, "esit");
assert.deepStrictEqual(["a", "b", "c"].map((k) => esit.filter((h) => h.kaynak === k).length), [10, 10, 10]);
assert.strictEqual(MASA.orneklem(liste, 60, 7, "esit").filter((h) => h.kaynak === "c").length, 10); // küçük kaynak biter
assert.strictEqual(MASA.orneklem(liste, 999, 7, "esit").length, 300);

const metin = MASA.csv([["a", "b"], ["x;\"y\"\nz", 3], ["=1+1", "-5 derece"]], ";");
assert.strictEqual(metin, "﻿\"a\";\"b\"\r\n\"x;\"\"y\"\" z\";3\r\n\"'=1+1\";\"'-5 derece\"\r\n");

// 50 çift: 20 (e,e), 5 (e,h), 10 (h,e), 15 (h,h) -> po = 0,70, pe = 0,50, kappa = 0,40
const ciftler = [[20, "e", "e"], [5, "e", "h"], [10, "h", "e"], [15, "h", "h"]].flatMap(([n, x, y]) => Array(n).fill([x, y]));
const u = MASA.uyum(ciftler);
assert.ok(Math.abs(u.po - 0.7) < 1e-12 && Math.abs(u.pe - 0.5) < 1e-12 && Math.abs(u.kappa - 0.4) < 1e-12);
assert.ok(Math.abs(u.alt - (0.4 - 1.96 * Math.sqrt(0.21 / (50 * 0.25)))) < 1e-12);
assert.strictEqual(MASA.uyum([["e", "e"], ["e", "e"]]).kappa, null);
assert.strictEqual(MASA.uyum([]).po, null);
assert.strictEqual(MASA.uyum([["e", "e"], ["h", "h"]]).alt, null);

assert.strictEqual(MASA.trGun("2026-12-03T22:30:00Z"), "2026-12-04");
assert.deepStrictEqual(MASA.dosyaGunleri("2026-12-02", "2026-12-02", ["2026-11-02", "2026-12-01", "2026-12-03"], "2026-12-05"),
  ["2026-12-01", "2026-12-03", "2026-12-04", "2026-12-05"]);
console.log("Küçük sınamalar geçti.");

process.exit(Object.values(farklar).some((f) => f.length) ? 1 : 0);
