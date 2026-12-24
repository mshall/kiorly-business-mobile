/** Markdown report from results.json: node src/report.mjs <results.json> > REPORT.md */
import { readFileSync } from "node:fs";
const r = JSON.parse(readFileSync(process.argv[2], "utf8"));
const kb = (b) => (b == null ? "n/a" : (b / 1024).toFixed(0));
const med = (a) => { const s = a.filter((x) => x != null && !Number.isNaN(x)).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const f = (x, d = 2) => (x == null ? "n/a" : Number(x).toFixed(d));
const pct = (x) => (x == null ? "n/a" : (100 * x).toFixed(1) + "%");
const profiles = ["STANDARD_TEXT", "DETAILED_MEDICAL", "COLOUR_STAMPED", "IDENTITY"];
const fx = r.fixtures;
const floors = JSON.parse(readFileSync(new URL("../profiles.json", import.meta.url), "utf8")).profiles;
/** DOCUMENT_SMALL bias with the measured floor rung: smallest rung at or above the floor index, from the stored rung sizes. */
const smallBytes = (x) => { const ap = x.profiles[x.adaptive.profile]; const fl = floors[x.adaptive.profile].floorRung ?? ap.rungs.length - 1; const ok = ap.rungs.filter((g) => g.index <= fl && g.guardOk); return (ok.length ? ok : ap.rungs.slice(0, 1)).reduce((a, b) => (b.bytes < a.bytes ? b : a)).bytes; };
const L = [];
const row = (...c) => L.push("| " + c.join(" | ") + " |");
const hdr = (...c) => { row(...c); row(...c.map(() => "---")); };

L.push(`# DC-06 processing and compression benchmark (${r.meta.generatedAt.slice(0, 10)})`, "");
L.push(`**${r.meta.label}.** ${r.meta.fixtureCount} synthetic fixtures, scale ${r.meta.scale}, ${r.meta.host.platform}/${r.meta.host.arch}, ${r.meta.host.cpus} CPUs (${r.meta.host.cpuModel}), Node ${r.meta.node}, sharp ${r.meta.sharp} (libvips ${r.meta.vips}, mozjpeg ${r.meta.mozjpeg}), libvips single thread. Run time ${r.meta.durationS} s.`, "");
L.push(r.meta.ocr.used ? `OCR: ${r.meta.ocr.engine}, image \`${r.meta.ocr.image}\`, PSM ${r.meta.ocr.psm}, mode ${r.meta.ocr.mode}. Text normalisation: tashkeel and tatweel stripped, Arabic-Indic digits mapped to ASCII on both sides.` : `OCR: not run (${r.meta.ocr.reason ?? "off"}). Readability is reported as structural proxies only.`, "");

L.push("## 1. Per profile (each profile forced on every fixture, selector picks the rung)", "");
hdr("Profile", "n", "Processed KB median (min-max)", "Target KB", "In target", "Guard unmet", "Ratio median", "SSIM-active median", "Edge ratio median", "Chroma median");
for (const p of profiles) {
  const v = fx.map((x) => x.profiles[p]);
  const sizes = v.map((x) => x.bytes);
  const tg = r.network ? null : null;
  const tgt = { STANDARD_TEXT: "200-500", DETAILED_MEDICAL: "400-900", COLOUR_STAMPED: "400-1200", IDENTITY: "quality-driven" }[p];
  const sel = v.map((x) => x.rungs[x.selectedRung]);
  const band = { STANDARD_TEXT: [200, 500], DETAILED_MEDICAL: [400, 900], COLOUR_STAMPED: [400, 1200] }[p];
  const inT = band ? v.filter((x) => x.flag === "IN_TARGET").length : "n/a";
  row(p, v.length, `${kb(med(sizes))} (${kb(Math.min(...sizes))}-${kb(Math.max(...sizes))})`, tgt, inT, v.filter((x) => x.flag === "GUARD_UNMET").length, f(med(v.map((x) => x.ratio))), f(med(sel.map((x) => x.ssim)), 3), f(med(sel.map((x) => x.edge_ratio)), 3), f(med(sel.map((x) => x.chroma)), 3));
}
L.push("", `Original size median ${kb(med(fx.map((x) => x.originalBytes)))} KB (min ${kb(Math.min(...fx.map((x) => x.originalBytes)))}, max ${kb(Math.max(...fx.map((x) => x.originalBytes)))}). The "original" is the synthetic scanner output: the rectified page at 2480 px wide (A4 at 300 dpi), JPEG quality 80-92 with simulated sensor noise. Real camera or scanner originals are usually larger and noisier, so ratios on real devices will differ; the absolute processed KB is the more portable number.`, "");

L.push("## 2. Adaptive policy outcome (classifier plus guard escalation) per fixture", "");
hdr("Fixture", "Original KB", "Chosen profile", "Path", "Flag", "Processed KB", "Ratio", "Small-bias KB (DOCUMENT_SMALL)", "OCR CER before", "OCR CER after", "3G-typical up (s) before", "after", "4G-good up (s) before", "after");
for (const x of fx) {
  const ap = x.profiles[x.adaptive.profile];
  row(x.name, kb(x.originalBytes), x.adaptive.profile, x.adaptive.path.join(">"), x.adaptive.flag, kb(x.adaptive.bytes), f(x.originalBytes / x.adaptive.bytes), kb(smallBytes(x)), f(x.ocrOriginal?.cer, 3), f(ap.ocr?.cer, 3), x.transfer.original["3G-typical"].upS, x.transfer.adaptive["3G-typical"].upS, x.transfer.original["4G-good"].upS, x.transfer.adaptive["4G-good"].upS);
}

L.push("", "## 3. Per language (adaptive result, MEASURED OCR on synthetic pages)", "");
hdr("Language / content", "Fixtures", "Original KB median", "Adaptive KB median", "CER before median", "CER after median", "Worst CER delta (after-before)", "Numeric token recall before / after (tables)");
const groups = { "English prose": "en-text", "French prose": "fr-text", "Spanish prose": "es-text", "Arabic prose (full tashkeel)": "ar-text", "Arabic prose (plain)": "ar-plain", "Arabic + Latin mixed (plain)": "ar-mixed", "English low contrast": "en-lowcontrast", "Lab table en": "table-en", "Lab table fr": "table-fr", "Lab table es": "table-es", "Lab table ar (RTL)": "table-ar" };
for (const [label, key] of Object.entries(groups)) {
  const g = fx.filter((x) => x.content === key);
  const d = g.map((x) => (x.profiles[x.adaptive.profile].ocr?.cer ?? null) - (x.ocrOriginal?.cer ?? NaN)).filter((v) => !Number.isNaN(v));
  const nr = g.filter((x) => x.truth.numbers).map((x) => `${f(x.ocrOriginal?.numericRecall, 2)} / ${f(x.profiles[x.adaptive.profile].ocr?.numericRecall, 2)}`).join("; ");
  row(label, g.length, kb(med(g.map((x) => x.originalBytes))), kb(med(g.map((x) => x.adaptive.bytes))), f(med(g.map((x) => x.ocrOriginal?.cer)), 3), f(med(g.map((x) => x.profiles[x.adaptive.profile].ocr?.cer)), 3), d.length ? f(Math.max(...d), 3) : "n/a", nr || "n/a");
}

L.push("", "## 4. Degradation conditions (en-text, table-en, ar-text, stamps-colour)", "");
hdr("Fixture", "Original KB", "Adaptive profile", "Processed KB", "OCR CER before", "OCR CER after", "Guard flag");
for (const x of fx.filter((x) => ["en-text", "table-en", "ar-text", "stamps-colour"].includes(x.content))) row(x.name, kb(x.originalBytes), x.adaptive.profile, kb(x.adaptive.bytes), f(x.ocrOriginal?.cer, 3), f(x.profiles[x.adaptive.profile].ocr?.cer, 3), x.adaptive.flag);

L.push("", "## 5. Ladder sweep (every rung, OCR where run): size versus readability", "");
hdr("Fixture", "Profile", "Rung (edge/quality)", "KB", "SSIM-active", "Edge ratio", "Chroma", "Guard", "OCR CER", "Numeric recall");
for (const x of fx.filter((y) => Object.values(y.profiles).some((p) => p.rungOcr))) {
  row(x.name, "original", "-", kb(x.originalBytes), "-", "-", "-", "-", f(x.ocrOriginal?.cer, 3), f(x.ocrOriginal?.numericRecall, 2));
  for (const p of ["STANDARD_TEXT", "DETAILED_MEDICAL"]) for (const g of x.profiles[p].rungs) {
    const o = g.index === x.profiles[p].selectedRung ? x.profiles[p].ocr : x.profiles[p].rungOcr?.[g.index];
    row("", p, `${g.edge}/q${g.quality}${g.index === x.profiles[p].selectedRung ? " (selected)" : ""}`, kb(g.bytes), f(g.ssim, 3), f(g.edge_ratio, 3), f(g.chroma, 3), g.guardOk ? "ok" : "fail:" + g.guardFails.join(","), f(o?.cer, 3), f(o?.numericRecall, 2));
  }
}

L.push("", "## 6. Region proxies on the adaptive output (small text, tables, stamps, signatures, codes, identity patterns)", "");
hdr("Region kind", "Regions measured", "SSIM-active median", "Edge ratio median", "Chroma retention median");
const kinds = {};
for (const x of fx) { const ap = x.profiles[x.adaptive.profile]; for (const [k, arr] of Object.entries(ap.regions)) for (const g of arr) (kinds[k] ??= []).push(g); }
for (const [k, arr] of Object.entries(kinds)) row(k, arr.length, f(med(arr.map((a) => a.ssim)), 3), f(med(arr.map((a) => a.edge)), 3), f(med(arr.map((a) => a.chroma)), 3));

L.push("", "## 7. QR and Code 128 decode (proxy: jsqr and the benchmark's own scan-line Code 128 decoder, ground-truth locations)", "");
hdr("Fixture", "Code", "Decoded on original", "Decoded after STANDARD_TEXT", "after DETAILED_MEDICAL", "after adaptive");
for (const x of fx.filter((y) => y.originalCodes)) x.originalCodes.forEach((c, i) => row(x.name, `${c.type} #${i + 1}`, c.ok ? "yes" : "no", x.profiles.STANDARD_TEXT.codes[i].ok ? "yes" : "no", x.profiles.DETAILED_MEDICAL.codes[i].ok ? "yes" : "no", x.profiles[x.adaptive.profile].codes[i].ok ? "yes" : "no"));

if (fx.some((x) => x.profiles.STANDARD_TEXT.perf)) {
  L.push("", `## 8. Latency and peak memory (isolated child process per run, 1 cold + 3 warm, single-thread libvips; idle runtime baseline ${r.idle ? (r.idle.maxRssKB / 1024).toFixed(0) : "n/a"} MB peak RSS)`, "");
  hdr("Fixture", "Profile", "Cold ms", "Warm median ms", "Peak RSS MB", "Delta over idle MB");
  for (const x of fx.filter((y) => y.profiles.STANDARD_TEXT.perf)) for (const p of profiles) { const q = x.profiles[p].perf; row(x.name, p, q.coldMs, q.warmMedianMs, q.peakRssMB, q.peakDeltaOverIdleMB); }
  L.push("", "These are developer-machine numbers for relative comparison between profiles. They are NOT phone timings.");
}

L.push("", "## 9. Simulated transfer time for the median adaptive output (model, assumed bandwidth)", "");
const sizeMed = med(fx.map((x) => x.adaptive.bytes)), origMed = med(fx.map((x) => x.originalBytes));
hdr("Scenario", "Up Mbps", "Down Mbps", "RTT ms", "Upload original median (s)", "Upload adaptive median (s)", "Download adaptive median (s)");
const T = (b, sc, d) => ((r.network.setupRoundTrips * sc.rttMs) / 1000 + (b * 8) / ((d === "up" ? sc.uploadMbps : sc.downloadMbps) * 1e6 * r.network.efficiency)).toFixed(1);
for (const sc of r.network.scenarios) row(sc.id, sc.uploadMbps, sc.downloadMbps, sc.rttMs, T(origMed, sc, "up"), T(sizeMed, sc, "up"), T(sizeMed, sc, "down"));
L.push("", `Bandwidth parameters are ASSUMED (${r.network.label}); model: ${r.network.setupRoundTrips} setup round trips plus bits / (rate x ${r.network.efficiency}). Medians: original ${kb(origMed)} KB, adaptive ${kb(sizeMed)} KB.`);

L.push("", "## 10. Passthrough proof (clinical original, DICOM)", "");
hdr("Case", "Bytes", "SHA-256 identical");
for (const c of r.passthrough) row(c.kind, c.bytes, c.identical ? "yes" : "NO");
L.push("", "## 11. Classifier and flags", "");
const cls = (x) => x.adaptive.path[0];
const exp = (x) => (x.content === "id-card" ? "IDENTITY" : x.contentClass === "COLOUR" ? "COLOUR_STAMPED" : "STANDARD_TEXT");
const ok = fx.filter((x) => cls(x) === exp(x)).length;
L.push(`First-stage classifier agrees with the generator label (identity card, coloured ink, otherwise text) on ${ok} of ${fx.length} fixtures. Thresholds were set after looking at this same fixture set: same-set tuning, not a validation.`);
L.push(`Escalations STANDARD_TEXT to DETAILED_MEDICAL: ${fx.filter((x) => x.adaptive.path.length > 1).length}. GUARD_UNMET outcomes: ${fx.filter((x) => x.adaptive.flag === "GUARD_UNMET").length}. OVER_TARGET: ${fx.filter((x) => x.adaptive.flag === "OVER_TARGET_GUARD_WINS").length}.`);
if (r.notes.length) L.push("", ...r.notes.map((n) => `- ${n}`));
console.log(L.join("\n"));
