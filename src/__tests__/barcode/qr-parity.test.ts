import { encodeQr, qrSvg, BarcodeError, type QrEcc } from "../../../packages/barcode/src";
import { buildCorpus, type CorpusItem } from "./qr-parity-corpus";

/**
 * PARITY HARNESS (W388): `encodeQr(text, { compat: "qrcode" })` against the pinned `qrcode` library (the one every Kiorly product encoder calls with a STRING,
 * which segments the text into numeric, alphanumeric and byte runs). Compared per symbol: version, mask, segment modes and every module; per SVG: every byte.
 * The corpus is deterministic (see qr-parity-corpus.ts), so a red run names the exact text class, level and length.
 */
type OracleSymbol = { version: number; maskPattern: number; segments: Array<{ mode: { id: string }; getLength(): number }>; modules: { size: number; get(r: number, c: number): number } };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const QRCode = require("qrcode") as { create(data: unknown, o: Record<string, unknown>): OracleSymbol; toString(data: unknown, o: Record<string, unknown>, cb: (e: unknown, s: string) => void): void };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const libVersion = (require("qrcode/package.json") as { version: string }).version;

const MODE_ID: Record<string, string> = { Numeric: "numeric", Alphanumeric: "alphanumeric", Byte: "byte" };
const ECCS: QrEcc[] = ["L", "M", "Q", "H"];

/** Returns null when the two symbols are identical, otherwise a one-line reason that never contains the payload. */
function diff(item: CorpusItem, ecc: QrEcc, extra: { minVersion?: number } = {}): string | null {
  const tag = `${item.cls}#${item.id} ecc=${ecc} len=${item.text.length}`;
  let o: OracleSymbol | null = null;
  let oracleErr = false;
  try { o = QRCode.create(item.text, { errorCorrectionLevel: ecc, ...(extra.minVersion ? { version: extra.minVersion } : {}) }); } catch { oracleErr = true; }
  let m: ReturnType<typeof encodeQr> | null = null;
  let ours: unknown = null;
  try { m = encodeQr(item.text, { ecc, compat: "qrcode", ...extra }); } catch (e) { ours = e; }
  if (oracleErr) return ours instanceof BarcodeError ? null : `${tag}: library throws, package returned a symbol`;
  if (ours) return `${tag}: package threw ${(ours as Error).message}, library did not`;
  if (m!.version !== o!.version) return `${tag}: version ${m!.version} vs ${o!.version}`;
  if (m!.mask !== o!.maskPattern) return `${tag}: mask ${m!.mask} vs ${o!.maskPattern}`;
  const oModes = o!.segments.map((s) => `${MODE_ID[s.mode.id]}:${s.getLength()}`).join(",");
  const mModes = m!.segments.map((s) => `${s.mode}:${s.length}`).join(",");
  if (oModes !== mModes) return `${tag}: segments ${mModes} vs ${oModes}`;
  if (m!.size !== o!.modules.size) return `${tag}: size`;
  for (let r = 0; r < m!.size; r++) for (let c = 0; c < m!.size; c++) if (m!.modules[r]![c] !== (o!.modules.get(r, c) === 1)) return `${tag}: module ${r},${c}`;
  return null;
}

jest.setTimeout(600000);
const corpus = buildCorpus();
/** Level M is what every product uses: the whole corpus. L, Q and H: items sized to that level, plus every fourth other item (runtime budget). */
const forLevel = (ecc: QrEcc): CorpusItem[] => corpus.filter((it) => (it.ecc ? it.ecc === ecc : ecc === "M" || it.id % 4 === 0));
const bad = (items: CorpusItem[], ecc: QrEcc): string[] => { const out: string[] = []; for (const it of items) { const d = diff(it, ecc); if (d) out.push(d); } return out; };

describe(`QR parity with qrcode ${libVersion}: compat "qrcode" equals create(string)`, () => {
  it("pins the library version the products declare (1.5.x)", () => { expect(libVersion).toMatch(/^1\.5\./); });

  it("the corpus covers every required text class", () => {
    const classes = new Set(corpus.map((c) => c.cls));
    for (const need of ["digits", "upper", "mixed-url", "url-tail-digits", "url-tail-letters", "pay-link", "arabic", "utf8", "boundary", "max", "fuzz", "empty", "lone-surrogate"]) expect(classes.has(need)).toBe(true);
    expect(corpus.length).toBeGreaterThan(2000);
  });

  it.each(ECCS)("the corpus matches the library symbol for symbol at level %s (modes, version, mask, every module)", (ecc) => {
    const failures = bad(forLevel(ecc), ecc);
    expect(failures.slice(0, 5)).toEqual([]);
    expect(failures.length).toBe(0);
  });

  it("the segmentation is really used: a digit string and an upper-case URL differ from the byte-only 0.1.0 output", () => {
    const digits = "0123456789".repeat(12);
    expect(encodeQr(digits, { compat: "qrcode" }).segments).toEqual([{ mode: "numeric", length: 120 }]);
    expect(encodeQr(digits).segments).toEqual([{ mode: "byte", length: 120 }]);
    expect(encodeQr(digits, { compat: "qrcode" }).version).toBeLessThan(encodeQr(digits).version);
    expect(encodeQr("HTTPS://KIORLY.EXAMPLE/PAY", { compat: "qrcode" }).segments.map((s) => s.mode)).toEqual(["alphanumeric"]);
  });

  it("with no level given the default is M, like the library default (what the products rely on)", () => {
    const out: string[] = [];
    for (const it of corpus.filter((c) => ["pay-link", "mixed-url", "digits", "upper", "url-tail-digits"].includes(c.cls)).slice(0, 60)) {
      const o = QRCode.create(it.text, {}), m = encodeQr(it.text, { compat: "qrcode" });
      let same = m.version === o.version && m.mask === o.maskPattern && m.ecc === "M";
      for (let r = 0; same && r < m.size; r++) for (let c = 0; same && c < m.size; c++) same = m.modules[r]![c] === (o.modules.get(r, c) === 1);
      if (!same) out.push(`${it.cls}#${it.id}`);
    }
    expect(out).toEqual([]);
  });

  it("a forced minimum version matches the library `version` option whenever the library accepts it", () => {
    const items = corpus.filter((c) => ["pay-link", "mixed-url", "digits", "upper"].includes(c.cls)).slice(0, 120);
    const out: string[] = [];
    for (const it of items) for (const v of [3, 10, 27]) { const d = diff(it, "M", { minVersion: v }); if (d && !/library throws|threw/.test(d)) out.push(`min${v} ${d}`); }
    expect(out.slice(0, 5)).toEqual([]);
  });

  it("empty text and an unpaired surrogate are refused like the library (INVALID_PAYLOAD), and one byte past version 40 is refused", () => {
    expect(() => QRCode.create("", { errorCorrectionLevel: "M" })).toThrow();
    expect(() => encodeQr("", { compat: "qrcode" })).toThrow(BarcodeError);
    expect(() => QRCode.create("a\ud800b", { errorCorrectionLevel: "M" })).toThrow();
    try { encodeQr("a\ud800b", { compat: "qrcode" }); throw new Error("no throw"); } catch (e) { expect((e as BarcodeError).code).toBe("INVALID_PAYLOAD"); }
    for (const ecc of ECCS) {
      expect(() => encodeQr("k".repeat(3000), { ecc, compat: "qrcode" })).toThrow(BarcodeError);
    }
  });

  it("option guard: unknown values and the byte plus compat clash are refused", () => {
    expect(() => encodeQr("a", { compat: "x" as "qrcode" })).toThrow(BarcodeError);
    expect(() => encodeQr("a", { segmentation: "x" as "auto" })).toThrow(BarcodeError);
    expect(() => encodeQr("a", { compat: "qrcode", segmentation: "byte" })).toThrow(BarcodeError);
  });

  it("segmentation \"auto\" alone gives the same symbol as compat for valid text and also accepts empty text", () => {
    for (const t of ["https://kiorly.example/l/abc123", "123456789012", "HTTPS://X.Y/Z", "مرحبا 123"]) expect(encodeQr(t, { segmentation: "auto" })).toEqual(encodeQr(t, { compat: "qrcode" }));
    expect(encodeQr("", { segmentation: "auto" }).version).toBe(1);
  });
});

describe("SVG output of compat \"qrcode\" is byte-identical to qrcode toString(svg) for every product configuration", () => {
  const svgOracle = (text: string, opts: Record<string, unknown>) => new Promise<string>((res, rej) => QRCode.toString(text, { type: "svg", ...opts }, (e, s) => (e ? rej(e) : res(s as unknown as string))));
  // Product configurations found in the repositories (read-only survey, 26 Dec 2026): level M with the library default margin 4 and the default colours
  // (clinic, pharmacy and lab `qr-svg.ts`, passport portal), level M with custom colours (`qrSvg(url, { color, background })`), plus L, Q and H and other margins
  // so every package option is covered. The PNG and data-URL users (web `QrImage`, margins 1 and 2) draw the same modules; only SVG is rendered by this package.
  const configs: Array<{ name: string; ecc: QrEcc; margin: number; color?: string; background?: string; width?: number }> = [
    { name: "M margin 4 default colours (clinic, pharmacy, lab, passport portal)", ecc: "M", margin: 4 },
    { name: "M margin 4 custom colours (provider link share card)", ecc: "M", margin: 4, color: "#1a2b3c", background: "#fafafa" },
    { name: "L margin 4", ecc: "L", margin: 4 },
    { name: "Q margin 4", ecc: "Q", margin: 4 },
    { name: "H margin 2 width 256", ecc: "H", margin: 2, width: 256 },
    { name: "M margin 1", ecc: "M", margin: 1 },
  ];
  const samples = corpus.filter((c) => ["pay-link", "mixed-url", "url-tail-digits", "url-tail-letters", "digits", "upper", "arabic"].includes(c.cls)).filter((_c, i) => i % 7 === 0).slice(0, 80);
  it.each(configs)("$name", async (cfg) => {
    const out: string[] = [];
    for (const it of samples) {
      const o = await svgOracle(it.text, { errorCorrectionLevel: cfg.ecc, margin: cfg.margin, ...(cfg.width ? { width: cfg.width } : {}), color: { dark: cfg.color ?? "#000000", light: cfg.background ?? "#ffffff" } });
      const ours = qrSvg(it.text, { ecc: cfg.ecc, margin: cfg.margin, compat: "qrcode", ...(cfg.width ? { width: cfg.width } : {}), ...(cfg.color ? { color: cfg.color } : {}), ...(cfg.background ? { background: cfg.background } : {}) });
      if (ours !== o) out.push(`${it.cls}#${it.id}`);
    }
    expect(out).toEqual([]);
  });
});
