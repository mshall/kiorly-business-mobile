/**
 * Capture degradations on raw RGB rasters (Uint8Array, 3 channels). Pure JavaScript except the Gaussian blur (sharp).
 * Conditions are simulated approximations of phone capture problems, NOT measurements of any real device.
 */
import sharp from "sharp";
import { rng } from "./prng.mjs";

/** Solve homography mapping 4 src points to 4 dst points (each [[x,y]*4]). Returns 9 numbers. */
export function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const h = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * h[k];
    h[r] = s / A[r][r];
  }
  return [...h, 1];
}
export function invert3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}

/** Inverse-map warp: for each output pixel (x,y) sample src at H*(x,y). Out of range pixels get bg. */
export function warp(src, sw, sh, H, ow, oh, bg) {
  const out = new Uint8Array(ow * oh * 3);
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const w = H[6] * x + H[7] * y + H[8];
      const u = (H[0] * x + H[1] * y + H[2]) / w, v = (H[3] * x + H[4] * y + H[5]) / w;
      const o = (y * ow + x) * 3;
      if (u < 0 || v < 0 || u >= sw - 1 || v >= sh - 1) {
        const bgv = bg(x, y);
        out[o] = bgv[0]; out[o + 1] = bgv[1]; out[o + 2] = bgv[2];
        continue;
      }
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
      const i00 = (y0 * sw + x0) * 3, i10 = i00 + 3, i01 = i00 + sw * 3, i11 = i01 + 3;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      out[o] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
      out[o + 1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
      out[o + 2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
    }
  }
  return out;
}

/**
 * Photograph the page on a desk (perspective + rotation) and rectify it back, as a document scanner does.
 * `tilt` is the perspective strength (0..0.15), `rotDeg` in-plane rotation. Two bilinear resamples give realistic softness.
 */
export function perspectiveRoundTrip(page, w, h, { tilt, rotDeg }, seed) {
  const r = rng(seed);
  const m = 0.07; // margin of desk around the page in the camera frame
  const cx = w / 2, cy = h / 2, rad = (rotDeg * Math.PI) / 180;
  const rot = (x, y) => [cx + (x - cx) * Math.cos(rad) - (y - cy) * Math.sin(rad), cy + (x - cx) * Math.sin(rad) + (y - cy) * Math.cos(rad)];
  const t = tilt;
  const quad = [
    [w * (m + t * (0.6 + 0.4 * r())), h * (m + t * 0.3)],
    [w * (1 - m - t * 0.3), h * (m + t * (0.2 + 0.2 * r()))],
    [w * (1 - m), h * (1 - m)],
    [w * m, h * (1 - m - t * 0.2)],
  ].map(([x, y]) => rot(x, y));
  const rect = [[0, 0], [w, 0], [w, h], [0, h]];
  const Hpage2cam = homography(rect, quad);
  const Hcam2page = invert3(Hpage2cam);
  const desk = (x, y) => { const v = 70 + ((x * 3 + y * 7) % 13) + 14 * Math.sin(x / 90) * Math.cos(y / 140); return [v + 6, v, v - 8]; };
  const cam = warp(page, w, h, Hcam2page, w, h, desk);
  // rectify: output page pixel -> camera pixel via forward homography
  return warp(cam, w, h, Hpage2cam, w, h, () => [255, 255, 255]);
}

export async function gaussianBlur(raw, w, h, sigma) {
  if (sigma < 0.3) return raw;
  const buf = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).blur(sigma).raw().toBuffer();
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
}

/** Specular highlight: bright elliptical blob that washes out content. */
export function addGlare(raw, w, h, { cxr, cyr, radius, strength }) {
  const cx = cxr * w, cy = cyr * h, s2 = 2 * radius * w * (radius * w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = (y - cy) * 1.6;
      const a = strength * Math.exp(-(dx * dx + dy * dy) / s2);
      if (a < 0.004) continue;
      const o = (y * w + x) * 3;
      raw[o] += (255 - raw[o]) * a; raw[o + 1] += (255 - raw[o + 1]) * a; raw[o + 2] += (255 - raw[o + 2]) * a;
    }
  }
}

/** Low light: darken with a gradient (shadow side) and a warm cast. gain < 1. */
export function lowLight(raw, w, h, gain) {
  for (let y = 0; y < h; y++) {
    const gy = gain * (0.75 + 0.25 * (1 - y / h));
    for (let x = 0; x < w; x++) {
      const g = gy * (0.8 + 0.2 * (1 - x / w));
      const o = (y * w + x) * 3;
      raw[o] *= g * 1.04; raw[o + 1] *= g; raw[o + 2] *= g * 0.92;
    }
  }
}

/** Sensor noise: luma-correlated Gaussian noise plus a little chroma noise. sigma in 8-bit levels. */
export function addNoise(raw, w, h, sigma, seed) {
  if (sigma <= 0) return;
  const r = rng(seed);
  const n = w * h;
  for (let i = 0; i < n; i++) {
    const l = r.gauss() * sigma, o = i * 3;
    const c1 = r.gauss() * sigma * 0.25, c2 = r.gauss() * sigma * 0.25;
    raw[o] += l + c1; raw[o + 1] += l; raw[o + 2] += l + c2;
  }
}

/** Saturating view over the same bytes: in-place += on a plain Uint8Array would wrap around instead of clamping. */
export const clamped = (raw) => new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.length);

/** Degradation conditions. `typical` is a hand-held daylight capture; the others stress one factor each. */
export const CONDITIONS = {
  clean: { blur: 0, noise: 1.5, jpegQ: 92 },
  typical: { tilt: 0.05, rotDeg: 2.5, blur: 0.9, noise: 4, shadow: false, jpegQ: 85 },
  "blur-heavy": { tilt: 0.04, rotDeg: 1.5, blur: 2.4, noise: 4, jpegQ: 85 },
  glare: { tilt: 0.04, rotDeg: 1.5, blur: 0.9, noise: 3, glare: { cxr: 0.62, cyr: 0.3, radius: 0.16, strength: 0.92 }, jpegQ: 85 },
  lowlight: { tilt: 0.04, rotDeg: 1.5, blur: 1.1, noise: 11, gain: 0.34, jpegQ: 80 },
  "skew-strong": { tilt: 0.13, rotDeg: 6, blur: 1.2, noise: 5, jpegQ: 85 },
};

/** Apply a named condition. `scale` is the render scale (1 = 2480 px wide). Returns {raw}. */
export async function applyCondition(page, w, h, name, scale, seed) {
  const c = CONDITIONS[name];
  if (!c) throw new Error(`unknown condition ${name}`);
  let raw = page;
  if (c.tilt) raw = perspectiveRoundTrip(raw, w, h, c, seed ^ 0x51);
  if (c.glare) addGlare(clamped(raw), w, h, c.glare);
  if (c.gain) lowLight(clamped(raw), w, h, c.gain);
  if (c.blur) raw = await gaussianBlur(raw, w, h, c.blur * scale);
  addNoise(clamped(raw), w, h, c.noise, seed ^ 0xa7);
  return { raw, jpegQ: c.jpegQ };
}
