import { AdapterRegistry, CAPTURE_MODES, CaptureError, MODE_POLICIES } from "../../../packages/document-capture/src";
import { selectAdapter } from "../../../packages/document-capture/src/runtime/capability";
import { CaptureSessionController } from "../../../packages/document-capture/src/session/controller";
import { createDomWebHost, type DomEnv, type InputLike } from "../../../packages/document-capture/src/web/dom-host";
import { WEB_MANIFEST, createWebCapture, type PickRequest, type WebFileLike, type WebHost } from "../../../packages/document-capture/src/web/web-adapter";
import type { UploadTarget } from "../../../packages/document-capture/src/upload/runner";
import { CounterRandom, FakeClock, bytes, request, syntheticJpeg } from "./runtime-fixtures";

class FakeFile implements WebFileLike {
  constructor(public data: Uint8Array, public type: string, public name = "id-card-ahmed.jpg") {}
  get size() { return this.data.length; }
  slice(a: number, b: number) { const d = this.data.slice(a, b); return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer }; }
}
class FakeHost implements WebHost {
  urls = new Map<string, FakeFile>(); revoked: string[] = []; picks: PickRequest[] = []; next: (readonly WebFileLike[] | null)[] = []; n = 0;
  constructor(public cameraCapture = true) {}
  async pickFiles(req: PickRequest) { this.picks.push(req); return this.next.shift() ?? null; }
  createObjectUrl(f: WebFileLike) { const u = `blob:synthetic/${this.n++}`; this.urls.set(u, f as FakeFile); return u; }
  revokeObjectUrl(u: string) { this.revoked.push(u); this.urls.delete(u); }
  makeFile(b: Uint8Array, mime: string) { return new FakeFile(b, mime, "copy.bin"); }
}
const make = (cameraCapture = true, o: { maxFileBytes?: number } = {}) => { const host = new FakeHost(cameraCapture); const clock = new FakeClock(); return { host, clock, ...createWebCapture({ host, clock, random: new CounterRandom(), ...o }) }; };

describe("web adapter: honest about being a file/camera-input adapter", () => {
  it("detect: no native scanner, camera only when the browser honours capture, import always, single place for PDF import", async () => {
    expect(await make(true).adapter.detect()).toMatchObject({ adapterId: "web", nativeScanner: "UNAVAILABLE", unavailableReason: "NOT_IMPLEMENTED", rawCamera: true, importFile: true, galleryImport: true, multiPage: true, pdfOutput: false, onDeviceProcessing: true, needsNetworkForFirstUse: false });
    expect((await make(false).adapter.detect()).rawCamera).toBe(false);
  });
  it("scan() never pretends: SCANNER_UNAVAILABLE for every mode", async () => {
    const { adapter } = make();
    for (const mode of CAPTURE_MODES) expect(await adapter.scan(request({ mode }))).toMatchObject({ status: "FAILED", error: { code: "SCANNER_UNAVAILABLE" } });
  });
  it("manifest is vendor-free and web-only, so it can ship in every build and links nothing from Google or Huawei", () => {
    expect(WEB_MANIFEST).toEqual({ id: "web", platform: "web", vendor: "none", allowedFlavors: ["web"] });
    expect(() => new AdapterRegistry("web").register({ manifest: WEB_MANIFEST, load: async () => make().adapter })).not.toThrow();
    expect(() => new AdapterRegistry("huawei-appgallery").register({ manifest: WEB_MANIFEST, load: async () => make().adapter })).toThrow(CaptureError);
  });
});

describe("web adapter: camera capture and import", () => {
  it("raw camera asks the browser for one image with capture=environment and returns it untouched (no transformation, equal sizes)", async () => {
    const { host, adapter, store } = make(); const jpg = syntheticJpeg();
    host.next.push([new FakeFile(jpg, "image/jpeg")]);
    const out = await adapter.captureRaw(request({ mode: "DOCUMENT_SCAN", maxPages: 5 }));
    expect(host.picks[0]).toEqual({ accept: "image/*", multiple: false, capture: "environment" });
    expect(out.status).toBe("COMPLETED");
    if (out.status !== "COMPLETED") return;
    expect(out.pages).toHaveLength(1); expect(out.pages[0]).toMatchObject({ origin: "RAW_CAMERA", mime: "image/jpeg", byteSize: jpg.length });
    expect(out.metadata).toMatchObject({ adapterId: "web", transforms: [], compressionProfile: "NONE", byteSizeBefore: jpg.length, byteSizeAfter: jpg.length, onDevice: true });
    expect(Array.from(await store.read(out.pages[0].file, 0, jpg.length))).toEqual(Array.from(jpg));
  });
  it("camera is DEVICE_UNSUPPORTED where the browser does not honour capture, and refused for modes that forbid it", async () => {
    expect(await make(false).adapter.captureRaw(request())).toMatchObject({ status: "FAILED", error: { code: "DEVICE_UNSUPPORTED" } });
    for (const mode of CAPTURE_MODES.filter((m) => !MODE_POLICIES[m].rawCameraAllowed || MODE_POLICIES[m].captureDelegatedToOwner)) {
      const { host, adapter } = make(); host.next.push([new FakeFile(bytes(10), "image/jpeg")]);
      expect((await adapter.captureRaw(request({ mode }))).status).toBe("FAILED"); expect(host.picks).toEqual([]);
    }
  });
  it("import: PDF and images for a document, multiple files up to the page limit, accept list from the mode", async () => {
    const { host, adapter } = make();
    host.next.push([new FakeFile(bytes(100), "application/pdf"), new FakeFile(bytes(50), "image/png")]);
    const out = await adapter.importFiles(request({ mode: "INSURANCE_DOCUMENT", maxPages: 3 }));
    expect(host.picks[0].multiple).toBe(true); expect(host.picks[0].accept).toContain("application/pdf");
    expect(out.status === "COMPLETED" && out.pages.map((p) => p.mime)).toEqual(["application/pdf", "image/png"]);
    expect(out.status === "COMPLETED" && out.pages.every((p) => p.origin === "IMPORT")).toBe(true);
  });
  it("rejects wrong types, empty and oversized files, and too many files, releasing anything already created", async () => {
    const t = make(true, { maxFileBytes: 1000 });
    t.host.next.push([new FakeFile(bytes(10), "image/jpeg"), new FakeFile(bytes(10), "text/html")]);
    expect(await t.adapter.importFiles(request({ maxPages: 4 }))).toMatchObject({ status: "FAILED", error: { code: "MIME_NOT_ALLOWED" } });
    expect((await t.store.list())).toHaveLength(0);
    t.host.next.push([new FakeFile(bytes(2000), "image/jpeg")]);
    expect(await t.adapter.importFiles(request())).toMatchObject({ error: { code: "FILE_TOO_LARGE" } });
    t.host.next.push([new FakeFile(new Uint8Array(), "image/jpeg")]);
    expect(await t.adapter.importFiles(request())).toMatchObject({ error: { code: "TEMP_FILE_MISSING" } });
    t.host.next.push([new FakeFile(bytes(5), "image/jpeg"), new FakeFile(bytes(5), "image/jpeg")]);
    expect(await t.adapter.importFiles(request({ maxPages: 1 }))).toMatchObject({ error: { code: "PAGE_LIMIT_EXCEEDED" } });
    expect(await t.store.list()).toHaveLength(0); expect(t.host.revoked.length).toBeGreaterThanOrEqual(1);
  });
  it("cancelling the chooser is CANCELLED, not an error", async () => {
    const { adapter } = make(); expect(await adapter.importFiles(request())).toEqual({ status: "CANCELLED" });
  });
  it("clinical original: images only, no PDF; DICOM: dcm accept filter and octet-stream allowed; calibrated 3D: no import", async () => {
    const t = make();
    t.host.next.push([new FakeFile(bytes(10), "application/pdf")]);
    expect(await t.adapter.importFiles(request({ mode: "CLINICAL_ORIGINAL" }))).toMatchObject({ error: { code: "MIME_NOT_ALLOWED" } });
    t.host.next.push([new FakeFile(bytes(10), "")]);
    const d = await t.adapter.importFiles(request({ mode: "DICOM_ORIGINAL" }));
    expect(t.host.picks.at(-1)?.accept).toBe(".dcm,application/dicom"); expect(d.status).toBe("COMPLETED");
    t.host.picks.length = 0;
    expect(await t.adapter.importFiles(request({ mode: "CALIBRATED_3D_CAPTURE" }))).toMatchObject({ error: { code: "IMPORT_NOT_ALLOWED_FOR_MODE" } }); expect(t.host.picks).toEqual([]);
  });
  it("never reads a file name: results and metadata contain nothing of it", async () => {
    const { host, adapter } = make(); host.next.push([new FakeFile(syntheticJpeg(), "image/jpeg", "passport-ahmed-1980.jpg")]);
    expect(JSON.stringify(await adapter.importFiles(request()))).not.toMatch(/passport|ahmed|1980/);
  });
  it("release revokes every object URL of the request, once, and is idempotent", async () => {
    const { host, adapter, store } = make(); host.next.push([new FakeFile(bytes(10), "image/jpeg"), new FakeFile(bytes(10), "image/jpeg")]);
    await adapter.importFiles(request({ requestId: "cap-1", maxPages: 2 }));
    expect(await store.list()).toHaveLength(2);
    await adapter.release("cap-1"); await adapter.release("cap-1");
    expect(host.revoked).toHaveLength(2); expect(await store.list()).toHaveLength(0);
  });
});

describe("web adapter inside the whole SDK flow", () => {
  it("select, capture two imported pages, strip, upload in chunks, leave nothing behind", async () => {
    const { host, adapter, store } = make();
    const registry = new AdapterRegistry("web"); const load = jest.fn(async () => adapter);
    registry.register({ manifest: WEB_MANIFEST, load });
    const sel = await selectAdapter(registry, ["web"], { mode: "ID_DOCUMENT" });
    expect(sel.plan.steps.map((s) => s.path)).toEqual(["RAW_CAMERA", "IMPORT"]);
    const ctl = new CaptureSessionController({ request: request({ mode: "ID_DOCUMENT", maxPages: 2 }), selection: sel, store });
    host.next.push(null); // person opens the camera and cancels
    await ctl.capture(); expect(ctl.getState().phase).toBe("IDLE");
    host.next.push([new FakeFile(syntheticJpeg({ orientation: 6 }), "image/jpeg"), new FakeFile(bytes(300), "application/pdf")]);
    await ctl.capture({ path: "IMPORT" });
    expect(ctl.getState().pages).toHaveLength(2);
    const prep = await ctl.confirm();
    expect(prep?.parts.map((p) => p.metadataStrippedBySdk)).toEqual([true, false]);
    const got: Uint8Array[] = []; const target: UploadTarget = { status: async () => [], putChunk: async (i) => { got.push(i.bytes); }, complete: async () => undefined };
    expect((await ctl.upload(target)).status).toBe("DONE");
    expect(await store.list()).toHaveLength(0); expect(host.urls.size).toBe(0); expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("DOM host (fake document, no browser)", () => {
  const input = (): InputLike & { fire(t: "change" | "cancel"): void; clicked: number; attrs: Record<string, string>; filesRef: WebFileLike[] | null } => {
    const handlers: Record<string, () => void> = {};
    const i = { type: "", accept: "", multiple: false, value: "x", clicked: 0, attrs: {} as Record<string, string>, filesRef: null as WebFileLike[] | null,
      get files() { return i.filesRef; }, setAttribute(n: string, v: string) { i.attrs[n] = v; }, addEventListener(t: string, fn: () => void) { handlers[t] = fn; }, click() { i.clicked++; }, fire(t: "change" | "cancel") { handlers[t]?.(); } };
    return i as never;
  };
  const env = (inp: ReturnType<typeof input>, cameraCapture = true): DomEnv => ({ document: { createElement: () => inp }, URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }, Blob: class { constructor(public parts: unknown[], public opts?: { type?: string }) {} get size() { return 0; } get type() { return this.opts?.type ?? ""; } slice() { return { arrayBuffer: async () => new ArrayBuffer(0) }; } } as never, cameraCapture });
  it("sets accept, multiple and capture, opens the chooser, resolves the picked files and resets the input", async () => {
    const inp = input(); const host = createDomWebHost(env(inp));
    const p = host.pickFiles({ accept: "image/*", multiple: false, capture: "environment" });
    expect(inp).toMatchObject({ type: "file", accept: "image/*", multiple: false, clicked: 1 }); expect(inp.attrs.capture).toBe("environment");
    inp.filesRef = [new FakeFile(bytes(3), "image/jpeg")]; inp.fire("change");
    expect((await p)?.length).toBe(1); expect(inp.value).toBe("");
  });
  it("cancel and abort resolve null; an empty selection is null", async () => {
    const a = input(); const pa = createDomWebHost(env(a)).pickFiles({ accept: "", multiple: true }); a.fire("cancel"); expect(await pa).toBeNull();
    const b = input(); const ac = new AbortController(); const pb = createDomWebHost(env(b)).pickFiles({ accept: "", multiple: true }, ac.signal); ac.abort(); expect(await pb).toBeNull();
    const c = input(); const pc = createDomWebHost(env(c)).pickFiles({ accept: "", multiple: true }); c.filesRef = []; c.fire("change"); expect(await pc).toBeNull();
  });
  it("reports the integrator's camera flag and never guesses", () => { expect(createDomWebHost(env(input(), false)).cameraCapture).toBe(false); });
});
