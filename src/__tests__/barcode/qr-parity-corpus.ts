/**
 * Deterministic corpus for the QR parity harness (W388). Synthetic text only: no patient data, no real payment data, no real links.
 * Every item has a class and a stable id so a failure names itself. Seeded generator, no clock, no randomness from the platform.
 */
/** `ecc` is set for items sized to one level's capacity: the harness runs those at that level only. */
export interface CorpusItem { readonly cls: string; readonly id: number; readonly text: string; readonly ecc?: string }

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getCapacity } = require("qrcode/lib/core/version") as { getCapacity(v: number, e: unknown, m: unknown): number };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ECL = require("qrcode/lib/core/error-correction-level") as { from(l: string): unknown };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Mode = require("qrcode/lib/core/mode") as { NUMERIC: unknown; ALPHANUMERIC: unknown; BYTE: unknown; MIXED: unknown };

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const DIG = "0123456789", UP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", LOW = "abcdefghijklmnopqrstuvwxyz", SYM = " $%*+-./:", PUNCT = "?&=_#@!~,;()[]{}%", AR = "مرحبا بالعالم دفع فاتورة رقم ", EMO = ["🙂", "😀", "é", "ü", "日本", "ß"];

export function buildCorpus(): CorpusItem[] {
  const out: CorpusItem[] = [];
  let n = 0;
  let level: string | undefined;
  const add = (cls: string, text: string) => { out.push({ cls, id: n++, text, ...(level ? { ecc: level } : {}) }); };
  const r = rng(0x388);
  const pick = (s: string, k: number) => { let o = ""; for (let i = 0; i < k; i++) o += s[Math.floor(r() * s.length)]; return o; };

  // digits: every length 1..40, then spaced up to 400, leading zeros, repeated groups
  for (let k = 1; k <= 40; k++) add("digits", pick(DIG, k));
  for (let k = 45; k <= 400; k += 17) add("digits", pick(DIG, k));
  for (const t of ["0", "00", "000", "0000000000", "0123456789", "1".repeat(7), "9".repeat(100)]) add("digits", t);
  // upper-case alphanumeric (with the nine symbols)
  for (let k = 1; k <= 40; k++) add("upper", pick(UP + DIG + SYM, k));
  for (let k = 45; k <= 400; k += 19) add("upper", pick(UP + DIG + SYM, k));
  for (const t of ["HELLO WORLD", "HTTPS://KIORLY.EXAMPLE/L/ABC123", "ABC", "A", "-", ".", "A-B C$D%E*F+G/H:I"]) add("upper", t);
  // mixed-case URLs
  const hosts = ["kiorly.example", "pay.kiorly.example", "app.kiorly.example", "KIORLY.EXAMPLE"];
  for (const h of hosts) for (const p of ["", "/", "/l/abc", "/P/Abc", "/passport/0123456789abcdef0123456789abcdef", "/a/b/c/d/e/f"]) add("mixed-url", `https://${h}${p}`);
  for (let i = 0; i < 40; i++) add("mixed-url", `https://${hosts[i % 4]}/${pick(LOW + UP + DIG, 3 + (i % 25))}/${pick(LOW, 1 + (i % 9))}`);
  // URLs ending in digits or in letters
  for (let i = 0; i < 40; i++) add("url-tail-digits", `https://kiorly.example/l/${pick(LOW, 2 + (i % 6))}${pick(DIG, 1 + (i % 14))}`);
  for (const t of ["https://kiorly.example/l/abc123", "https://kiorly.example/l/123", "https://kiorly.example/l/a1", "https://kiorly.example/c/0000000000000000"]) add("url-tail-digits", t);
  for (let i = 0; i < 40; i++) add("url-tail-letters", `https://kiorly.example/l/${pick(DIG, 1 + (i % 9))}${pick(LOW, 1 + (i % 12))}`);
  for (const t of ["https://kiorly.example/l/abcXYZ", "https://kiorly.example/l/123ABC", "https://kiorly.example/L/ABC", "https://kiorly.example/l/AB-CD"]) add("url-tail-letters", t);
  // payment-link shapes: query strings, bank-app TLV content, plain references
  const tokens = [pick(UP + DIG, 22), pick("0123456789abcdef", 32), pick(LOW + UP + DIG + "-_", 27), pick(DIG, 16)];
  for (const tk of tokens) for (const q of ["", "?amount=1500&cur=EGP", "?amount=1500.50&cur=EGP&ref=000123456789", "?a=1&b=2&c=3&d=4", "?ref=INV-2026-000123&amount=99"]) add("pay-link", `https://pay.kiorly.example/p/${tk}${q}`);
  for (let i = 0; i < 30; i++) add("pay-link", `https://pay.kiorly.example/p/${pick(UP + DIG, 8 + i)}?amount=${Math.floor(r() * 100000)}&cur=${["EGP", "USD", "AED"][i % 3]}&ref=${pick(DIG, 4 + (i % 12))}`);
  const tlv = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;
  for (let i = 0; i < 24; i++) {
    const body = tlv("00", "01") + tlv("01", "12") + tlv("26", tlv("00", "SYNTHETIC.PAY") + tlv("01", pick(DIG, 10 + (i % 8)))) + tlv("52", "5912") + tlv("53", "818") + tlv("54", String(10 + i * 37) + ".00") + tlv("58", "EG") + tlv("59", `SYNTHETIC SHOP ${i}`) + tlv("60", "CAIRO") + "6304";
    add("pay-link", body + pick("0123456789ABCDEF", 4));
  }
  for (const t of ["PAY-2026-000123", "INV/2026/000123", "kiorly://pay?id=AB12CD34&amount=100", "KIORLY://PAY?ID=AB12CD34"]) add("pay-link", t);
  // Arabic and other UTF-8
  for (let k = 1; k <= 30; k += 1) add("arabic", AR.slice(0, k));
  for (let i = 0; i < 25; i++) add("arabic", `${AR.slice(0, 5 + (i % 15))}${pick(DIG, i % 10)}`);
  for (let i = 0; i < 12; i++) add("arabic", `https://kiorly.example/${encodeURIComponent(AR.slice(0, 4 + i))}`);
  for (let i = 0; i < 30; i++) add("utf8", `${pick(UP + DIG, i % 12)}${EMO[i % EMO.length]}${pick(DIG, 1 + (i % 7))}${EMO[(i + 2) % EMO.length]}${pick(LOW, i % 5)}`);
  for (const t of ["a\u0000b", "line1\nLINE2\r\n123", "tab\t123", "\u00e9", "\u20ac 100", "😀"]) add("utf8", t);
  // capacity boundaries: pure runs one below, at and one above the library capacity of every version, level and mode; mixed text sized to the bit boundary
  for (const ecc of ["L", "M", "Q", "H"]) {
    level = ecc;
    const el = ECL.from(ecc);
    for (let v = 1; v <= 40; v++) {
      for (const [mode, alpha, tag] of [[Mode.NUMERIC, DIG, "num"], [Mode.ALPHANUMERIC, UP, "alnum"], [Mode.BYTE, LOW, "byte"]] as Array<[unknown, string, string]>) {
        const cap = getCapacity(v, el, mode);
        for (const d of [-1, 0, 1]) if (cap + d > 0 && !(v === 40 && d === 1)) add("boundary", pick(alpha, cap + d));
        void tag;
      }
      const bits = getCapacity(v, el, Mode.MIXED);
      const prefixLen = 14 + (v % 9);
      const numBits = bits - (4 + (v < 10 ? 8 : 16) + prefixLen * 8) - (4 + (v < 10 ? 10 : v < 27 ? 12 : 14));
      const digits = Math.floor((numBits / 10) * 3);
      for (const d of [-2, -1, 0, 1]) if (digits + d > 0) add("boundary", `${pick(LOW, prefixLen)}${pick(DIG, digits + d)}`);
      const aBits = bits - (4 + (v < 10 ? 9 : v < 27 ? 11 : 13)) - (4 + (v < 10 ? 8 : 16) + 8 * 7);
      const chars = Math.floor((aBits / 11) * 2);
      for (const d of [-1, 0, 1]) if (chars + d > 0 && v < 40) add("boundary", `${pick(UP, chars + d)}${pick(LOW, 7)}`);
    }
  }
  // maximum lengths per mode and level, plus one past (the library and the package must both refuse the latter)
  for (const ecc of ["L", "M", "Q", "H"]) {
    level = ecc;
    const el = ECL.from(ecc);
    for (const [mode, alpha] of [[Mode.NUMERIC, DIG], [Mode.ALPHANUMERIC, UP], [Mode.BYTE, LOW]] as Array<[unknown, string]>) {
      const cap = getCapacity(40, el, mode);
      add("max", pick(alpha, cap)); add("max", pick(alpha, cap + 1));
    }
  }
  level = undefined;
  add("max", "é".repeat(1476)); add("max", "é".repeat(1477)); add("max", "ا".repeat(1000));
  // empty text and an unpaired surrogate: the library throws for both
  add("empty", "");
  add("lone-surrogate", "a\ud800b"); add("lone-surrogate", "\udc00"); add("lone-surrogate", "123\ud83d");
  // fuzz: runs of random classes, lengths 1..160 and some long, seeded
  const sets = [DIG, UP, LOW, SYM, PUNCT, AR, UP + DIG];
  for (let i = 0; i < 1100; i++) {
    const target = i % 10 === 0 ? 160 + Math.floor(r() * 500) : 1 + Math.floor(r() * 160);
    let s = "";
    while (s.length < target) {
      const k = Math.floor(r() * 9);
      if (k === 7) s += EMO[Math.floor(r() * EMO.length)]; else s += pick(sets[k % sets.length]!, 1 + Math.floor(r() * 12));
    }
    add("fuzz", s.slice(0, target).replace(/[\ud800-\udbff]$/, ""));
  }
  return out;
}
