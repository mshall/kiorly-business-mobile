import {
  HARD_FLOOR_RAM_BYTES, MIN_API_LEVEL, MIN_RAM_BYTES, capabilitiesOf, percentOf, readinessOf,
} from "../../../packages/document-capture/adapters/android/src/availability";
import type { NativeProbe } from "../../../packages/document-capture/adapters/android/src/native";

const ok: NativeProbe = { gmsBuild: true, apiLevel: 34, totalRamBytes: 4_000_000_000, lowRamDevice: false, playServices: "AVAILABLE", componentAvailable: "YES", moduleInstallSupported: true, hasCamera: true };
const probe = (o: Partial<NativeProbe>): NativeProbe => ({ ...ok, ...o });
const caps = (p: NativeProbe | null, deviceVerified = false) => capabilitiesOf(p, { deviceVerified, galleryImport: true });

describe("android availability (mocked probe, no device)", () => {
  it("uses the vendor numbers: API 21 and 1.7 GB RAM", () => {
    expect(MIN_API_LEVEL).toBe(21);
    expect(MIN_RAM_BYTES).toBe(1_700_000_000);
    expect(HARD_FLOOR_RAM_BYTES).toBeLessThan(MIN_RAM_BYTES);
  });

  it("a healthy device is READY", () => { expect(readinessOf(ok)).toEqual({ kind: "READY" }); });

  it.each([
    ["not a Google build", { gmsBuild: false }, "NOT_IMPLEMENTED"],
    ["API 20", { apiLevel: 20 }, "OS_TOO_OLD"],
    ["1.2 GB RAM", { totalRamBytes: 1_200_000_000 }, "LOW_MEMORY"],
    ["Play services missing", { playServices: "MISSING" }, "COMPONENT_MISSING"],
    ["Play services disabled", { playServices: "DISABLED" }, "COMPONENT_MISSING"],
    ["Play services update required", { playServices: "UPDATE_REQUIRED" }, "COMPONENT_MISSING"],
    ["Play services updating", { playServices: "UPDATING" }, "COMPONENT_MISSING"],
    ["no camera", { hasCamera: false }, "NO_CAMERA"],
  ] as const)("%s is UNAVAILABLE with a reason", (_n, over, reason) => {
    expect(readinessOf(probe(over))).toEqual({ kind: "UNAVAILABLE", reason });
    expect(caps(probe(over), true).nativeScanner).toBe("UNAVAILABLE");
    expect(caps(probe(over), true).unavailableReason).toBe(reason);
  });

  it("API 21 is the first accepted level", () => { expect(readinessOf(probe({ apiLevel: 21, componentAvailable: "UNKNOWN" })).kind).toBe("COMPONENT_UNKNOWN"); });

  it("RAM between the hard floor and 1.7 GB is borderline: attempted, native UNSUPPORTED decides", () => {
    expect(readinessOf(probe({ totalRamBytes: 1_600_000_000 }))).toEqual({ kind: "BORDERLINE_RAM" });
    expect(readinessOf(probe({ totalRamBytes: HARD_FLOOR_RAM_BYTES }))).toEqual({ kind: "BORDERLINE_RAM" });
    expect(readinessOf(probe({ totalRamBytes: HARD_FLOOR_RAM_BYTES - 1 })).kind).toBe("UNAVAILABLE");
    expect(readinessOf(probe({ totalRamBytes: MIN_RAM_BYTES })).kind).toBe("READY");
  });

  it("unknown RAM does not block (the vendor check is the authority)", () => { expect(readinessOf(probe({ totalRamBytes: 0 })).kind).toBe("READY"); });

  it("missing first-use component is NEEDS_DOWNLOAD", () => { expect(readinessOf(probe({ componentAvailable: "NO" }))).toEqual({ kind: "NEEDS_DOWNLOAD" }); });

  it("platform support is never claimed without device evidence: a positive answer is UNVERIFIED until deviceVerified", () => {
    expect(caps(ok).nativeScanner).toBe("UNVERIFIED");
    expect(caps(probe({ componentAvailable: "NO" })).nativeScanner).toBe("UNVERIFIED");
    expect(caps(ok, true).nativeScanner).toBe("AVAILABLE");
    expect(caps(probe({ componentAvailable: "NO" }), true).nativeScanner).toBe("REQUIRES_COMPONENT_DOWNLOAD");
    expect(caps(probe({ componentAvailable: "UNKNOWN" }), true).nativeScanner).toBe("UNVERIFIED");
    expect(caps(probe({ totalRamBytes: 1_600_000_000 }), true).nativeScanner).toBe("UNVERIFIED");
  });

  it("a failed probe (module missing) is UNAVAILABLE/NOT_IMPLEMENTED with import still offered", () => {
    const c = caps(null, true);
    expect(c).toMatchObject({ nativeScanner: "UNAVAILABLE", unavailableReason: "NOT_IMPLEMENTED", rawCamera: false, importFile: true, onDeviceProcessing: true });
  });

  it("capabilities describe a multi-page, on-device adapter that may need a first-use download", () => {
    expect(caps(ok, true)).toMatchObject({ adapterId: "android-mlkit", multiPage: true, maxPages: 20, pdfOutput: true, onDeviceProcessing: true, needsNetworkForFirstUse: true, rawCamera: true, importFile: true });
  });

  it("an unavailable scanner still lets the runtime fall back to camera and import", () => {
    const c = caps(probe({ totalRamBytes: 1_000_000_000 }), true);
    expect(c.rawCamera).toBe(true);
    expect(c.importFile).toBe(true);
  });

  it("download percent is clamped and undefined without a total", () => {
    expect(percentOf(50, 200)).toBe(25);
    expect(percentOf(300, 200)).toBe(100);
    expect(percentOf(0, 0)).toBeUndefined();
    expect(percentOf(undefined, 100)).toBeUndefined();
    expect(percentOf(-1, 100)).toBeUndefined();
  });
});
