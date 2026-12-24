/**
 * DC-06 benchmark orchestrator.
 *   node src/run.mjs --work <dir> --out <dir> [--quick] [--ocr=off|selected|full] [--latency=off|representative] [--only=substr]
 * Everything is synthetic. `--work` receives generated fixtures and OCR scratch (delete it afterwards); `--out` receives results.json.
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomBytes, createHash } from "node:crypto";
import os from "node:os";
import sharp from "sharp";
import { generateFixture, CONDITION_PLAN_FULL, CONDITION_PLAN_QUICK } from "./fixtures.mjs";
import { PROFILES, ADAPTIVE_PROFILES, adaptiveProcess, evaluateProfile, selectRung, passthrough, contentStats, classify } from "./processing.mjs";
import { analysisRaster, ssimActive, edgeRatio, chromaRetention, decodeCodes } from "./metrics.mjs";
import { transferTable } from "./network.mjs";
import { ocrAvailable, ocrBatch, cer, numericRecall } from "./ocr.mjs";
import { FONTS } from "./pages.mjs";

const exec = promisify(execFile);
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); if (a) return a.split("=")[1]; return process.argv.includes(`--${k}`) ? true : d; };
const quick = !!arg("quick", false);
const work = arg("work", join(os.tmpdir(), "kiorly-dc-bench"));
const out = arg("out", join(work, "results"));
const ocrMode = arg("ocr", quick ? "off" : "selected");
const latencyMode = arg("latency", quick ? "off" : "representative");
const only = arg("only", null);
const scale = quick ? 0.25 : 1;
const REPRESENTATIVE = ["en-text__typical", "fr-text__typical", "es-text__typical", "ar-text__typical", "table-en__typical", "table-ar__typical", "stamps-colour__typical", "id-card__typical", "codes__clean"];
const LADDER_OCR = ["en-text__typical", "ar-text__typical", "table-en__typical", "table-ar__typical"];
mkdirSync(join(work, "fx"), { recursive: true });
mkdirSync(out, { recursive: true });

const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const round = (x, d = 3) => (x == null ? null : +x.toFixed(d));

const plan = (quick ? CONDITION_PLAN_QUICK : CONDITION_PLAN_FULL).filter(([c, k]) => !only || `${c}__${k}`.includes(only));
const results = { meta: {}, fixtures: [], passthrough: null, idle: null, notes: [] };
const t0 = Date.now();

// ---- phase 1: fixtures, profile evaluation, selection, region metrics, code decoding ------------------------------------------------
const ocrJobs = [];
for (const [content, cond] of plan) {
  const fx = await generateFixture(content, cond, { scale });
  const file = `fx/${fx.name}.jpg`;
  writeFileSync(join(work, file), fx.jpeg);
  const aw = PROFILES.analysis.width, ah = Math.round((aw * fx.height) / fx.width);
  const orig = await analysisRaster(fx.jpeg, aw, ah);
  const stats = await contentStats(fx.jpeg);
  const all = new Map();
  const adaptive = await adaptiveProcess(fx.jpeg, orig, all);
  for (const p of ADAPTIVE_PROFILES) if (!all.has(p)) all.set(p, await evaluateProfile(fx.jpeg, p, orig));
  const originalCodes = fx.truth.codes ? await decodeCodes(fx.jpeg, fx.truth, 1) : null;
  const rec = {
    name: fx.name, content, condition: cond, contentClass: fx.contentClass, ocrLang: fx.ocrLang, width: fx.width, height: fx.height, jpegQuality: fx.jpegQuality,
    originalBytes: fx.jpeg.length, originalSha256: fx.sha256, stats: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, round(v, 4)])),
    adaptive: { profile: adaptive.profile, path: adaptive.path, flag: adaptive.flag, rung: adaptive.selected.index, bytes: adaptive.selected.bytes, small: (() => { const s = selectRung(all.get(adaptive.profile), adaptive.profile, "small"); return { flag: s.flag, rung: s.rung.index, bytes: s.rung.bytes }; })() },
    originalCodes, profiles: {},
  };
  for (const p of ADAPTIVE_PROFILES) {
    const rungs = all.get(p);
    const sel = selectRung(rungs, p);
    const selOut = sel.rung.out;
    const pr = { flag: sel.flag, selectedRung: sel.rung.index, bytes: selOut.length, ratio: round(fx.jpeg.length / selOut.length, 2), rungs: rungs.map((r) => ({ index: r.index, edge: r.edge, quality: r.quality, bytes: r.bytes, ssim: round(r.measures.ssim), edge_ratio: round(r.measures.edge), chroma: round(r.measures.chroma), guardOk: r.guardOk, guardFails: r.guardFails })) };
    // region metrics (proxies) on the selected output
    const proc = await analysisRaster(selOut, aw, ah);
    const k = aw / fx.width;
    pr.regions = {};
    for (const reg of fx.truth.regions) {
      const box = { x: reg.x * k, y: reg.y * k, w: reg.w * k, h: reg.h * k };
      const s = ssimActive(orig.grey, proc.grey, aw, ah, box, { activeVar: PROFILES.analysis.activeWindowVariance });
      const e = edgeRatio(orig.grey, proc.grey, aw, ah, box);
      const c = ["stamp", "signature", "annotation", "handwriting", "photo", "finepattern"].includes(reg.kind) ? chromaRetention(orig, proc, box) : null;
      (pr.regions[reg.kind] ??= []).push({ ssim: round(s.ssim), edge: round(e), chroma: round(c) });
    }
    const meta = await sharp(selOut).metadata();
    pr.codes = fx.truth.codes ? await decodeCodes(selOut, fx.truth, meta.width / fx.width) : null;
    rec.profiles[p] = pr;
    writeFileSync(join(work, `fx/${fx.name}.${p}.jpg`), selOut);
    ocrJobs.push({ id: `${fx.name}.${p}`, file: `fx/${fx.name}.${p}.jpg`, lang: fx.ocrLang, fixture: fx.name, kind: "selected", profile: p });
    if (ocrMode === "full" || (ocrMode !== "off" && LADDER_OCR.includes(fx.name))) {
      for (const r of rungs) {
        if (r.index === sel.rung.index) continue;
        writeFileSync(join(work, `fx/${fx.name}.${p}.r${r.index}.jpg`), r.out);
        ocrJobs.push({ id: `${fx.name}.${p}.r${r.index}`, file: `fx/${fx.name}.${p}.r${r.index}.jpg`, lang: fx.ocrLang, fixture: fx.name, kind: "rung", profile: p, rung: r.index });
      }
    }
  }
  ocrJobs.push({ id: `${fx.name}.original`, file: file, lang: fx.ocrLang, fixture: fx.name, kind: "original" });
  rec.truth = { lines: fx.truth.lines, numbers: fx.truth.numbers ?? null, codes: fx.truth.codes ?? null, regionKinds: [...new Set(fx.truth.regions.map((r) => r.kind))] };
  results.fixtures.push(rec);
  console.log(`[fx] ${fx.name} orig ${(fx.jpeg.length / 1024) | 0} KB -> adaptive ${adaptive.profile} ${(adaptive.selected.bytes / 1024) | 0} KB ${adaptive.flag}`);
}

// ---- phase 2: passthrough proof (clinical original, synthetic DICOM-like bytes) ---------------------------------------------------
{
  const cases = [];
  for (const rec of results.fixtures.slice(0, 3)) {
    const buf = readFileSync(join(work, `fx/${rec.name}.jpg`));
    const { identical } = passthrough(buf);
    cases.push({ kind: "CLINICAL_ORIGINAL (synthetic image)", bytes: buf.length, identical });
  }
  const dicm = Buffer.concat([Buffer.alloc(128), Buffer.from("DICM"), randomBytes(300 * 1024)]);
  cases.push({ kind: "DICOM_ORIGINAL (synthetic DICM-prefixed random bytes, not a study)", bytes: dicm.length, identical: passthrough(dicm).identical });
  results.passthrough = cases;
}

// ---- phase 3: latency and peak memory, isolated child processes -------------------------------------------------------------------
if (latencyMode !== "off") {
  const idle = JSON.parse((await exec("node", [join(import.meta.dirname, "child.mjs"), "--idle"])).stdout);
  results.idle = idle;
  for (const rec of results.fixtures.filter((r) => REPRESENTATIVE.includes(r.name))) {
    for (const p of ADAPTIVE_PROFILES) {
      const { stdout } = await exec("node", [join(import.meta.dirname, "child.mjs"), join(work, `fx/${rec.name}.jpg`), p, String(rec.profiles[p].selectedRung)], { maxBuffer: 1 << 20 });
      const m = JSON.parse(stdout);
      rec.profiles[p].perf = { coldMs: m.coldMs, warmMedianMs: m.warmMedianMs, peakRssMB: round(m.maxRssKB / 1024, 1), peakDeltaOverIdleMB: round((m.maxRssKB - idle.maxRssKB) / 1024, 1) };
    }
    console.log(`[perf] ${rec.name}`);
  }
}

// ---- phase 4: OCR ----------------------------------------------------------------------------------------------------------------------
let ocrInfo = { used: false };
if (ocrMode !== "off") {
  const av = await ocrAvailable();
  if (!av.ok) { ocrInfo = { used: false, reason: av.reason }; results.notes.push(`OCR skipped: ${av.reason}. Only structural proxies are reported.`); }
  else {
    ocrInfo = { used: true, engine: av.version, image: "kx-bench-tess (W346 local-first engine image)", psm: 6, mode: ocrMode };
    const jobs = ocrJobs.filter((j) => j.lang);
    console.log(`[ocr] ${jobs.length} jobs`);
    const texts = await ocrBatch(jobs.map(({ id, file, lang }) => ({ id, file, lang })), work, 8);
    const byName = new Map(results.fixtures.map((r) => [r.name, r]));
    for (const j of jobs) {
      const rec = byName.get(j.fixture);
      const txt = texts.get(j.id);
      const m = { cer: round(cer(rec.truth.lines, txt)), numericRecall: round(numericRecall(rec.truth.numbers, txt)), chars: txt ? txt.length : 0 };
      if (j.kind === "original") rec.ocrOriginal = m;
      else if (j.kind === "selected") rec.profiles[j.profile].ocr = m;
      else (rec.profiles[j.profile].rungOcr ??= {})[j.rung] = m;
    }
    // OCR for the rung that the adaptive policy chose equals the forced result of that profile
  }
}
results.meta = {
  label: "MEASURED on SYNTHETIC fixtures on a developer machine; NOT device-measured; NOT real documents",
  generatedAt: new Date().toISOString(), quick, scale, node: process.version, sharp: sharp.versions.sharp, vips: sharp.versions.vips, mozjpeg: sharp.versions.mozjpeg,
  host: { platform: process.platform, arch: process.arch, cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model },
  fonts: FONTS, fixtureCount: results.fixtures.length, durationS: Math.round((Date.now() - t0) / 1000), ocr: ocrInfo,
  sharpThreads: 1, profilesVersion: PROFILES.schema,
};
results.network = PROFILES.network;
for (const r of results.fixtures) r.transfer = { original: transferTable(r.originalBytes, PROFILES.network), adaptive: transferTable(r.adaptive.bytes, PROFILES.network) };
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 1));
console.log(`done in ${results.meta.durationS}s -> ${join(out, "results.json")}`);
