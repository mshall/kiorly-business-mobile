import {
  CAPTURE_MODES, MODE_POLICIES, AdapterRegistry, CaptureError, SDK_VERSION, sanitiseProcessingMetadata,
  type CaptureMode, type CaptureRequest, type CaptureErrorCode, type CaptureOutcome,
} from "../../../packages/document-capture/src";
import {
  createIosVisionKitAdapter, iosVisionKitEntry, IOS_MANIFEST, IOS_NATIVE_TRANSFORMS, loadExpoNativeModule,
  type KiorlyDocumentScannerNative, type NativeCapability, type NativeScanPage, type NativeScanResult,
} from "../../../packages/document-capture/adapters/ios/src";

const H = (n: number) => n.toString(16).padStart(32, "0");
const page = (n: number, over: Partial<NativeScanPage> = {}): NativeScanPage => ({
  handle: H(n), uri: `file:///var/mobile/Containers/Data/Application/X/tmp/kiorly-document-capture/req-0001-abcd/${H(n)}.jpg`, mime: "image/jpeg", byteSize: 1000 + n, widthPx: 1700, heightPx: 2200, exifOrientation: 1, ...over,
});
const SUPPORTED: NativeCapability = { supported: true, osMajor: 18, cameraPermission: "AUTHORIZED" };

function bridge(over: Partial<KiorlyDocumentScannerNative> = {}) {
  const calls: string[] = [];
  const b: KiorlyDocumentScannerNative = {
    getCapability: jest.fn(async () => { calls.push("getCapability"); return SUPPORTED; }),
    scan: jest.fn(async (): Promise<NativeScanResult> => { calls.push("scan"); return { status: "COMPLETED", pages: [page(1), page(2), page(3)], durationMs: 4200 }; }),
    cancel: jest.fn(async () => { calls.push("cancel"); }),
    release: jest.fn(async () => { calls.push("release"); }),
    discardPage: jest.fn(async () => { calls.push("discardPage"); }),
    purgeStale: jest.fn(async () => { calls.push("purgeStale"); return 0; }),
    ...over,
  };
  return { b, calls };
}
const mk = (b: KiorlyDocumentScannerNative, o = {}) => createIosVisionKitAdapter({ loadNative: () => b, now: () => 1_700_000_000_000, ...o });
const req = (over: Partial<CaptureRequest> = {}): CaptureRequest => ({ requestId: "req-0001-abcd", mode: "DOCUMENT_SCAN", maxPages: 10, allowGalleryImport: false, locale: "en", ...over });
const failedCode = (o: CaptureOutcome): CaptureErrorCode => { if (o.status !== "FAILED") throw new Error(`expected FAILED, got ${o.status}`); return o.error.code; };

describe("manifest and lazy loading", () => {
  it("is the apple vendor adapter, only for the app-store flavour", () => {
    expect(IOS_MANIFEST).toMatchObject({ id: "ios-visionkit", platform: "ios", vendor: "apple", allowedFlavors: ["app-store"], minOsVersion: "13.0" });
    const ok = new AdapterRegistry("app-store");
    expect(() => ok.register(iosVisionKitEntry())).not.toThrow();
    for (const flavor of ["play-gms", "huawei-appgallery", "harmony", "web"] as const) {
      expect(() => new AdapterRegistry(flavor).register(iosVisionKitEntry())).toThrow(CaptureError);
    }
  });

  it("does not look up the native module when the adapter is created, registered or loaded", async () => {
    const loadNative = jest.fn(() => bridge().b);
    const reg = new AdapterRegistry("app-store");
    reg.register(iosVisionKitEntry({ loadNative }));
    expect(loadNative).not.toHaveBeenCalled();
    expect(reg.loadedIds()).toEqual([]);
    const a = await reg.load("ios-visionkit");
    expect(loadNative).not.toHaveBeenCalled(); // loading the adapter is not loading the native module
    expect(await reg.load("ios-visionkit")).toBe(a); // one load, shared
    await a.detect();
    await a.detect();
    expect(loadNative).toHaveBeenCalledTimes(1); // first use only, once
  });

  it("importing the registry entry does not evaluate the adapter module; registering and loading do so on demand only", () => {
    let evaluated = 0;
    jest.isolateModules(() => {
      jest.doMock("../../../packages/document-capture/adapters/ios/src/adapter", () => { evaluated += 1; return jest.requireActual("../../../packages/document-capture/adapters/ios/src/adapter"); });
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { iosVisionKitEntry: entry } = require("../../../packages/document-capture/adapters/ios/src/entry") as typeof import("../../../packages/document-capture/adapters/ios/src/entry");
      expect(evaluated).toBe(0);
      const e = entry({ loadNative: () => bridge().b });
      expect(evaluated).toBe(0);
      void e.load().then(() => undefined);
      expect(evaluated).toBe(1);
    });
    jest.dontMock("../../../packages/document-capture/adapters/ios/src/adapter");
  });

  it("purges stale request folders once when the native module is first used, never blocking a scan", async () => {
    const { b } = bridge({ purgeStale: jest.fn(async () => { throw new Error("/private/var/secret/path"); }) });
    const a = mk(b);
    const out = await a.scan(req());
    expect(out.status).toBe("COMPLETED");
    expect(b.purgeStale).toHaveBeenCalledTimes(1);
    expect(b.purgeStale).toHaveBeenCalledWith(15 * 60 * 1000);
  });
});

describe("capability detection", () => {
  it("reports AVAILABLE only when the device itself says VisionKit is supported", async () => {
    const c = await mk(bridge().b).detect();
    expect(c).toMatchObject({ adapterId: "ios-visionkit", nativeScanner: "AVAILABLE", multiPage: true, onDeviceProcessing: true, needsNetworkForFirstUse: false });
    expect(c.unavailableReason).toBeUndefined();
    // No native page cap, no raw camera, no import, no PDF: nothing is claimed that the adapter does not do.
    expect(c.maxPages).toBeUndefined();
    expect([c.rawCamera, c.galleryImport, c.importFile, c.pdfOutput]).toEqual([false, false, false, false]);
  });

  it.each([
    ["SIMULATOR", "SIMULATOR"],
    ["OS_TOO_OLD", "OS_TOO_OLD"],
    ["NO_CAMERA", "NO_CAMERA"],
  ] as const)("maps %s to an unavailable scanner with that reason", async (reason, expected) => {
    const { b } = bridge({ getCapability: jest.fn(async () => ({ supported: false, reason, osMajor: 12, cameraPermission: "NOT_DETERMINED" as const })) });
    const c = await mk(b).detect();
    expect(c.nativeScanner).toBe("UNAVAILABLE");
    expect(c.unavailableReason).toBe(expected);
    expect(c.multiPage).toBe(false);
  });

  it("an unsupported answer without a reason is NO_CAMERA, never AVAILABLE", async () => {
    const { b } = bridge({ getCapability: jest.fn(async () => ({ supported: false, osMajor: 18, cameraPermission: "AUTHORIZED" as const })) });
    expect((await mk(b).detect()).nativeScanner).toBe("UNAVAILABLE");
  });

  it("a binary without the native module is COMPONENT_MISSING (Android, web, Expo Go, old dev client)", async () => {
    const a = createIosVisionKitAdapter({ loadNative: () => { throw new Error("Cannot find native module"); } });
    const c = await a.detect();
    expect(c).toMatchObject({ nativeScanner: "UNAVAILABLE", unavailableReason: "COMPONENT_MISSING", multiPage: false });
    expect(failedCode(await a.scan(req()))).toBe("SCANNER_UNAVAILABLE");
  });

  it("the default loader finds no module in the jest runtime and the adapter degrades instead of throwing", async () => {
    expect(() => loadExpoNativeModule()).toThrow();
    const a = createIosVisionKitAdapter();
    expect((await a.detect()).nativeScanner).toBe("UNAVAILABLE");
    expect(await a.permissionStatus()).toBe("UNKNOWN");
  });

  it("a bridge that rejects getCapability is treated as missing, not as supported", async () => {
    const { b } = bridge({ getCapability: jest.fn(async () => { throw new Error("boom"); }) });
    expect((await mk(b).detect()).nativeScanner).toBe("UNAVAILABLE");
  });
});

describe("scan: pages, multi-page, metadata", () => {
  it("returns every page in order with app-private file references and sizes", async () => {
    const { b } = bridge();
    const out = await mk(b).scan(req());
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    expect(b.scan).toHaveBeenCalledWith("req-0001-abcd", "DOCUMENT_SCAN", 10, "jpeg");
    expect(out.pages.map((p) => p.pageId)).toEqual([H(1), H(2), H(3)]);
    for (const p of out.pages) {
      expect(p).toMatchObject({ origin: "NATIVE_SCANNER", mime: "image/jpeg", widthPx: 1700, heightPx: 2200 });
      expect(p.file).toMatchObject({ handle: p.pageId, requestId: "req-0001-abcd", state: "CREATED", createdAtMs: 1_700_000_000_000 });
      expect(p.file.uri.startsWith("file://")).toBe(true);
      expect(p.file.uri).toContain("/tmp/kiorly-document-capture/"); // temp area, never the gallery
    }
    expect(out.quality).toEqual([]); // measured by the shared SDK, not by this adapter
  });

  it("states honestly what the scanner may have done and adds nothing of its own", async () => {
    const out = await mk(bridge().b).scan(req());
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    const m = out.metadata;
    expect(m).toMatchObject({ sdkVersion: SDK_VERSION, adapterId: "ios-visionkit", mode: "DOCUMENT_SCAN", pageCount: 3, onDevice: true, compressionProfile: "NONE", originalRetained: false });
    expect(m.transforms.every((t) => t.by === "NATIVE_SCANNER")).toBe(true); // no SDK_OPTIMISER, no SDK_PDF
    expect(m.transforms.map((t) => t.op).sort()).toEqual(["CROP", "ENHANCE_CONTRAST", "FORMAT_CONVERT", "PERSPECTIVE_CORRECT", "RECOMPRESS"]);
    expect(m.transforms.some((t) => ["RESIZE", "BINARISE", "DENOISE", "DEWARP", "SHADOW_REMOVE", "REDACT", "METADATA_STRIP", "PDF_ASSEMBLE"].includes(t.op))).toBe(false);
    expect(m.byteSizeBefore).toBe(m.byteSizeAfter);
    expect(m.byteSizeAfter).toBe(1001 + 1002 + 1003);
    expect(m.durationMs).toBe(4200);
    expect(IOS_NATIVE_TRANSFORMS).toHaveLength(5);
    expect(sanitiseProcessingMetadata(m)).toEqual(m); // nothing outside the allowed field set
  });

  it("keeps the EXIF orientation of each page for the viewer, outside the contract types", async () => {
    const { b } = bridge({ scan: jest.fn(async (): Promise<NativeScanResult> => ({ status: "COMPLETED", pages: [page(1, { exifOrientation: 6 }), page(2, { exifOrientation: 1 })], durationMs: 10 })) });
    const a = mk(b);
    await a.scan(req());
    expect(a.pageDetails(H(1))).toEqual({ requestId: "req-0001-abcd", exifOrientation: 6 });
    expect(a.pageDetails(H(2))?.exifOrientation).toBe(1);
    await a.release("req-0001-abcd");
    expect(a.pageDetails(H(1))).toBeUndefined();
  });

  it("passes the png choice to native for a lossless serialisation", async () => {
    const { b } = bridge();
    await mk(b, { pageFormat: "png" }).scan(req());
    expect(b.scan).toHaveBeenCalledWith("req-0001-abcd", "DOCUMENT_SCAN", 10, "png");
  });

  it("a single page is a valid multi-page result", async () => {
    const { b } = bridge({ scan: jest.fn(async (): Promise<NativeScanResult> => ({ status: "COMPLETED", pages: [page(1)], durationMs: 5 })) });
    const out = await mk(b).scan(req({ maxPages: 1 }));
    expect(out.status === "COMPLETED" && out.pages.length).toBe(1);
  });

  it("refuses more pages than requested, deletes them and never truncates silently", async () => {
    const { b } = bridge();
    const out = await mk(b).scan(req({ maxPages: 2 }));
    expect(failedCode(out)).toBe("PAGE_LIMIT_EXCEEDED");
    expect(b.release).toHaveBeenCalledWith("req-0001-abcd");
  });

  it.each([
    ["no pages", { status: "COMPLETED", pages: [], durationMs: 1 }],
    ["a relative uri", { status: "COMPLETED", pages: [page(1, { uri: "../../etc/passwd" })], durationMs: 1 }],
    ["a gallery-like uri", { status: "COMPLETED", pages: [page(1, { uri: "ph://ABC" })], durationMs: 1 }],
    ["a bad handle", { status: "COMPLETED", pages: [page(1, { handle: "../x" })], durationMs: 1 }],
    ["a duplicate handle", { status: "COMPLETED", pages: [page(1), page(1)], durationMs: 1 }],
    ["an unknown mime", { status: "COMPLETED", pages: [{ ...page(1), mime: "application/pdf" }], durationMs: 1 }],
    ["a zero size", { status: "COMPLETED", pages: [page(1, { byteSize: 0 })], durationMs: 1 }],
    ["a fractional width", { status: "COMPLETED", pages: [page(1, { widthPx: 10.5 })], durationMs: 1 }],
    ["an orientation of 9", { status: "COMPLETED", pages: [page(1, { exifOrientation: 9 })], durationMs: 1 }],
    ["a null page", { status: "COMPLETED", pages: [null], durationMs: 1 }],
    ["an unknown status", { status: "WAT" }],
    ["null", null],
  ] as const)("a malformed native result (%s) becomes INTERNAL and cleans up", async (_n, result) => {
    const { b } = bridge({ scan: jest.fn(async () => result as unknown as NativeScanResult) });
    const a = mk(b);
    expect(failedCode(await a.scan(req()))).toBe("INTERNAL");
    expect(b.release).toHaveBeenCalledWith("req-0001-abcd");
    expect(a.pageDetails(H(1))).toBeUndefined();
  });
});

describe("cancellation", () => {
  it("returns CANCELLED when the person closes the scanner and removes any file", async () => {
    const { b } = bridge({ scan: jest.fn(async (): Promise<NativeScanResult> => ({ status: "CANCELLED" })) });
    expect(await mk(b).scan(req())).toEqual({ status: "CANCELLED" });
    expect(b.release).toHaveBeenCalledWith("req-0001-abcd");
  });

  it("an AbortSignal that is already aborted never reaches native", async () => {
    const { b } = bridge();
    const ac = new AbortController();
    ac.abort();
    expect(await mk(b).scan(req(), ac.signal)).toEqual({ status: "CANCELLED" });
    expect(b.scan).not.toHaveBeenCalled();
    expect(b.cancel).not.toHaveBeenCalled();
  });

  it("an abort during the scan dismisses the native scanner and reports CANCELLED", async () => {
    let resolveScan!: (r: NativeScanResult) => void;
    const { b } = bridge({
      scan: jest.fn(() => new Promise<NativeScanResult>((r) => { resolveScan = r; })),
      cancel: jest.fn(async () => { resolveScan({ status: "CANCELLED" }); }),
    });
    const ac = new AbortController();
    const p = mk(b).scan(req(), ac.signal);
    await Promise.resolve();
    ac.abort();
    expect(await p).toEqual({ status: "CANCELLED" });
    expect(b.cancel).toHaveBeenCalledWith("req-0001-abcd");
  });

  it("pages that arrive after an abort are deleted, not delivered", async () => {
    const ac = new AbortController();
    const { b } = bridge({ scan: jest.fn(async (): Promise<NativeScanResult> => { ac.abort(); return { status: "COMPLETED", pages: [page(1)], durationMs: 1 }; }) });
    expect(await mk(b).scan(req(), ac.signal)).toEqual({ status: "CANCELLED" });
    expect(b.release).toHaveBeenCalled();
  });

  it("removes its abort listener when the scan ends", async () => {
    const ac = new AbortController();
    const remove = jest.spyOn(ac.signal, "removeEventListener");
    await mk(bridge().b).scan(req(), ac.signal);
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });
});

describe("permission handling: no false states", () => {
  it.each([
    ["PERMISSION_DENIED"],
    ["PERMISSION_BLOCKED"],
  ] as const)("passes %s through unchanged and keeps no file", async (code) => {
    const { b } = bridge({ scan: jest.fn(async (): Promise<NativeScanResult> => ({ status: "FAILED", code })) });
    const out = await mk(b).scan(req());
    expect(failedCode(out)).toBe(code);
    if (out.status === "FAILED") expect(out.error.messageKey).toBe(`documentCapture.error.${code}`);
    expect(b.release).toHaveBeenCalled();
  });

  it("reports the camera permission as iOS states it and never prompts for it", async () => {
    for (const p of ["AUTHORIZED", "DENIED", "RESTRICTED", "NOT_DETERMINED"] as const) {
      const { b } = bridge({ getCapability: jest.fn(async () => ({ ...SUPPORTED, cameraPermission: p })) });
      expect(await mk(b).permissionStatus()).toBe(p);
      expect(b.scan).not.toHaveBeenCalled();
    }
  });

  it("an unknown native error code is INTERNAL, never invented", async () => {
    const { b } = bridge({ scan: jest.fn(async (): Promise<NativeScanResult> => ({ status: "FAILED", code: "SOMETHING_ELSE" })) });
    expect(failedCode(await mk(b).scan(req()))).toBe("INTERNAL");
  });

  it("a rejected bridge call is INTERNAL and its message (possibly a path) is never copied", async () => {
    const { b } = bridge({ scan: jest.fn(async () => { throw new Error("/private/var/mobile/secret-name.pdf"); }) });
    const out = await mk(b).scan(req());
    expect(failedCode(out)).toBe("INTERNAL");
    expect(JSON.stringify(out)).not.toContain("secret-name");
    expect(b.release).toHaveBeenCalled();
  });
});

describe("clinical-integrity: modes", () => {
  const refused = CAPTURE_MODES.filter((m) => !MODE_POLICIES[m].nativeScannerAllowed);
  const allowed = CAPTURE_MODES.filter((m) => MODE_POLICIES[m].nativeScannerAllowed);

  it("covers the real policy table (5 refused modes, 7 document modes)", () => {
    expect(refused).toHaveLength(5);
    expect(allowed).toHaveLength(7);
  });

  it.each(refused)("%s never reaches native code and gets the policy error", async (mode) => {
    const { b } = bridge();
    const a = mk(b);
    const out = await a.scan(req({ mode }));
    expect(failedCode(out)).toBe(MODE_POLICIES[mode].captureDelegatedToOwner ? "CAPTURE_DELEGATED_TO_OWNER" : "SCANNER_NOT_ALLOWED_FOR_MODE");
    expect(b.scan).not.toHaveBeenCalled();
    expect(b.getCapability).not.toHaveBeenCalled(); // not even loaded for a refused mode
  });

  it.each(allowed)("%s is passed to native", async (mode: CaptureMode) => {
    const { b } = bridge();
    const out = await mk(b).scan(req({ mode }));
    expect(out.status).toBe("COMPLETED");
    expect(b.scan).toHaveBeenCalledWith("req-0001-abcd", mode, 10, "jpeg");
  });

  it("an unknown mode is refused, not assumed to be a document", async () => {
    const { b } = bridge();
    const out = await mk(b).scan(req({ mode: "SOMETHING_NEW" as CaptureMode }));
    expect(out.status).toBe("FAILED");
    expect(b.scan).not.toHaveBeenCalled();
  });

  it("rejects an unsafe request id or page limit before native (the id becomes a folder name)", async () => {
    const { b } = bridge();
    const a = mk(b);
    for (const requestId of ["../../x", "short", "a/b/c/d/e/f/g/h", ""]) expect(failedCode(await a.scan(req({ requestId })))).toBe("INTERNAL");
    for (const maxPages of [0, -1, 1.5, Number.NaN]) expect(failedCode(await a.scan(req({ maxPages })))).toBe("INTERNAL");
    expect(b.scan).not.toHaveBeenCalled();
  });
});

describe("fallback signalling to the shared SDK", () => {
  it("captureRaw and importFiles apply the mode policy first, then signal a fallbackable error", async () => {
    const { b } = bridge();
    const a = mk(b);
    expect(failedCode(await a.captureRaw(req({ mode: "AESTHETICS_ORIGINAL" })))).toBe("CAPTURE_DELEGATED_TO_OWNER");
    expect(failedCode(await a.importFiles(req({ mode: "CALIBRATED_3D_CAPTURE" })))).toBe("IMPORT_NOT_ALLOWED_FOR_MODE");
    expect(failedCode(await a.captureRaw(req({ mode: "DOCUMENT_SCAN" })))).toBe("SCANNER_UNAVAILABLE");
    expect(failedCode(await a.importFiles(req({ mode: "GENERIC_FILE_IMPORT" })))).toBe("SCANNER_UNAVAILABLE");
    expect(failedCode(await a.captureRaw(req({ mode: "CLINICAL_ORIGINAL" })))).toBe("SCANNER_UNAVAILABLE"); // allowed by policy, not provided here
    expect(b.scan).not.toHaveBeenCalled();
  });

  it("the unavailable-scanner and old-OS errors a device can return are the ones the runtime falls back on", async () => {
    for (const code of ["SCANNER_UNAVAILABLE", "DEVICE_UNSUPPORTED"] as const) {
      const { b } = bridge({ scan: jest.fn(async (): Promise<NativeScanResult> => ({ status: "FAILED", code })) });
      expect(failedCode(await mk(b).scan(req()))).toBe(code);
    }
  });
});

describe("temp files: cleanup hooks and memory safety", () => {
  it("release is idempotent, only deletes through native for a valid id, and does not load native just to release", async () => {
    const loadNative = jest.fn(() => bridge().b);
    const a = createIosVisionKitAdapter({ loadNative });
    await a.release("req-0001-abcd");
    await a.release("req-0001-abcd");
    expect(loadNative).not.toHaveBeenCalled();
    const { b } = bridge();
    const a2 = mk(b);
    await a2.scan(req());
    await a2.release("req-0001-abcd");
    await a2.release("req-0001-abcd");
    expect(b.release).toHaveBeenCalledTimes(2);
    await a2.release("../../x");
    expect(b.release).toHaveBeenCalledTimes(2);
  });

  it("a release that fails does not throw (purgeStale is the backstop)", async () => {
    const { b } = bridge({ release: jest.fn(async () => { throw new Error("disk"); }) });
    const a = mk(b);
    await a.scan(req());
    await expect(a.release("req-0001-abcd")).resolves.toBeUndefined();
  });

  it("retake deletes exactly that page immediately", async () => {
    const { b } = bridge();
    const a = mk(b);
    const out = await a.scan(req());
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    await a.discardPage(out.pages[1].file);
    expect(b.discardPage).toHaveBeenCalledWith("req-0001-abcd", H(2));
    expect(a.pageDetails(H(2))).toBeUndefined();
    expect(a.pageDetails(H(1))).toBeDefined();
    await a.discardPage({ ...out.pages[0].file, handle: "../../x" }); // invalid handle never reaches native
    expect(b.discardPage).toHaveBeenCalledTimes(1);
  });

  it("purgeStale applies the 15 minute contract age by default and reports the count", async () => {
    const { b } = bridge({ purgeStale: jest.fn(async () => 3) });
    const a = mk(b);
    expect(await a.purgeStale()).toBe(3);
    expect(b.purgeStale).toHaveBeenLastCalledWith(15 * 60 * 1000);
    expect(await mk(bridge({ purgeStale: jest.fn(async () => 1) }).b, { tempMaxAgeMs: 60_000 }).purgeStale()).toBe(1);
  });

  it("the adapter keeps no page bytes: results carry only references and numbers", async () => {
    const out = await mk(bridge().b).scan(req());
    if (out.status !== "COMPLETED") throw new Error("expected COMPLETED");
    const walk = (v: unknown): void => {
      if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) throw new Error("binary data in the outcome");
      if (typeof v === "string" && v.length > 400) throw new Error("long string (inline image?) in the outcome");
      if (typeof v === "object" && v !== null) Object.values(v).forEach(walk);
    };
    walk(out);
  });

  it("logs nothing: no console output on any path", async () => {
    const spies = (["log", "info", "debug", "warn", "error"] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
    const { b } = bridge({ scan: jest.fn(async () => { throw new Error("/private/x.pdf"); }) });
    await mk(b).scan(req());
    await mk(bridge().b).scan(req());
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    spies.forEach((s) => s.mockRestore());
  });
});
