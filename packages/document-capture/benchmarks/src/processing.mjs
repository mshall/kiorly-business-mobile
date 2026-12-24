/**
 * Profile processing and the adaptive selector. This is a reference implementation of the policy for benchmarking;
 * the SDK runtime (DC-05) may implement the same data with a native encoder. Every call is for DOCUMENT modes only:
 * passthrough profiles copy bytes and never decode.
 */
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { analysisRaster, guardMeasures, guardPasses } from "./metrics.mjs";

export const PROFILES = JSON.parse(readFileSync(new URL("../profiles.json", import.meta.url), "utf8"));
export const ADAPTIVE_PROFILES = Object.entries(PROFILES.profiles).filter(([, p]) => p.kind !== "passthrough").map(([k]) => k);

sharp.cache(false);
sharp.concurrency(1);

/** Apply one rung of a profile to a JPEG/PNG buffer. Returns the processed JPEG. */
export async function applyRung(input, profile, rung) {
  const meta = await sharp(input, { failOn: "none" }).metadata();
  const long = Math.max(meta.width, meta.height);
  const k = Math.min(1, rung.edge / long);
  let p = sharp(input, { failOn: "none" });
  if (k < 1) p = p.resize(Math.round(meta.width * k), Math.round(meta.height * k), { fit: "fill", kernel: "lanczos3" });
  if (profile.colour === "grey") p = p.greyscale().toColourspace("b-w");
  if (profile.contrast === "stretch") p = p.normalise({ lower: 0, upper: 90 });
  if (profile.sharpen > 0) p = p.sharpen({ sigma: profile.sharpen });
  return p.jpeg({ quality: rung.quality, chromaSubsampling: profile.subsampling, mozjpeg: true }).toBuffer();
}

/** Passthrough: the very same bytes, verified by hash. */
export function passthrough(input) {
  const out = Buffer.from(input);
  return { out, identical: createHash("sha256").update(input).digest("hex") === createHash("sha256").update(out).digest("hex") };
}

/** Whole-image statistics on an 800 px thumbnail, used only to choose among document profiles. */
export async function contentStats(input) {
  const meta = await sharp(input, { failOn: "none" }).metadata();
  const w = 800, h = Math.round((w * meta.height) / meta.width);
  const { data } = await sharp(input, { failOn: "none" }).resize(w, h, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let colour = 0, ink = 0, edge = 0;
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 3], gg = data[i * 3 + 1], b = data[i * 3 + 2];
    g[i] = (r * 77 + gg * 150 + b * 29) >> 8;
    const cb = -0.169 * r - 0.331 * gg + 0.5 * b, cr = 0.5 * r - 0.419 * gg - 0.081 * b;
    if (Math.abs(cb) + Math.abs(cr) > 35) colour++;
    if (g[i] < 128) ink++;
  }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
    const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
    if (Math.abs(gx) + Math.abs(gy) > 200) edge++;
  }
  const n = w * h;
  return { aspect: meta.width / meta.height, colourFraction: colour / n, inkFraction: ink / n, edgeDensity: edge / n };
}

/** Choose a document profile from the statistics. Returns {profile, reason}. */
export function classify(s, t = PROFILES.classifier.thresholds) {
  if (s.aspect > 1.3 && s.edgeDensity > t.idEdgeDensity) return { profile: "IDENTITY", reason: "landscape card with fine pattern density" };
  if (s.colourFraction > t.colourFraction) return { profile: "COLOUR_STAMPED", reason: "coloured ink above threshold" };
  return { profile: "STANDARD_TEXT", reason: "text page; escalates to DETAILED_MEDICAL when the guard cannot be met" };
}

/** Evaluate every rung of a profile: size and guard measures. `orig` is the analysis raster of the input. */
export async function evaluateProfile(input, profileName, orig, selfCheckOnly = false) {
  const profile = PROFILES.profiles[profileName];
  const rungs = [];
  for (let i = 0; i < profile.rungs.length; i++) {
    const rung = profile.rungs[i];
    const out = await applyRung(input, profile, rung);
    const proc = await analysisRaster(out, orig.w, orig.h);
    const m = guardMeasures(orig, proc, PROFILES.analysis);
    const g = guardPasses(profile.colour === "grey" ? { ...m, chroma: null } : m, profile.guard);
    rungs.push({ index: i, ...rung, bytes: out.length, measures: m, guardOk: g.ok, guardFails: g.fails, out });
  }
  return rungs;
}

/** Selection rule (see profiles.json notes). bias "fidelity" (default, contract DOCUMENT_STANDARD) takes the highest-fidelity passing rung inside the band; bias "small" (contract DOCUMENT_SMALL, slow network) takes the smallest passing rung. Returns {rung, flag}. */
export function selectRung(rungs, profileName, bias = "fidelity") {
  const profile = PROFILES.profiles[profileName];
  const floor = bias === "small" && profile.floorRung != null ? profile.floorRung : Infinity;
  const passing = rungs.filter((r) => r.guardOk && r.index <= floor);
  if (profile.targetKB) {
    const max = profile.targetKB[1] * 1024;
    const inBand = bias === "small" ? passing.filter((r) => r.bytes <= max).sort((a, b) => a.bytes - b.bytes)[0] : passing.find((r) => r.bytes <= max);
    if (inBand) return { rung: inBand, flag: "IN_TARGET" };
    if (passing.length) return { rung: passing.reduce((a, b) => (b.bytes < a.bytes ? b : a)), flag: "OVER_TARGET_GUARD_WINS" };
    return { rung: rungs[0], flag: "GUARD_UNMET" };
  }
  if (passing.length) return { rung: passing.reduce((a, b) => (b.bytes < a.bytes ? b : a)), flag: "QUALITY_DRIVEN" };
  return { rung: rungs[0], flag: "GUARD_UNMET" };
}

/** Escalation order when a profile cannot meet its guard on any rung. Global statistics cannot see "small text", the guard can. */
export const ESCALATION = { STANDARD_TEXT: "DETAILED_MEDICAL", COLOUR_STAMPED: "IDENTITY" };

/** Full adaptive run for one input: classify, evaluate, escalate while the guard is unmet. `all` (optional Map) receives every evaluated profile. */
export async function adaptiveProcess(input, orig, all = new Map()) {
  const stats = await contentStats(input);
  let { profile, reason } = classify(stats);
  const path = [profile];
  for (;;) {
    if (!all.has(profile)) all.set(profile, await evaluateProfile(input, profile, orig));
    const sel = selectRung(all.get(profile), profile);
    const next = ESCALATION[profile];
    if (sel.flag === "GUARD_UNMET" && next) { profile = next; path.push(next); continue; }
    return { stats, profile, reason, path, selected: sel.rung, flag: sel.flag, rungs: all.get(profile) };
  }
}
