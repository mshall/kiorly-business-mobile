/**
 * Pure TypeScript SHA-256 (FIPS 180-4), no dependency: React Native has no WebCrypto by default and this package may not add a dependency.
 * Same algorithm as `@kiorly/document-capture/runtime` (kept as a small private copy so the two packages stay independently versioned; a shared
 * hashing package is a proposal in the Clinic consent unification document). Verified against the FIPS vectors and node:crypto in the tests.
 */
const PRIMES: number[] = [];
for (let n = 2; PRIMES.length < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) PRIMES.push(n); }
const frac32 = (x: number) => Math.floor((x - Math.floor(x)) * 4294967296) >>> 0;
const K = Uint32Array.from(PRIMES.map((p) => frac32(Math.cbrt(p))));
const H0 = Uint32Array.from(PRIMES.slice(0, 8).map((p) => frac32(Math.sqrt(p))));
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export const toHex = (b: Uint8Array): string => { let s = ""; for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? "0" : "") + b[i].toString(16); return s; };

export class Sha256 {
  private readonly h = Uint32Array.from(H0);
  private readonly buf = new Uint8Array(64);
  private readonly w = new Uint32Array(64);
  private bufLen = 0;
  private total = 0;
  private finished = false;

  update(data: Uint8Array): this {
    if (this.finished) throw new Error("SHA256_FINISHED");
    this.total += data.length;
    let i = 0;
    if (this.bufLen > 0) {
      while (i < data.length && this.bufLen < 64) this.buf[this.bufLen++] = data[i++];
      if (this.bufLen === 64) { this.block(this.buf, 0); this.bufLen = 0; }
    }
    while (i + 64 <= data.length) { this.block(data, i); i += 64; }
    while (i < data.length) this.buf[this.bufLen++] = data[i++];
    return this;
  }

  digest(): Uint8Array {
    if (!this.finished) {
      const bits = this.total * 8;
      this.buf[this.bufLen++] = 0x80;
      if (this.bufLen > 56) { while (this.bufLen < 64) this.buf[this.bufLen++] = 0; this.block(this.buf, 0); this.bufLen = 0; }
      while (this.bufLen < 56) this.buf[this.bufLen++] = 0;
      const hi = Math.floor(bits / 4294967296), lo = bits >>> 0;
      for (let k = 0; k < 4; k++) { this.buf[56 + k] = (hi >>> (24 - 8 * k)) & 255; this.buf[60 + k] = (lo >>> (24 - 8 * k)) & 255; }
      this.block(this.buf, 0);
      this.finished = true;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = (this.h[i] >>> (24 - 8 * k)) & 255;
    return out;
  }
  digestHex(): string { return toHex(this.digest()); }

  private block(b: Uint8Array, off: number): void {
    const w = this.w;
    for (let i = 0; i < 16; i++) { const j = off + i * 4; w[i] = ((b[j] << 24) | (b[j + 1] << 16) | (b[j + 2] << 8) | b[j + 3]) >>> 0; }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, bb, c, d, e, f, g, h] = this.h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & bb) ^ (a & c) ^ (bb & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    this.h[0] = (this.h[0] + a) >>> 0; this.h[1] = (this.h[1] + bb) >>> 0; this.h[2] = (this.h[2] + c) >>> 0; this.h[3] = (this.h[3] + d) >>> 0;
    this.h[4] = (this.h[4] + e) >>> 0; this.h[5] = (this.h[5] + f) >>> 0; this.h[6] = (this.h[6] + g) >>> 0; this.h[7] = (this.h[7] + h) >>> 0;
  }
}

export const sha256Hex = (bytes: Uint8Array): string => new Sha256().update(bytes).digestHex();

/** UTF-8 encoder (TextEncoder is not guaranteed on every React Native engine). Lone surrogates become U+FFFD; canonical inputs never contain them. */
export function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(i + 1) - 0xdc00); i++; }
    else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}
export const sha256OfString = (s: string): string => sha256Hex(utf8(s));
