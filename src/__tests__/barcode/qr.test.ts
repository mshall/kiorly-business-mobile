import { encodeQr, qrToSvg, qrSvg, svgToDataUri, BarcodeError, type QrEcc } from "../../../packages/barcode/src";
import { parseQrSvg } from "@/lib/qrImage";

// Oracle: the `qrcode` 1.5 package used by the existing copies. We compare module for module and SVG byte for byte.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const QRCode = require("qrcode") as { create(data: unknown, o: Record<string, unknown>): { version: number; maskPattern: number; modules: { size: number; get(r: number, c: number): number } }; toString(data: unknown, o: Record<string, unknown>, cb: (e: unknown, s: string) => void): void };

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getCapacity: capacity } = require("qrcode/lib/core/version") as { getCapacity(v: number, e: unknown, m: unknown): number };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ecclevel = require("qrcode/lib/core/error-correction-level") as { from(l: string): unknown };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Mode = (require("qrcode/lib/core/mode") as { BYTE: unknown });

const oracle = (text: string, ecc: QrEcc, version?: number) => QRCode.create([{ data: text, mode: "byte" }], { errorCorrectionLevel: ecc, ...(version ? { version } : {}) });
const sameModules = (text: string, ecc: QrEcc, version?: number) => {
  const o = oracle(text, ecc, version);
  const m = encodeQr(text, { ecc, minVersion: version });
  expect(m.version).toBe(o.version); expect(m.mask).toBe(o.maskPattern); expect(m.size).toBe(o.modules.size);
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.modules[r]![c] !== (o.modules.get(r, c) === 1)) throw new Error(`module mismatch ${ecc} v${m.version} at ${r},${c}`);
};
const svgOracle = (text: string, opts: Record<string, unknown>) => new Promise<string>((res, rej) => QRCode.toString([{ data: text, mode: "byte" }], { type: "svg", ...opts }, (e, s) => (e ? rej(e) : res(s))));

describe("QR encoder matches the qrcode library", () => {
  const cap = (v: number, ecc: QrEcc): number => capacity(v, ecclevel.from(ecc), Mode.BYTE);
  it.each(["L", "M", "Q", "H"] as QrEcc[])("every version 1..40 filled to capacity at level %s (forced version)", (ecc) => {
    for (let v = 1; v <= 40; v++) sameModules("k".repeat(cap(v, ecc)), ecc, v);
  });
  it.each(["L", "M", "Q", "H"] as QrEcc[])("auto-selected version one byte below, at and above each capacity boundary at level %s", (ecc) => {
    for (let v = 1; v <= 40; v++) {
      const n = cap(v, ecc);
      sameModules("a1".repeat(Math.ceil(n / 2)).slice(0, Math.max(1, n - 1)), ecc);
      if (v < 40) sameModules("a1".repeat(Math.ceil((n + 1) / 2)).slice(0, n + 1), ecc);
    }
  });
  it("one byte past version 40 is refused", () => { for (const ecc of ["L", "M", "Q", "H"] as QrEcc[]) expect(() => encodeQr("k".repeat(cap(40, ecc) + 1), { ecc })).toThrow(BarcodeError); });
  it("UTF-8 payloads (Arabic, accents, emoji) encode as bytes", () => {
    for (const t of ["مرحبا بالعالم", "café déjà vu", "🙂 ok", "a\u0000b"]) for (const ecc of ["L", "M", "Q", "H"] as QrEcc[]) sameModules(t, ecc);
  });
  it("SVG output is byte-identical to the previous qrSvg helper (M, margin 4, black on white) and with custom colours and size", async () => {
    for (const t of ["https://kiorly.example/l/abc", "x", "https://kiorly.example/passport/0123456789abcdef0123456789abcdef"]) {
      expect(qrSvg(t)).toBe(await svgOracle(t, { errorCorrectionLevel: "M", margin: 4, color: { dark: "#000000", light: "#ffffff" } }));
    }
    expect(qrSvg("https://kiorly.example/l/q", { ecc: "H", margin: 2, color: "#1a2b3c", background: "#fafafa", width: 256 }))
      .toBe(await svgOracle("https://kiorly.example/l/q", { errorCorrectionLevel: "H", margin: 2, width: 256, color: { dark: "#1a2b3c", light: "#fafafa" } }));
  });
  it("the existing Business parseQrSvg reads our SVG back to the same grid", () => {
    const qr = encodeQr("https://kiorly.example/l/roundtrip");
    const grid = parseQrSvg(qrToSvg(qr));
    expect(grid).not.toBeNull();
    expect(grid!.size).toBe(qr.size + 8);
    for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) expect(grid!.dark[r + 4]![c + 4]).toBe(qr.modules[r]![c]);
  });
});

describe("QR encoder guards", () => {
  it("rejects a payload that does not fit, without echoing it", () => {
    let err: unknown;
    try { encodeQr("SECRET".repeat(600), { ecc: "H" }); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(BarcodeError);
    expect((err as BarcodeError).code).toBe("PAYLOAD_TOO_LONG");
    expect(String((err as Error).message)).not.toContain("SECRET");
  });
  it("rejects bad options (colour injection, margin, ecc, version, width)", () => {
    const qr = encodeQr("a");
    expect(() => qrToSvg(qr, { color: '#000"/><script>' })).toThrow(BarcodeError);
    expect(() => qrToSvg(qr, { margin: -1 })).toThrow(BarcodeError);
    expect(() => qrToSvg(qr, { margin: 1.5 })).toThrow(BarcodeError);
    expect(() => qrToSvg(qr, { width: 0 })).toThrow(BarcodeError);
    expect(() => encodeQr("a", { ecc: "Z" as QrEcc })).toThrow(BarcodeError);
    expect(() => encodeQr("a", { minVersion: 41 })).toThrow(BarcodeError);
  });
  it("data URI wrapper", () => { expect(svgToDataUri("<svg/>")).toBe("data:image/svg+xml;utf8,%3Csvg%2F%3E"); });
});
