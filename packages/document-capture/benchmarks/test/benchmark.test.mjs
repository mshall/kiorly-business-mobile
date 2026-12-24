import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { rng } from "../src/prng.mjs";
import { CODE128_PATTERNS, code128Encode, code128Modules, decodeRuns } from "../src/barcodes.mjs";
import { bodyLines, normaliseForOcr, stripTashkeel, toArabicIndic } from "../src/corpus.mjs";
import { editDistance, cer, numericRecall } from "../src/ocr.mjs";
import { ssimActive, edgeRatio, analysisRaster, decodeCodes } from "../src/metrics.mjs";
import { homography, invert3, addNoise, clamped, warp } from "../src/degrade.mjs";
import { transferSeconds } from "../src/network.mjs";
import { PROFILES, passthrough, selectRung, applyRung, classify } from "../src/processing.mjs";
import { generateFixture } from "../src/fixtures.mjs";

test("prng is deterministic and seed dependent", () => {
  const a = rng(7), b = rng(7), c = rng(8);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.notEqual(rng(7)(), c());
});

test("Code 128 table is internally consistent and round-trips", () => {
  assert.equal(CODE128_PATTERNS.length, 107);
  assert.equal(new Set(CODE128_PATTERNS).size, 107);
  CODE128_PATTERNS.forEach((p, i) => assert.equal([...p].reduce((s, d) => s + Number(d), 0), i === 106 ? 13 : 11));
  for (const [t, o] of [["LOT-42/A9", {}], ["0106141419999962", { gs1: true }], ["8421", {}]]) {
    const runs = code128Modules(code128Encode(t, o)).map((x) => x * 3);
    assert.equal(decodeRuns(runs).replace(/\u001d/g, ""), t);
  }
  assert.throws(() => code128Encode("é"));
});

test("corpus: deterministic, tashkeel only where intended, normalisation", () => {
  assert.deepEqual(bodyLines("fr", 5, 1), bodyLines("fr", 5, 1));
  assert.ok(bodyLines("ar", 5, 1).some((l) => /[\u064B-\u0652]/.test(l)));
  assert.ok(bodyLines("ar-plain", 5, 1).every((l) => !/[\u064B-\u0652]/.test(l)));
  assert.equal(normaliseForOcr("مُحَمَّد  ٢٣"), "محمد 23");
  assert.equal(stripTashkeel("كَتَبَ"), "كتب");
  assert.equal(toArabicIndic(2026), "٢٠٢٦");
});

test("OCR scoring helpers", () => {
  assert.equal(editDistance("kitten", "sitting"), 3);
  assert.equal(cer(["abc def"], "abc def"), 0);
  assert.ok(cer(["abc def"], "abc xef") > 0);
  assert.equal(numericRecall(["5.4", "140"], "glucose 5,4 and 140 and 7"), 1);
  assert.equal(numericRecall(["5.4", "5.4"], "5.4"), 0.5);
  assert.equal(numericRecall([], "x"), null);
});

test("homography maps corners and inverts", () => {
  const rect = [[0, 0], [100, 0], [100, 100], [0, 100]], quad = [[10, 5], [90, 12], [95, 98], [4, 90]];
  const H = homography(rect, quad), Hi = invert3(H);
  const ap = (M, [x, y]) => { const w = M[6] * x + M[7] * y + M[8]; return [(M[0] * x + M[1] * y + M[2]) / w, (M[3] * x + M[4] * y + M[5]) / w]; };
  quad.forEach((q, i) => { const m = ap(H, rect[i]); assert.ok(Math.abs(m[0] - q[0]) < 1e-6 && Math.abs(m[1] - q[1]) < 1e-6); const b = ap(Hi, q); assert.ok(Math.abs(b[0] - rect[i][0]) < 1e-6); });
});

test("noise saturates instead of wrapping", () => {
  const raw = new Uint8Array(3 * 1000).fill(255);
  addNoise(clamped(raw), 1000, 1, 12, 3);
  assert.ok(Math.min(...raw) > 180);
});

test("SSIM and edge ratio behave", async () => {
  const w = 200, h = 200, a = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = (x >> 3) % 2 ? 40 : 220;
  assert.ok(ssimActive(a, a, w, h, null).ssim > 0.999);
  const blur = new Uint8Array(await sharp(Buffer.from(a), { raw: { width: w, height: h, channels: 1 } }).blur(3).raw().toBuffer());
  assert.ok(ssimActive(a, blur, w, h, null).ssim < 0.9);
  assert.ok(edgeRatio(a, blur, w, h, null) < 0.7);
  assert.ok(Math.abs(edgeRatio(a, a, w, h, null) - 1) < 1e-9);
});

test("network model is monotonic in size and bandwidth", () => {
  const cfg = PROFILES.network;
  const s3 = cfg.scenarios.find((s) => s.id === "3G-typical"), s4 = cfg.scenarios.find((s) => s.id === "4G-good");
  assert.ok(transferSeconds(2e6, s3, "up", cfg) > transferSeconds(1e6, s3, "up", cfg));
  assert.ok(transferSeconds(1e6, s3, "up", cfg) > transferSeconds(1e6, s4, "up", cfg));
});

test("profiles.json invariants", () => {
  const modes = [...readFileSync(new URL("../../src/modes.ts", import.meta.url), "utf8").matchAll(/(doc|original)\("([A-Z0-9_]+)"/g)];
  assert.equal(modes.length, 12);
  for (const [, kind, mode] of modes) {
    if (kind === "original") assert.equal(PROFILES.modeMap[mode], "PASSTHROUGH", mode);
    else assert.notEqual(PROFILES.modeMap[mode], "PASSTHROUGH", mode);
  }
  for (const [name, p] of Object.entries(PROFILES.profiles)) {
    if (p.kind === "passthrough") { assert.equal(p.rungs, undefined); continue; }
    for (let i = 1; i < p.rungs.length; i++) { assert.ok(p.rungs[i].edge <= p.rungs[i - 1].edge, name); assert.ok(p.rungs[i].quality <= p.rungs[i - 1].quality, name); }
  }
});

test("passthrough is byte-identical, also for non-image bytes", () => {
  const buf = Buffer.concat([Buffer.alloc(128), Buffer.from("DICM"), Buffer.from(rng(1).int(1e9).toString())]);
  const r = passthrough(buf);
  assert.ok(r.identical);
  assert.ok(Buffer.compare(r.out, buf) === 0);
});

test("selectRung honours guard before size and flags honestly", () => {
  const mk = (bytes, ok, index) => ({ index, bytes, guardOk: ok });
  const max = PROFILES.profiles.STANDARD_TEXT.targetKB[1] * 1024;
  assert.equal(selectRung([mk(max + 1, true, 0), mk(max - 1, true, 1), mk(10, true, 2)], "STANDARD_TEXT").rung.index, 1);
  assert.equal(selectRung([mk(max + 1, true, 0), mk(max - 1, true, 1), mk(10, true, 2)], "STANDARD_TEXT", "small").rung.index, 2);
  const fl = PROFILES.profiles.STANDARD_TEXT.floorRung;
  assert.ok(fl >= 1);
  const ladder = [0, 1, 2, 3].map((i) => mk(max - 1 - i * 10, true, i));
  assert.equal(selectRung(ladder, "STANDARD_TEXT", "small").rung.index, fl, "small bias never goes below the floor rung");
  const over = selectRung([mk(max + 5, true, 0), mk(max + 1, true, 1)], "STANDARD_TEXT");
  assert.equal(over.flag, "OVER_TARGET_GUARD_WINS"); assert.equal(over.rung.index, 1);
  const unmet = selectRung([mk(10, false, 0), mk(5, false, 1)], "STANDARD_TEXT");
  assert.equal(unmet.flag, "GUARD_UNMET"); assert.equal(unmet.rung.index, 0);
  const id = selectRung([mk(900, true, 0), mk(500, true, 1), mk(300, false, 2)], "IDENTITY");
  assert.equal(id.rung.index, 1); assert.equal(id.flag, "QUALITY_DRIVEN");
});

test("classifier first stage", () => {
  const t = PROFILES.classifier.thresholds;
  assert.equal(classify({ aspect: 1.58, colourFraction: 0.02, edgeDensity: 0.08 }, t).profile, "IDENTITY");
  assert.equal(classify({ aspect: 0.71, colourFraction: 0.03, edgeDensity: 0.1 }, t).profile, "COLOUR_STAMPED");
  assert.equal(classify({ aspect: 0.71, colourFraction: 0, edgeDensity: 0.1 }, t).profile, "STANDARD_TEXT");
});

test("fixture generation is deterministic, regions scale, and processing shrinks a page", async () => {
  const a = await generateFixture("en-text", "clean", { scale: 0.25 }), b = await generateFixture("en-text", "clean", { scale: 0.25 });
  assert.equal(a.sha256, b.sha256);
  assert.equal(a.width, 620);
  assert.ok(a.truth.regions[0].w <= a.width);
  const out = await applyRung(a.jpeg, PROFILES.profiles.STANDARD_TEXT, { edge: 400, quality: 60 });
  const meta = await sharp(out).metadata();
  assert.equal(meta.format, "jpeg");
  assert.ok(Math.max(meta.width, meta.height) <= 400);
  assert.equal(meta.channels, 1);
});

test("QR and Code 128 in a rendered fixture are decodable on the clean original", async () => {
  const fx = await generateFixture("codes", "clean", { scale: 0.5 });
  const res = await decodeCodes(fx.jpeg, fx.truth, 1);
  assert.equal(res[0].type, "qr");
  assert.ok(res[0].ok, "largest QR");
  assert.ok(res.find((r) => r.type === "code128").ok, "widest Code 128");
});

test("analysisRaster returns the requested size", async () => {
  const fx = await generateFixture("en-text", "clean", { scale: 0.25 });
  const r = await analysisRaster(fx.jpeg, 300, 424);
  assert.equal(r.grey.length, 300 * 424);
});
