import { CAPTURE_ERROR_CODES, CAPTURE_LOCALES, CAPTURE_MODES, CAPTURE_STRINGS, CAPTURE_STRING_KEYS, MODE_POLICIES, MACHINE_DRAFT_CAPTURE_LOCALES, type CaptureMode } from "../../../packages/document-capture/src";
import {
  LiveCameraController, createLiveCameraPort, createWebCapture,
  type CanvasLike, type ImageCaptureLike, type LiveCameraEnv, type PickRequest, type StreamLike, type TrackLike, type VideoLike, type WebFileLike, type WebHost,
} from "../../../packages/document-capture/src/web";
import { CounterRandom, FakeClock, bytes, request, syntheticJpeg } from "./runtime-fixtures";

// Synthetic only: no real camera, no real person, no real document.
class FakeFile implements WebFileLike {
  constructor(public data: Uint8Array, public type: string, public name = "patient-ahmed-passport.jpg") {}
  get size() { return this.data.length; }
  slice(a: number, b: number) { const d = this.data.slice(a, b); return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer }; }
}
class FakeTrack implements TrackLike { stopped = 0; stop() { this.stopped++; } }
class FakeStream implements StreamLike { track = new FakeTrack(); getTracks() { return [this.track]; } getVideoTracks() { return [this.track]; } }
class FakeVideo implements VideoLike { srcObject: StreamLike | null = null; videoWidth = 1920; videoHeight = 1080; played = 0; async play() { this.played++; } }

interface Rig { env: LiveCameraEnv; streams: FakeStream[]; calls: unknown[]; encodes: { type: string; quality?: number }[]; failWith: { name: string }[]; imageCapture: { enabled: boolean; settings: unknown[] } }
function rig(): Rig {
  const r: Rig = { streams: [], calls: [], encodes: [], failWith: [], imageCapture: { enabled: false, settings: [] }, env: undefined as never };
  const frame = syntheticJpeg();
  const canvas = (): CanvasLike => ({
    width: 0, height: 0,
    getContext: () => ({ drawImage: () => undefined }),
    toBlob: (cb, type, quality) => { r.encodes.push({ type, quality }); cb(new FakeFile(frame, type)); },
  });
  class FakeImageCapture implements ImageCaptureLike {
    constructor(public track: TrackLike) {}
    async getPhotoCapabilities() { return { imageWidth: { max: 8000 }, imageHeight: { max: 6000 } }; }
    async takePhoto(s?: { imageWidth?: number; imageHeight?: number }) { r.imageCapture.settings.push(s); return new FakeFile(bytes(500, 3), "image/jpeg"); }
  }
  r.env = {
    mediaDevices: { getUserMedia: async (c) => { r.calls.push(c); const f = r.failWith.shift(); if (f) throw Object.assign(new Error("x"), f); const s = new FakeStream(); r.streams.push(s); return s; } },
    createCanvas: canvas,
  };
  Object.defineProperty(r.env, "ImageCapture", { get: () => (r.imageCapture.enabled ? FakeImageCapture : undefined) });
  return r;
}
const flush = () => new Promise<void>((res) => setTimeout(res, 0));

class FakeHost implements WebHost {
  urls = new Map<string, WebFileLike>(); revoked: string[] = []; picks: PickRequest[] = []; n = 0;
  constructor(public cameraCapture = false, public liveCamera?: WebHost["liveCamera"]) {}
  async pickFiles(req: PickRequest) { this.picks.push(req); return null; }
  createObjectUrl(f: WebFileLike) { const u = `blob:synthetic/${this.n++}`; this.urls.set(u, f); return u; }
  revokeObjectUrl(u: string) { this.revoked.push(u); this.urls.delete(u); }
  makeFile(b: Uint8Array, mime: string) { return new FakeFile(b, mime, "copy.bin"); }
}
const controller = (r: Rig, host: FakeHost, mode: CaptureMode = "DOCUMENT_SCAN") => new LiveCameraController({ env: r.env, host, mode });

describe("live camera controller", () => {
  it("starts in IDLE, asks for the camera only on start(), then is LIVE; the video is attached after the stream exists and played", async () => {
    const r = rig(); const host = new FakeHost(); const c = controller(r, host); const video = new FakeVideo();
    c.attach(video);
    expect(c.getSnapshot().state).toBe("IDLE"); expect(r.calls).toHaveLength(0);
    const p = c.start(); expect(c.getSnapshot().state).toBe("REQUESTING"); await p;
    expect(c.getSnapshot().state).toBe("LIVE"); expect(r.calls).toHaveLength(1);
    expect(video.srcObject).toBe(r.streams[0]); expect(video.played).toBe(1);
  });
  it("attaching the video after the stream opened still shows the live picture", async () => {
    const r = rig(); const c = controller(r, new FakeHost()); await c.start();
    const video = new FakeVideo(); c.attach(video); await flush();
    expect(video.srcObject).toBe(r.streams[0]); expect(video.played).toBe(1);
  });
  it("tries the next constraint set when the camera cannot satisfy one, never asks for audio", async () => {
    const r = rig(); r.failWith.push({ name: "OverconstrainedError" }, { name: "OverconstrainedError" });
    const c = controller(r, new FakeHost()); await c.start();
    expect(c.getSnapshot().state).toBe("LIVE"); expect(r.calls).toHaveLength(3);
    for (const call of r.calls as { audio: boolean }[]) expect(call.audio).toBe(false);
  });
  it("a refused permission is PERMISSION_DENIED after exactly one prompt, state FAILED, nothing left running", async () => {
    const r = rig(); r.failWith.push({ name: "NotAllowedError" });
    const c = controller(r, new FakeHost()); await c.start();
    expect(r.calls).toHaveLength(1); expect(c.getSnapshot()).toMatchObject({ state: "FAILED", error: { code: "PERMISSION_DENIED", messageKey: "documentCapture.error.PERMISSION_DENIED" } });
    await expect(c.result()).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
  });
  it("no camera API or no camera is DEVICE_UNSUPPORTED", async () => {
    const r = rig(); const none = new LiveCameraController({ env: { createCanvas: r.env.createCanvas }, host: new FakeHost(), mode: "DOCUMENT_SCAN" });
    await none.start(); expect(none.getSnapshot().error?.code).toBe("DEVICE_UNSUPPORTED");
    const r2 = rig(); r2.failWith.push(...Array.from({ length: 5 }, () => ({ name: "NotFoundError" })));
    const c = controller(r2, new FakeHost()); await c.start(); expect(c.getSnapshot().error?.code).toBe("DEVICE_UNSUPPORTED");
  });
  it("shoot() holds the still in memory for review, stops the camera (indicator off) and hands NOTHING over before confirm()", async () => {
    const r = rig(); const host = new FakeHost(); const c = controller(r, host); c.attach(new FakeVideo()); await c.start();
    let settled = false; void c.result().then(() => { settled = true; });
    await c.shoot(); await flush();
    const snap = c.getSnapshot();
    expect(snap.state).toBe("REVIEW"); expect(snap.previewUrl).toMatch(/^blob:synthetic\//);
    expect(r.streams[0].track.stopped).toBe(1); expect(settled).toBe(false);
  });
  it("confirm() delivers the still exactly once and revokes the preview; retake() reopens the camera and revokes the preview", async () => {
    const r = rig(); const host = new FakeHost(); const c = controller(r, host); c.attach(new FakeVideo()); await c.start(); await c.shoot();
    const first = c.getSnapshot().previewUrl as string;
    await c.retake(); expect(c.getSnapshot().state).toBe("LIVE"); expect(host.revoked).toContain(first); expect(r.streams).toHaveLength(2);
    await c.shoot(); const second = c.getSnapshot().previewUrl as string;
    const file = c.confirm(); expect(file).not.toBeNull(); expect(c.getSnapshot()).toMatchObject({ state: "DONE", previewUrl: null });
    expect(host.revoked).toContain(second); expect(c.confirm()).toBeNull();
    expect(await c.result()).toBe(file); expect(r.streams.every((s) => s.track.stopped >= 1)).toBe(true);
  });
  it("cancel() in every state stops the stream, drops the still, revokes the preview and resolves null; it is idempotent", async () => {
    for (const upTo of ["IDLE", "LIVE", "REVIEW"] as const) {
      const r = rig(); const host = new FakeHost(); const c = controller(r, host); c.attach(new FakeVideo());
      if (upTo !== "IDLE") await c.start(); if (upTo === "REVIEW") await c.shoot();
      c.cancel(); c.cancel();
      expect(c.getSnapshot()).toMatchObject({ state: "CANCELLED", previewUrl: null }); expect(await c.result()).toBeNull();
      for (const s of r.streams) expect(s.track.stopped).toBeGreaterThanOrEqual(1);
      expect(host.urls.size).toBe(0);
    }
  });
  it("cancel() while the permission prompt is open stops a stream that arrives afterwards", async () => {
    const r = rig(); const c = controller(r, new FakeHost()); const p = c.start(); c.cancel(); await p;
    expect(c.getSnapshot().state).toBe("CANCELLED"); expect(r.streams.every((s) => s.track.stopped >= 1)).toBe(true);
  });
  it("uses the browser's photo API when present, capped at 4096 x 3072, else a canvas frame", async () => {
    const r = rig(); r.imageCapture.enabled = true; const c = controller(r, new FakeHost()); c.attach(new FakeVideo()); await c.start(); await c.shoot();
    expect(r.imageCapture.settings[0]).toEqual({ imageWidth: 4096, imageHeight: 3072 }); expect(r.encodes).toHaveLength(0);
    const r2 = rig(); const c2 = controller(r2, new FakeHost()); c2.attach(new FakeVideo()); await c2.start(); await c2.shoot(); expect(r2.encodes).toHaveLength(1);
  });
  it("a frame encode is lossless-as-possible for clinical originals (quality 1) and 0.97 for paper documents", async () => {
    for (const mode of CAPTURE_MODES.filter((m) => MODE_POLICIES[m].rawCameraAllowed && !MODE_POLICIES[m].captureDelegatedToOwner)) {
      const r = rig(); const c = controller(r, new FakeHost(), mode); c.attach(new FakeVideo()); await c.start(); await c.shoot();
      expect(r.encodes[0].quality).toBe(MODE_POLICIES[mode].transformsAllowed ? 0.97 : 1);
    }
  });
  it("modes that delegate capture or forbid the raw camera never open the camera at all", async () => {
    for (const mode of CAPTURE_MODES.filter((m) => !MODE_POLICIES[m].rawCameraAllowed || MODE_POLICIES[m].captureDelegatedToOwner)) {
      const r = rig(); const c = controller(r, new FakeHost(), mode); await c.start();
      expect(r.calls).toHaveLength(0); expect(c.getSnapshot().state).toBe("FAILED");
      expect(["RAW_CAMERA_NOT_ALLOWED_FOR_MODE", "CAPTURE_DELEGATED_TO_OWNER"]).toContain(c.getSnapshot().error?.code);
    }
  });
  it("notifies subscribers on each state change and stops notifying after unsubscribe", async () => {
    const r = rig(); const c = controller(r, new FakeHost()); const seen: string[] = []; const off = c.subscribe(() => seen.push(c.getSnapshot().state));
    await c.start(); off(); await c.shoot();
    expect(seen).toEqual(["REQUESTING", "LIVE"]);
  });
});

describe("web adapter with a live camera port (desktop webcam)", () => {
  const build = (r: Rig, o: { cameraCapture?: boolean; present?: (c: LiveCameraController) => void } = {}) => {
    const host = new FakeHost(o.cameraCapture ?? false);
    const created: LiveCameraController[] = [];
    host.liveCamera = createLiveCameraPort({ env: r.env, host, present: (c) => { created.push(c); o.present?.(c); } });
    const web = createWebCapture({ host, clock: new FakeClock(), random: new CounterRandom() });
    return { host, created, ...web };
  };
  it("detect(): rawCamera is true when a live camera exists even though the browser ignores capture; false when neither", async () => {
    const r = rig();
    expect((await build(r).adapter.detect()).rawCamera).toBe(true);
    const bare = createWebCapture({ host: new FakeHost(false), random: new CounterRandom() });
    expect((await bare.adapter.detect()).rawCamera).toBe(false);
    const noApi = new FakeHost(false); noApi.liveCamera = createLiveCameraPort({ env: { createCanvas: r.env.createCanvas }, host: noApi, present: () => undefined });
    expect((await createWebCapture({ host: noApi, random: new CounterRandom() }).adapter.detect()).rawCamera).toBe(false);
  });
  it("captureRaw: nothing is delivered until the person confirms; then one RAW_CAMERA page, untouched, no transform, bytes equal to the still", async () => {
    const r = rig(); r.imageCapture.enabled = true; const t = build(r, { present: (c) => { c.attach(new FakeVideo()); } });
    let done = false; const p = t.adapter.captureRaw(request({ mode: "CLINICAL_ORIGINAL", maxPages: 5 })).then((o) => { done = true; return o; });
    await flush(); await flush();
    const c = t.created[0]; expect(c.getSnapshot().state).toBe("LIVE");
    await c.shoot(); await flush(); expect(done).toBe(false); expect(await t.store.list()).toHaveLength(0);
    c.confirm(); const out = await p;
    expect(out.status).toBe("COMPLETED"); if (out.status !== "COMPLETED") return;
    expect(out.pages).toHaveLength(1); expect(out.pages[0]).toMatchObject({ origin: "RAW_CAMERA", mime: "image/jpeg", byteSize: 500 });
    expect(out.metadata).toMatchObject({ adapterId: "web", mode: "CLINICAL_ORIGINAL", transforms: [], compressionProfile: "NONE", byteSizeBefore: 500, byteSizeAfter: 500, originalRetained: false, onDevice: true });
    expect(Array.from(await t.store.read(out.pages[0].file, 0, 500))).toEqual(Array.from(bytes(500, 3)));
    expect(t.host.picks).toEqual([]);
  });
  it("cancel is CANCELLED; a refused permission is FAILED with the code; the stream is stopped either way and nothing is stored", async () => {
    const r = rig(); const t = build(r, { present: (c) => { c.attach(new FakeVideo()); } });
    const p = t.adapter.captureRaw(request()); await flush(); await flush(); t.created[0].cancel();
    expect(await p).toEqual({ status: "CANCELLED" }); expect(r.streams[0].track.stopped).toBeGreaterThanOrEqual(1);
    const r2 = rig(); r2.failWith.push({ name: "NotAllowedError" }); const t2 = build(r2);
    expect(await t2.adapter.captureRaw(request())).toMatchObject({ status: "FAILED", error: { code: "PERMISSION_DENIED" } });
    expect(await t.store.list()).toHaveLength(0); expect(await t2.store.list()).toHaveLength(0);
  });
  it("an abort signal closes the camera and resolves CANCELLED", async () => {
    const r = rig(); const t = build(r, { present: (c) => { c.attach(new FakeVideo()); } }); const ac = new AbortController();
    const p = t.adapter.captureRaw(request(), ac.signal); await flush(); await flush(); ac.abort();
    expect(await p).toEqual({ status: "CANCELLED" }); expect(r.streams[0].track.stopped).toBeGreaterThanOrEqual(1);
  });
  it("a browser that honours capture keeps using the OS camera (file input), the live camera is only the desktop path", async () => {
    const r = rig(); const t = build(r, { cameraCapture: true });
    expect(await t.adapter.captureRaw(request())).toEqual({ status: "CANCELLED" });
    expect(t.host.picks[0]).toEqual({ accept: "image/*", multiple: false, capture: "environment" }); expect(t.created).toHaveLength(0); expect(r.calls).toHaveLength(0);
  });
  it("modes that forbid the raw camera or delegate capture never reach the camera", async () => {
    for (const mode of CAPTURE_MODES.filter((m) => !MODE_POLICIES[m].rawCameraAllowed || MODE_POLICIES[m].captureDelegatedToOwner)) {
      const r = rig(); const t = build(r);
      expect((await t.adapter.captureRaw(request({ mode }))).status).toBe("FAILED"); expect(r.calls).toHaveLength(0); expect(t.created).toHaveLength(0);
    }
  });
  it("never reads or returns a file name", async () => {
    const r = rig(); r.imageCapture.enabled = true; const t = build(r, { present: (c) => { c.attach(new FakeVideo()); } });
    const p = t.adapter.captureRaw(request()); await flush(); await flush(); await t.created[0].shoot(); t.created[0].confirm();
    expect(JSON.stringify(await p)).not.toMatch(/ahmed|passport/);
  });
});

describe("capture strings: errors and the clinical-originals line", () => {
  it("every error code has a non-empty string in ar, en, fr, es, wired to the messageKey the error carries", () => {
    for (const l of CAPTURE_LOCALES) for (const code of CAPTURE_ERROR_CODES) {
      const key = `documentCapture.error.${code}` as (typeof CAPTURE_STRING_KEYS)[number];
      expect(CAPTURE_STRING_KEYS).toContain(key);
      expect((CAPTURE_STRINGS[l][key] ?? "").trim().length).toBeGreaterThan(0);
    }
  });
  it("the policy errors never show a raw code and the notice says the file is kept exactly as captured in all four locales", () => {
    for (const l of CAPTURE_LOCALES) {
      expect(CAPTURE_STRINGS[l]["documentCapture.clinicalOriginalNotice"].length).toBeGreaterThan(10);
      for (const code of CAPTURE_ERROR_CODES) expect(CAPTURE_STRINGS[l][`documentCapture.error.${code}` as (typeof CAPTURE_STRING_KEYS)[number]]).not.toMatch(/[A-Z]{4,}_[A-Z_]+/);
    }
    expect(CAPTURE_STRINGS.en["documentCapture.clinicalOriginalNotice"]).toBe("The file is kept exactly as captured");
  });
  it("fr and es are flagged MACHINE_DRAFT until a human review; ar and en are not", () => {
    expect(MACHINE_DRAFT_CAPTURE_LOCALES).toEqual(["fr", "es"]);
  });
  it("the camera wording exists in every locale", () => {
    for (const l of CAPTURE_LOCALES) for (const k of ["documentCapture.camera.title", "documentCapture.camera.take", "documentCapture.camera.use", "documentCapture.camera.starting", "documentCapture.camera.reviewHint"] as const) expect(CAPTURE_STRINGS[l][k].trim().length).toBeGreaterThan(0);
  });
});
