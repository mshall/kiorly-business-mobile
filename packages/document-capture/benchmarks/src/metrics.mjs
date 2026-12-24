/** Readability PROXIES (never OCR accuracy): active-window SSIM, Sobel edge ratio, chroma retention, QR and Code 128 decode. */
import sharp from "sharp";
import jsQR from "jsqr";
import { decodeCode128FromGrey } from "./barcodes.mjs";

/**
 * Decode a JPEG/PNG buffer and resize to aw x h. Returns {w,h,rgb,grey}.
 * rgb is only resized. grey is lightly blurred (sigma 1.0 at analysis scale, so sensor noise does not dominate SSIM or edge energy)
 * and white-point normalised (90th percentile to 255, so intended whitening is not counted as damage).
 */
export async function analysisRaster(buf, aw, h) {
  const base = sharp(buf, { failOn: "none" }).resize(aw, h, { fit: "fill", kernel: "lanczos3" }).removeAlpha().toColourspace("srgb");
  const { data, info } = await base.clone().raw().toBuffer({ resolveWithObject: true });
  const rgb = new Uint8Array(data.buffer, data.byteOffset, data.length);
  const g = await base.clone().greyscale().blur(1.0).raw().toBuffer();
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  let acc = 0, white = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= g.length * 0.9) { white = Math.max(v, 64); break; } }
  const k = 255 / white;
  const grey = new Uint8Array(g.length);
  for (let i = 0; i < g.length; i++) { const v = g[i] * k; grey[i] = v > 255 ? 255 : v; }
  return { w: info.width, h: info.height, rgb, grey };
}

function integral(w, h, f) {
  const W = w + 1, S = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += f(y * w + x); S[(y + 1) * W + x + 1] = S[y * W + x + 1] + row; } }
  return S;
}
const boxSum = (S, W, x0, y0, x1, y1) => S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0];

/**
 * Mean SSIM over `win` x `win` windows (stride = win/2) of region (rx,ry,rw,rh); only windows whose original variance exceeds
 * `activeVar` count (content-aware: blank paper does not inflate the score). Returns {ssim, windows}.
 */
export function ssimActive(a, b, w, h, region, { win = 8, activeVar = 100 } = {}) {
  const Sa = integral(w, h, (i) => a[i]), Sb = integral(w, h, (i) => b[i]);
  const Saa = integral(w, h, (i) => a[i] * a[i]), Sbb = integral(w, h, (i) => b[i] * b[i]), Sab = integral(w, h, (i) => a[i] * b[i]);
  const W = w + 1, n = win * win, C1 = 6.5025, C2 = 58.5225;
  const x0 = Math.max(0, Math.floor(region?.x ?? 0)), y0 = Math.max(0, Math.floor(region?.y ?? 0));
  const x1 = Math.min(w, Math.ceil((region?.x ?? 0) + (region?.w ?? w))), y1 = Math.min(h, Math.ceil((region?.y ?? 0) + (region?.h ?? h)));
  let sum = 0, cnt = 0;
  for (let y = y0; y + win <= y1; y += win >> 1) {
    for (let x = x0; x + win <= x1; x += win >> 1) {
      const ma = boxSum(Sa, W, x, y, x + win, y + win) / n, mb = boxSum(Sb, W, x, y, x + win, y + win) / n;
      const va = boxSum(Saa, W, x, y, x + win, y + win) / n - ma * ma, vb = boxSum(Sbb, W, x, y, x + win, y + win) / n - mb * mb;
      if (va < activeVar) continue;
      const cov = boxSum(Sab, W, x, y, x + win, y + win) / n - ma * mb;
      sum += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
      cnt++;
    }
  }
  return { ssim: cnt ? sum / cnt : null, windows: cnt };
}

function sobelSum(g, w, h, region) {
  const x0 = Math.max(1, Math.floor(region?.x ?? 1)), y0 = Math.max(1, Math.floor(region?.y ?? 1));
  const x1 = Math.min(w - 1, Math.ceil((region?.x ?? 0) + (region?.w ?? w))), y1 = Math.min(h - 1, Math.ceil((region?.y ?? 0) + (region?.h ?? h)));
  let s = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * w + x;
    const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
    const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
    s += gx * gx + gy * gy;
  }
  return s;
}
/** Processed gradient energy (sum of squared Sobel responses; total variation would not change under blur) divided by the original's: 1 = preserved, <1 = softened or detail lost. Capped at 1.5. */
export function edgeRatio(orig, proc, w, h, region) {
  const o = sobelSum(orig, w, h, region);
  if (o < 1) return null;
  return Math.min(1.5, sobelSum(proc, w, h, region) / o);
}

const chroma = (rgb, i) => [-0.169 * rgb[i] - 0.331 * rgb[i + 1] + 0.5 * rgb[i + 2], 0.5 * rgb[i] - 0.419 * rgb[i + 1] - 0.081 * rgb[i + 2]];
/** 1 - mean |chroma delta| / mean chroma over pixels that are clearly coloured in the original (stamps, ink, highlighter). null when there is no coloured content. */
export function chromaRetention(o, p, region) {
  const w = o.w, h = o.h;
  const x0 = Math.floor(region?.x ?? 0), y0 = Math.floor(region?.y ?? 0), x1 = Math.min(w, Math.ceil((region?.x ?? 0) + (region?.w ?? w))), y1 = Math.min(h, Math.ceil((region?.y ?? 0) + (region?.h ?? h)));
  let mag = 0, del = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * w + x) * 3;
    const [cb, cr] = chroma(o.rgb, i);
    const m = Math.abs(cb) + Math.abs(cr);
    if (m < 40) continue;
    const [pb, pr] = chroma(p.rgb, i);
    mag += m; del += Math.abs(cb - pb) + Math.abs(cr - pr); n++;
  }
  return n < 200 ? null : Math.max(0, 1 - del / mag);
}

/** Whole-page guard measures (no ground truth needed). */
export function guardMeasures(o, p, cfg) {
  const s = ssimActive(o.grey, p.grey, o.w, o.h, null, { activeVar: cfg.activeWindowVariance });
  return { ssim: s.ssim, edge: edgeRatio(o.grey, p.grey, o.w, o.h), chroma: chromaRetention(o, p) };
}
export function guardPasses(m, guard) {
  const fails = [];
  if (m.ssim !== null && m.ssim < guard.ssimMin) fails.push("ssim");
  if (m.edge !== null && m.edge < guard.edgeRatioMin) fails.push("edge");
  if (guard.chromaRetentionMin !== undefined && m.chroma !== null && m.chroma < guard.chromaRetentionMin) fails.push("chroma");
  return { ok: fails.length === 0, fails };
}

/** Try to decode QR and Code 128 inside regions at the raster's native resolution. `sx` maps region coordinates to this raster. */
export async function decodeCodes(buf, truth, regionScale) {
  const { data, info } = await sharp(buf, { failOn: "none" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels } = info;
  const grey = new Uint8Array(W * H);
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const r = data[i * channels], g = channels === 1 ? r : data[i * channels + 1], b = channels === 1 ? r : data[i * channels + 2];
    grey[i] = (r * 77 + g * 150 + b * 29) >> 8;
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = grey[i]; rgba[i * 4 + 3] = 255;
  }
  const out = [];
  for (const c of truth.codes ?? []) {
    const reg = truth.regions[c.region];
    const box = { x: reg.x * regionScale, y: reg.y * regionScale, w: reg.w * regionScale, h: reg.h * regionScale };
    let ok = false;
    if (c.type === "qr") {
      const pad = Math.round(box.w * 0.02);
      const x0 = Math.max(0, Math.floor(box.x - pad)), y0 = Math.max(0, Math.floor(box.y - pad));
      const cw = Math.min(W - x0, Math.ceil(box.w + 2 * pad)), ch = Math.min(H - y0, Math.ceil(box.h + 2 * pad));
      const crop = new Uint8ClampedArray(cw * ch * 4);
      for (let y = 0; y < ch; y++) crop.set(rgba.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x0 + cw) * 4), y * cw * 4);
      const res = jsQR(crop, cw, ch, { inversionAttempts: "dontInvert" });
      ok = !!res && res.data === c.payload;
    } else {
      const got = decodeCode128FromGrey(grey, W, H, { x: box.x - 4, y: box.y, w: box.w + 8, h: box.h });
      ok = got.some((t) => t.replace(/\u001d/g, "") === c.payload);
    }
    out.push({ type: c.type, ok });
  }
  return out;
}
