import {
  shouldAccept, createScanDebouncer, createScanSession, BarcodeError, isBarcodeEnabled, BARCODE_FLAG_KEY,
  BARCODE_LOCALES, BARCODE_STRING_KEYS, BARCODE_STRINGS, barcodeLabel, normaliseLocale, isRtl, BARCODE_VERSION,
  type ScannerPort, type RawScan,
} from "../../../packages/barcode/src";
import { shouldAccept as appShouldAccept } from "@/components/scanner";

class FakePort implements ScannerPort {
  starts = 0; stops = 0; emit: (s: RawScan) => void = () => {};
  async start(cb: (s: RawScan) => void) { this.starts++; this.emit = cb; }
  async stop() { this.stops++; }
}

describe("debounce", () => {
  it("shouldAccept equals the Business scanner rule", () => {
    const cases: [string, { code: string; at: number } | null, number][] = [["a", null, 0], ["a", { code: "a", at: 0 }, 500], ["a", { code: "a", at: 0 }, 1500], ["a", { code: "a", at: 0 }, 1501], ["a", { code: "a", at: 0 }, 2000], ["b", { code: "a", at: 0 }, 100]];
    for (const [c, l, n] of cases) expect(shouldAccept(c, l, n)).toBe(appShouldAccept(c, l, n));
    expect(shouldAccept("a", { code: "a", at: 0 }, 500)).toBe(false);
  });
  it("debouncer uses the injected clock, ignores empty codes, window is configurable", () => {
    let t = 0;
    const d = createScanDebouncer({ windowMs: 1000, now: () => t });
    expect(d.accept("a")).toBe(true);
    t = 500; expect(d.accept(" a ")).toBe(false);
    t = 600; expect(d.accept("b")).toBe(true);
    t = 700; expect(d.accept("a")).toBe(true);
    expect(d.accept("   ")).toBe(false);
    d.reset(); expect(d.accept("a")).toBe(true);
    expect(() => createScanDebouncer({ windowMs: -1 })).toThrow(BarcodeError);
  });
});

describe("scan session over a fake port", () => {
  it("initialises the native port lazily, once, and debounces frames", async () => {
    const port = new FakePort(); const factory = jest.fn(async () => port); const seen: string[] = [];
    let t = 0;
    const s = createScanSession({ factory, onScan: (c) => { seen.push(c.kind + ":" + c.code); }, debouncer: createScanDebouncer({ now: () => t }) });
    expect(factory).not.toHaveBeenCalled();
    await s.start();
    expect(factory).toHaveBeenCalledTimes(1); expect(s.active).toBe(true);
    port.emit({ data: "MRN-1" }); port.emit({ data: "MRN-1" }); port.emit({ data: "  " }); port.emit({ data: "4006381333931", symbology: "ean13" });
    expect(seen).toEqual(["PATIENT_REF:MRN-1", "GTIN:4006381333931"]);
    await s.stop(); expect(port.stops).toBe(1); expect(s.active).toBe(false);
    port.emit({ data: "late" }); expect(seen).toHaveLength(2);
    await s.start(); expect(factory).toHaveBeenCalledTimes(1); expect(port.starts).toBe(2);
  });
  it("kill switch blocks start without touching the native port", async () => {
    const factory = jest.fn(async () => new FakePort());
    const s = createScanSession({ factory, onScan: () => {}, enabled: () => false });
    await expect(s.start()).rejects.toMatchObject({ code: "DISABLED" });
    expect(factory).not.toHaveBeenCalled();
  });
  it("maps native failures to UNAVAILABLE and handler failures to onError without the payload", async () => {
    const bad = createScanSession({ factory: async () => { throw new Error("boom SECRET-PAYLOAD"); }, onScan: () => {} });
    const err = await bad.start().catch((e) => e);
    expect(err).toBeInstanceOf(BarcodeError); expect(err.code).toBe("UNAVAILABLE"); expect(String(err.message)).not.toContain("SECRET");
    const port = new FakePort(); const codes: string[] = [];
    const s = createScanSession({ factory: async () => port, onScan: () => { throw new Error("x"); }, onError: (c) => codes.push(c) });
    await s.start(); port.emit({ data: "ABC" });
    expect(codes).toEqual(["PORT_FAILED"]);
    const a = createScanSession({ factory: async () => port, onScan: async () => { throw new Error("y"); }, onError: (c) => codes.push(c) });
    await a.start(); port.emit({ data: "ABD" }); await Promise.resolve(); await Promise.resolve();
    expect(codes).toEqual(["PORT_FAILED", "PORT_FAILED"]);
  });
  it("guards double start and stop when idle", async () => {
    const s = createScanSession({ factory: async () => new FakePort(), onScan: () => {} });
    await expect(s.stop()).rejects.toMatchObject({ code: "NOT_ACTIVE" });
    await s.start();
    await expect(s.start()).rejects.toMatchObject({ code: "ALREADY_ACTIVE" });
  });
});

describe("kill switch flag and labels", () => {
  it("default ON; only an explicit false turns it off", () => {
    expect(BARCODE_FLAG_KEY).toBe("kuxf.barcode");
    expect(isBarcodeEnabled(undefined)).toBe(true);
    expect(isBarcodeEnabled({})).toBe(true);
    expect(isBarcodeEnabled({ "kuxf.barcode": true })).toBe(true);
    expect(isBarcodeEnabled({ "kuxf.barcode": false })).toBe(false);
    expect(isBarcodeEnabled({ isEnabled: (k: string) => k !== "kuxf.barcode" })).toBe(false);
    expect(isBarcodeEnabled({ isEnabled: () => true })).toBe(true);
  });
  it("every key has a non-empty string in ar, en, fr and es; Arabic is RTL; locales normalise", () => {
    expect(BARCODE_LOCALES).toEqual(["ar", "en", "fr", "es"]);
    for (const l of BARCODE_LOCALES) {
      expect(Object.keys(BARCODE_STRINGS[l]).sort()).toEqual([...BARCODE_STRING_KEYS].sort());
      for (const k of BARCODE_STRING_KEYS) expect(BARCODE_STRINGS[l][k].trim().length).toBeGreaterThan(0);
    }
    for (const k of BARCODE_STRING_KEYS) expect(BARCODE_STRINGS.ar[k]).not.toBe(BARCODE_STRINGS.en[k]);
    expect(isRtl("ar-EG")).toBe(true); expect(isRtl("fr")).toBe(false);
    expect(normaliseLocale("fr_CA")).toBe("fr"); expect(normaliseLocale("de")).toBe("en");
    expect(barcodeLabel("es-MX", "barcode.close")).toBe("Cerrar");
    expect(BARCODE_VERSION).toBe("0.1.0");
  });
});
