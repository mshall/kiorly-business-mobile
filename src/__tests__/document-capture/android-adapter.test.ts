import { CAPTURE_MODES, MODE_POLICIES, type CaptureMode, type CaptureRequest } from "../../../packages/document-capture/src";
import { AndroidMlkitAdapter, importMimeTypesFor, isPrivateTempUri } from "../../../packages/document-capture/adapters/android/src/adapter";
import { DEFAULT_SCANNER_MODE, declaredTransforms, scannerModeFor } from "../../../packages/document-capture/adapters/android/src/scanner-mode";
import type { KiorlyDocumentCaptureNative, NativeCaptureResult, NativeFile, NativeInstallProgress, NativeProbe } from "../../../packages/document-capture/adapters/android/src/native";

const GOOD: NativeProbe = { gmsBuild: true, apiLevel: 34, totalRamBytes: 4_000_000_000, lowRamDevice: false, playServices: "AVAILABLE", componentAvailable: "YES", moduleInstallSupported: true, hasCamera: true };
const RID = "req0123456789abcd";
const file = (n: number, over: Partial<NativeFile> = {}, rid = RID): NativeFile => ({ uri: `file:///data/user/0/app/cache/kiorly-document-capture/${rid}/page-00${n}.jpg`, mime: "image/jpeg", byteSize: 1000 * n, widthPx: 1200, heightPx: 1600, ...over });
const done = (n: number, extra: Partial<NativeCaptureResult> = {}): NativeCaptureResult => ({ status: "COMPLETED", pages: Array.from({ length: n }, (_, i) => file(i + 1)), ...extra });
const req = (mode: CaptureMode = "DOCUMENT_SCAN", over: Partial<CaptureRequest> = {}): CaptureRequest => ({ requestId: RID, mode, maxPages: 5, allowGalleryImport: true, locale: "en", ...over });

function makeNative(over: { probe?: Partial<NativeProbe>; scan?: NativeCaptureResult; raw?: NativeCaptureResult; imp?: NativeCaptureResult; perm?: { granted: boolean; canAskAgain: boolean }[]; install?: "COMPLETED" | "FAILED" | "ALREADY_INSTALLED" | "CANCELED" } = {}) {
  const listeners: ((e: NativeInstallProgress) => void)[] = [];
  const perms = [...(over.perm ?? [{ granted: true, canAskAgain: true }])];
  const n = {
    probe: jest.fn(async () => ({ ...GOOD, ...over.probe })),
    installComponent: jest.fn(async (rid: string) => { listeners.forEach((l) => l({ requestId: rid, state: "DOWNLOADING", bytesDownloaded: 50, totalBytes: 200 })); return { state: over.install ?? "COMPLETED" }; }),
    deferComponentInstall: jest.fn(async () => true),
    scan: jest.fn(async (_rid: string, ..._rest: unknown[]): Promise<NativeCaptureResult> => over.scan ?? done(2)),
    captureRaw: jest.fn(async () => over.raw ?? done(1)),
    importFiles: jest.fn(async () => over.imp ?? done(1)),
    cameraPermission: jest.fn(async () => perms[0]),
    requestCameraPermission: jest.fn(async () => perms[Math.min(1, perms.length - 1)]),
    release: jest.fn(async (_rid: string) => true),
    sweep: jest.fn(async () => 2),
    addListener: jest.fn((_e: string, l: (e: NativeInstallProgress) => void) => { listeners.push(l); return { remove: () => { listeners.splice(listeners.indexOf(l), 1); } }; }),
  };
  return n as typeof n & KiorlyDocumentCaptureNative;
}
const adapterWith = (native: ReturnType<typeof makeNative>, cfg: ConstructorParameters<typeof AndroidMlkitAdapter>[0] = {}) => {
  const loader = jest.fn(() => native);
  return { adapter: new AndroidMlkitAdapter({ nativeLoader: loader, clock: () => 1_000_000, ...cfg }), loader };
};
const DOC_MODES = CAPTURE_MODES.filter((m) => MODE_POLICIES[m].nativeScannerAllowed);

describe("lazy initialisation", () => {
  it("construction, release, sweep and releaseAll never touch the native module", async () => {
    const native = makeNative();
    const { adapter, loader } = adapterWith(native);
    await adapter.release(RID); await adapter.releaseAll(); expect(await adapter.sweepExpired()).toBe(0);
    expect(loader).not.toHaveBeenCalled();
    await adapter.detect();
    expect(loader).toHaveBeenCalledTimes(1);
  });
  it("a missing native module is UNAVAILABLE, not a crash", async () => {
    const adapter = new AndroidMlkitAdapter({ nativeLoader: () => { throw new Error("module not linked"); } });
    expect((await adapter.detect()).nativeScanner).toBe("UNAVAILABLE");
    const out = await adapter.scan(req());
    expect(out).toMatchObject({ status: "FAILED", error: { code: "SCANNER_UNAVAILABLE" } });
  });
});

describe("scanner modes and mode policy", () => {
  it("every document mode has a default scanner mode and no non-document mode has one", () => {
    for (const m of CAPTURE_MODES) expect(Boolean(DEFAULT_SCANNER_MODE[m])).toBe(MODE_POLICIES[m].nativeScannerAllowed);
  });
  it("stamp and signature bearing documents default to BASE, never FULL", () => {
    for (const m of ["ID_DOCUMENT", "PRESCRIPTION_SCAN", "INSURANCE_DOCUMENT", "CONSENT_DOCUMENT", "HISTORICAL_RECORD"] as const) expect(scannerModeFor(m)).toBe("BASE");
    for (const m of DOC_MODES) expect(scannerModeFor(m)).not.toBe("FULL");
  });
  it("an override can only be less invasive than the default", () => {
    expect(scannerModeFor("DOCUMENT_SCAN", "FULL")).toBe("BASE_WITH_FILTER");
    expect(scannerModeFor("DOCUMENT_SCAN", "BASE")).toBe("BASE");
    expect(scannerModeFor("ID_DOCUMENT", "BASE_WITH_FILTER")).toBe("BASE");
  });
  it("declared transforms grow with the mode and are all permitted for document modes", () => {
    expect(declaredTransforms("BASE", false)).toEqual(["CROP", "PERSPECTIVE_CORRECT", "ROTATE"]);
    expect(declaredTransforms("BASE_WITH_FILTER", false)).toContain("ENHANCE_CONTRAST");
    expect(declaredTransforms("FULL", true)).toEqual(expect.arrayContaining(["SHADOW_REMOVE", "PDF_ASSEMBLE"]));
  });
  it.each(CAPTURE_MODES.filter((m) => !MODE_POLICIES[m].nativeScannerAllowed))("%s never reaches the scanner (clinical originals refuse)", async (mode) => {
    const native = makeNative();
    const { adapter, loader } = adapterWith(native);
    const out = await adapter.scan(req(mode));
    expect(out.status).toBe("FAILED");
    if (out.status === "FAILED") expect(["SCANNER_NOT_ALLOWED_FOR_MODE", "CAPTURE_DELEGATED_TO_OWNER"]).toContain(out.error.code);
    expect(native.scan).not.toHaveBeenCalled();
    expect(loader).not.toHaveBeenCalled(); // refused before any native contact
  });
  it.each(DOC_MODES)("%s completes with the contract-allowed transformations", async (mode) => {
    const native = makeNative({ scan: done(2) });
    const { adapter } = adapterWith(native);
    const out = await adapter.scan(req(mode));
    expect(out.status).toBe("COMPLETED");
    expect(native.scan).toHaveBeenCalledWith(RID, 5, true, DEFAULT_SCANNER_MODE[mode], ["JPEG"]);
  });
});

describe("native scan result handling", () => {
  it("returns pages without touching the bytes: JPEG, no recompression, metadata honest about the scanner", async () => {
    const { adapter } = adapterWith(makeNative({ scan: done(3) }));
    const out = await adapter.scan(req("DOCUMENT_SCAN", { maxPages: 10 }));
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    expect(out.pages).toHaveLength(3);
    expect(out.pages[0]).toMatchObject({ mime: "image/jpeg", origin: "NATIVE_SCANNER", byteSize: 1000, widthPx: 1200, heightPx: 1600, file: { state: "CREATED", requestId: RID } });
    expect(out.pages[0].pageId).toBe(`${RID}-p1`);
    expect(out.metadata).toMatchObject({ adapterId: "android-mlkit", mode: "DOCUMENT_SCAN", pageCount: 3, compressionProfile: "NONE", onDevice: true, originalRetained: false, byteSizeBefore: 6000, byteSizeAfter: 6000 });
    expect(out.metadata.transforms.every((t) => t.by === "NATIVE_SCANNER")).toBe(true);
    expect(out.metadata.transforms.map((t) => t.op)).toEqual(["CROP", "PERSPECTIVE_CORRECT", "ROTATE", "ENHANCE_CONTRAST"]);
  });
  it("measures no quality: every page is UNSUPPORTED, never ACCEPTABLE", async () => {
    const { adapter } = adapterWith(makeNative());
    const out = await adapter.scan(req());
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    expect(out.quality.map((q) => q.state)).toEqual(["UNSUPPORTED", "UNSUPPORTED"]);
  });
  it("PDF output is an extra page (application/pdf) and records PDF_ASSEMBLE", async () => {
    const pdf: NativeFile = { uri: `file:///c/cache/kiorly-document-capture/${RID}/page-001.pdf`, mime: "application/pdf", byteSize: 9000 };
    const native = makeNative({ scan: done(2, { pdf }) });
    const { adapter } = adapterWith(native, { resultFormats: ["JPEG", "PDF"] });
    const out = await adapter.scan(req());
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    expect(native.scan).toHaveBeenCalledWith(RID, 5, true, "BASE_WITH_FILTER", ["JPEG", "PDF"]);
    expect(out.pages.map((p) => p.mime)).toEqual(["image/jpeg", "image/jpeg", "application/pdf"]);
    expect(out.metadata.pageCount).toBe(2);
    expect(out.metadata.transforms.map((t) => t.op)).toContain("PDF_ASSEMBLE");
  });
  it("passes the page limit (capped at 20) and the gallery option", async () => {
    const native = makeNative();
    const { adapter } = adapterWith(native, { galleryImport: true });
    await adapter.scan(req("DOCUMENT_SCAN", { maxPages: 99, allowGalleryImport: false }));
    expect(native.scan).toHaveBeenCalledWith(RID, 20, false, "BASE_WITH_FILTER", ["JPEG"]);
  });
  it("refuses an invalid page limit", async () => {
    const { adapter } = adapterWith(makeNative());
    expect(await adapter.scan(req("DOCUMENT_SCAN", { maxPages: 0 }))).toMatchObject({ status: "FAILED", error: { code: "INTERNAL" } });
  });
  it("more pages than the limit: PAGE_LIMIT_EXCEEDED and temp files released", async () => {
    const native = makeNative({ scan: done(4) });
    const { adapter } = adapterWith(native);
    expect(await adapter.scan(req("DOCUMENT_SCAN", { maxPages: 3 }))).toMatchObject({ status: "FAILED", error: { code: "PAGE_LIMIT_EXCEEDED" } });
    expect(native.release).toHaveBeenCalledWith(RID);
  });
  it.each([
    ["a content URI", "content://com.google.mlkit/page.jpg"],
    ["another request directory", `file:///c/cache/kiorly-document-capture/otherrequest0001/page-001.jpg`],
    ["shared storage", "file:///sdcard/DCIM/scan.jpg"],
    ["a traversal", `file:///c/cache/kiorly-document-capture/${RID}/../../x.jpg`],
  ])("refuses a file outside app-private temp storage (%s) and releases", async (_n, uri) => {
    const native = makeNative({ scan: { status: "COMPLETED", pages: [file(1, { uri })] } });
    const { adapter } = adapterWith(native);
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "INTERNAL" } });
    expect(native.release).toHaveBeenCalledWith(RID);
  });
  it("isPrivateTempUri is strict", () => {
    expect(isPrivateTempUri(file(1).uri, RID)).toBe(true);
    expect(isPrivateTempUri(file(1).uri, "different0000000")).toBe(false);
  });
  it("refuses an unexpected mime and an empty file", async () => {
    let { adapter } = adapterWith(makeNative({ scan: { status: "COMPLETED", pages: [file(1, { mime: "text/html" })] } }));
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "MIME_NOT_ALLOWED" } });
    ({ adapter } = adapterWith(makeNative({ scan: { status: "COMPLETED", pages: [file(1, { byteSize: 0 })] } })));
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "TEMP_FILE_MISSING" } });
  });
  it("no pages at all is an error, not a success", async () => {
    const { adapter } = adapterWith(makeNative({ scan: { status: "COMPLETED", pages: [] } }));
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "INTERNAL" } });
  });
});

describe("device and component availability at scan time", () => {
  it("below the RAM floor: DEVICE_UNSUPPORTED without opening the scanner", async () => {
    const native = makeNative({ probe: { totalRamBytes: 1_000_000_000 } });
    const { adapter } = adapterWith(native);
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "DEVICE_UNSUPPORTED" } });
    expect(native.scan).not.toHaveBeenCalled();
  });
  it("API 20: DEVICE_UNSUPPORTED", async () => {
    const { adapter } = adapterWith(makeNative({ probe: { apiLevel: 20 } }));
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "DEVICE_UNSUPPORTED" } });
  });
  it("borderline RAM is attempted and the vendor UNSUPPORTED answer maps to DEVICE_UNSUPPORTED", async () => {
    const native = makeNative({ probe: { totalRamBytes: 1_600_000_000 }, scan: { status: "FAILED", pages: [], errorCode: "UNSUPPORTED" } });
    const { adapter } = adapterWith(native);
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "DEVICE_UNSUPPORTED" } });
    expect(native.scan).toHaveBeenCalled();
    expect(native.release).toHaveBeenCalledWith(RID);
  });
  it("Play services missing: SCANNER_UNAVAILABLE", async () => {
    const { adapter } = adapterWith(makeNative({ probe: { playServices: "MISSING" } }));
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "SCANNER_UNAVAILABLE" } });
  });
  it("component missing, ASK (default): consent step signal, nothing downloaded", async () => {
    const native = makeNative({ probe: { componentAvailable: "NO" } });
    const { adapter } = adapterWith(native);
    const out = await adapter.scan(req());
    expect(out).toMatchObject({ status: "FAILED", error: { code: "SCANNER_COMPONENT_DOWNLOAD_REQUIRED", retryable: true } });
    expect(native.installComponent).not.toHaveBeenCalled();
    expect(native.scan).not.toHaveBeenCalled();
  });
  it("component missing, AUTO: downloads with progress and then scans", async () => {
    const native = makeNative({ probe: { componentAvailable: "NO" } });
    const { adapter } = adapterWith(native, { componentDownload: "AUTO" });
    const seen: unknown[] = [];
    adapter.onComponentState((s) => seen.push(s));
    expect((await adapter.scan(req())).status).toBe("COMPLETED");
    expect(seen).toEqual(expect.arrayContaining([{ state: "DOWNLOADING", percent: 25 }, { state: "COMPLETED" }]));
    expect(native.installComponent).toHaveBeenCalledWith(RID);
  });
  it("component missing, AUTO, offline: clear fallback signal and no scan", async () => {
    const native = makeNative({ probe: { componentAvailable: "NO" }, install: "FAILED" });
    const { adapter } = adapterWith(native, { componentDownload: "AUTO" });
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "SCANNER_COMPONENT_DOWNLOAD_REQUIRED" } });
    expect(native.scan).not.toHaveBeenCalled();
  });
  it("prepareScanner reports ok / offlineLikely and never throws; listeners that throw are ignored", async () => {
    let { adapter } = adapterWith(makeNative({ install: "ALREADY_INSTALLED" }));
    expect(await adapter.prepareScanner(RID)).toEqual({ ok: true, state: "ALREADY_INSTALLED" });
    const failing = makeNative({ install: "FAILED" });
    ({ adapter } = adapterWith(failing));
    adapter.onComponentState(() => { throw new Error("ui bug"); });
    expect(await adapter.prepareScanner(RID)).toEqual({ ok: false, state: "FAILED", offlineLikely: true });
    const thrower = makeNative(); thrower.installComponent.mockRejectedValueOnce(new Error("boom"));
    ({ adapter } = adapterWith(thrower));
    expect(await adapter.prepareScanner(RID)).toMatchObject({ ok: false, offlineLikely: true });
    ({ adapter } = adapterWith(makeNative()));
    expect(await adapter.prepareScanner(RID, AbortSignal.abort())).toMatchObject({ ok: false, state: "CANCELED" });
  });
  it("a network failure inside the scanner flow is the same download-required fallback signal", async () => {
    const { adapter } = adapterWith(makeNative({ scan: { status: "FAILED", pages: [], errorCode: "NETWORK" } }));
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "SCANNER_COMPONENT_DOWNLOAD_REQUIRED" } });
  });
  it("prefetch (deferred install) is explicit and best effort", async () => {
    const native = makeNative(); native.deferComponentInstall.mockRejectedValueOnce(new Error("x"));
    const { adapter } = adapterWith(native);
    expect(await adapter.prefetchScanner()).toBe(false);
    expect(await adapter.prefetchScanner()).toBe(true);
  });
});

describe("cancellation", () => {
  it("user cancel in the scanner: CANCELLED and temp files released", async () => {
    const native = makeNative({ scan: { status: "CANCELLED", pages: [] } });
    const { adapter } = adapterWith(native);
    expect(await adapter.scan(req())).toEqual({ status: "CANCELLED" });
    expect(native.release).toHaveBeenCalledWith(RID);
  });
  it("aborted before start: no native contact", async () => {
    const native = makeNative(); const { adapter, loader } = adapterWith(native);
    expect(await adapter.scan(req(), AbortSignal.abort())).toEqual({ status: "CANCELLED" });
    expect(loader).not.toHaveBeenCalled();
  });
  it("aborted while the scanner was open: result discarded and released", async () => {
    const ac = new AbortController();
    const native = makeNative(); native.scan.mockImplementationOnce(async () => { ac.abort(); return done(1); });
    const { adapter } = adapterWith(native);
    expect(await adapter.scan(req(), ac.signal)).toEqual({ status: "CANCELLED" });
    expect(native.release).toHaveBeenCalledWith(RID);
  });
  it("a native exception becomes a FAILED outcome with a code only (no message from the bridge leaks)", async () => {
    const native = makeNative(); native.scan.mockRejectedValueOnce(new Error("secret patient name in message"));
    const { adapter } = adapterWith(native);
    const out = await adapter.scan(req());
    expect(out).toMatchObject({ status: "FAILED", error: { code: "INTERNAL", message: "INTERNAL" } });
    expect(native.release).toHaveBeenCalledWith(RID);
  });
});

describe("raw camera and import (no scanner, no transformation)", () => {
  it("raw capture with permission granted keeps the original bytes: no transforms, originalRetained", async () => {
    const native = makeNative({ raw: done(1) });
    const { adapter } = adapterWith(native);
    const out = await adapter.captureRaw(req("CLINICAL_ORIGINAL"));
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    expect(out.metadata).toMatchObject({ transforms: [], originalRetained: true, compressionProfile: "NONE" });
    expect(out.pages[0].origin).toBe("RAW_CAMERA");
  });
  it("permission: denied (can ask again) vs blocked, with a single request", async () => {
    let native = makeNative({ perm: [{ granted: false, canAskAgain: true }, { granted: false, canAskAgain: true }] });
    let { adapter } = adapterWith(native);
    expect(await adapter.captureRaw(req("CLINICAL_ORIGINAL"))).toMatchObject({ status: "FAILED", error: { code: "PERMISSION_DENIED", retryable: true } });
    expect(native.requestCameraPermission).toHaveBeenCalledTimes(1);
    native = makeNative({ perm: [{ granted: false, canAskAgain: false }, { granted: false, canAskAgain: false }] });
    ({ adapter } = adapterWith(native));
    expect(await adapter.captureRaw(req("CLINICAL_ORIGINAL"))).toMatchObject({ status: "FAILED", error: { code: "PERMISSION_BLOCKED" } });
    expect(native.captureRaw).not.toHaveBeenCalled();
  });
  it("granted after the request proceeds", async () => {
    const native = makeNative({ perm: [{ granted: false, canAskAgain: true }, { granted: true, canAskAgain: true }] });
    const { adapter } = adapterWith(native);
    expect((await adapter.captureRaw(req("CLINICAL_ORIGINAL"))).status).toBe("COMPLETED");
  });
  it.each(CAPTURE_MODES.filter((m) => !MODE_POLICIES[m].rawCameraAllowed || MODE_POLICIES[m].captureDelegatedToOwner))("%s refuses the raw camera", async (mode) => {
    const native = makeNative(); const { adapter } = adapterWith(native);
    expect((await adapter.captureRaw(req(mode))).status).toBe("FAILED");
    expect(native.captureRaw).not.toHaveBeenCalled();
  });
  it("import: documents get images and PDF, DICOM originals get DICOM only", async () => {
    expect(importMimeTypesFor("DOCUMENT_SCAN")).toEqual(["image/jpeg", "image/png", "application/pdf"]);
    expect(importMimeTypesFor("DICOM_ORIGINAL")).toEqual(["application/dicom", "application/octet-stream"]);
    const native = makeNative({ imp: { status: "COMPLETED", pages: [file(1, { mime: "application/dicom" })] } });
    const { adapter } = adapterWith(native);
    const out = await adapter.importFiles(req("DICOM_ORIGINAL"));
    expect(native.importFiles).toHaveBeenCalledWith(RID, 5, ["application/dicom", "application/octet-stream"]);
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    expect(out.metadata).toMatchObject({ transforms: [], originalRetained: true });
    expect(out.pages[0]).toMatchObject({ origin: "IMPORT", mime: "application/dicom" });
  });
  it("import is refused for modes that do not allow it", async () => {
    const native = makeNative(); const { adapter } = adapterWith(native);
    expect((await adapter.importFiles(req("CALIBRATED_3D_CAPTURE"))).status).toBe("FAILED");
    expect(native.importFiles).not.toHaveBeenCalled();
  });
  it("import more files than the limit is refused natively and mapped", async () => {
    const { adapter } = adapterWith(makeNative({ imp: { status: "FAILED", pages: [], errorCode: "PAGE_LIMIT_EXCEEDED" } }));
    expect(await adapter.importFiles(req("DOCUMENT_SCAN"))).toMatchObject({ status: "FAILED", error: { code: "PAGE_LIMIT_EXCEEDED" } });
  });
  it("storage full maps to the retryable STORAGE_FULL", async () => {
    const { adapter } = adapterWith(makeNative({ scan: { status: "FAILED", pages: [], errorCode: "STORAGE_FULL" } }));
    expect(await adapter.scan(req())).toMatchObject({ status: "FAILED", error: { code: "STORAGE_FULL", retryable: true } });
  });
});

describe("temp-file cleanup hooks", () => {
  it("release is idempotent and swallows native errors; releaseAll releases every started request", async () => {
    const native = makeNative(); native.release.mockRejectedValueOnce(new Error("gone"));
    native.scan.mockImplementation(async (rid: string) => ({ status: "COMPLETED", pages: [file(1, {}, rid)] } as NativeCaptureResult));
    const { adapter } = adapterWith(native);
    expect((await adapter.scan(req("DOCUMENT_SCAN", { requestId: "aaaaaaaaaaaaaaaa" }))).status).toBe("COMPLETED");
    expect((await adapter.scan(req("DOCUMENT_SCAN", { requestId: "bbbbbbbbbbbbbbbb" }))).status).toBe("COMPLETED");
    native.release.mockClear();
    await expect(adapter.release("aaaaaaaaaaaaaaaa")).resolves.toBeUndefined();
    await adapter.releaseAll();
    expect(native.release.mock.calls.map((c) => c[0])).toEqual(["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"]);
  });
  it("sweepExpired asks the native side to delete requests older than 15 minutes", async () => {
    const native = makeNative(); const { adapter } = adapterWith(native);
    await adapter.detect();
    expect(await adapter.sweepExpired()).toBe(2);
    expect(native.sweep).toHaveBeenCalledWith(15 * 60 * 1000);
  });
});

describe("privacy", () => {
  it("no document path, uri or file name reaches an error message", async () => {
    const native = makeNative({ scan: { status: "COMPLETED", pages: [file(1, { uri: "content://x/patient-john-doe.jpg" })] } });
    const { adapter } = adapterWith(native);
    const out = await adapter.scan(req());
    expect(JSON.stringify(out)).not.toMatch(/patient|john|content:/i);
  });
});
