/** Synthetic fixtures for the runtime tests. Nothing here is a real document: byte patterns and fake adapters only. */
import { CaptureError, type CaptureErrorCode } from "../../../packages/document-capture/src/errors";
import type { Clock, RandomSource, TempFileStore } from "../../../packages/document-capture/src/runtime/ports";
import { randomId, toHex } from "../../../packages/document-capture/src/runtime/ports";
import type { AdapterId, CaptureAdapter, CaptureCapabilities, CaptureOutcome, CapturedPage, CaptureRequest, PageMime, PageOrigin, PlatformId, TempFileRef, TransformRecord, VendorFamily } from "../../../packages/document-capture/src/types";

export class FakeClock implements Clock { constructor(public t = 1_000_000) {} now() { return this.t; } advance(ms: number) { this.t += ms; } }

/** Deterministic counter based randomness (tests only). */
export class CounterRandom implements RandomSource {
  private n = 0;
  bytes(len: number) { const out = new Uint8Array(len); for (let i = 0; i < len; i++) out[i] = (this.n++ * 37 + 11) & 255; return out; }
}

export class MemoryStore implements TempFileStore {
  files = new Map<string, { ref: TempFileRef; bytes: Uint8Array }>();
  deleted: string[] = [];
  failDelete = false;
  constructor(private clock: Clock = new FakeClock(), private random: RandomSource = new CounterRandom()) {}
  add(requestId: string, bytes: Uint8Array, state: TempFileRef["state"] = "CREATED"): TempFileRef {
    const ref: TempFileRef = { handle: randomId(this.random, 8), uri: `mem://${this.files.size}`, createdAtMs: this.clock.now(), requestId, state };
    this.files.set(ref.handle, { ref, bytes });
    return ref;
  }
  async read(ref: TempFileRef, offset: number, length: number) { const e = this.files.get(ref.handle); if (!e) throw new CaptureError("TEMP_FILE_MISSING"); return e.bytes.slice(offset, offset + length); }
  async write(requestId: string, bytes: Uint8Array, _mime: PageMime) { return this.add(requestId, bytes); }
  async delete(ref: TempFileRef) { if (this.failDelete) throw new Error("disk"); if (this.files.delete(ref.handle)) this.deleted.push(ref.handle); }
  async list() { return [...this.files.values()].map((e) => e.ref); }
  get count() { return this.files.size; }
}

export const caps = (over: Partial<CaptureCapabilities> = {}, adapterId: AdapterId = "android-mlkit"): CaptureCapabilities =>
  ({ adapterId, nativeScanner: "AVAILABLE", multiPage: true, maxPages: 10, galleryImport: true, rawCamera: true, importFile: true, pdfOutput: true, onDeviceProcessing: true, needsNetworkForFirstUse: false, ...over });

export type Step = (req: CaptureRequest) => CaptureOutcome | Promise<CaptureOutcome> | never;
export interface FakeAdapterOptions { id?: AdapterId; platform?: PlatformId; vendor?: VendorFamily; capabilities?: CaptureCapabilities; detect?: () => Promise<CaptureCapabilities> }

export function fakeAdapter(store: MemoryStore, o: FakeAdapterOptions = {}) {
  const id = o.id ?? "android-mlkit";
  const calls: { method: "scan" | "captureRaw" | "importFiles"; mode: string; maxPages: number }[] = [];
  const queue: Record<"scan" | "captureRaw" | "importFiles", Step[]> = { scan: [], captureRaw: [], importFiles: [] };
  const released: string[] = [];
  const next = (m: "scan" | "captureRaw" | "importFiles", req: CaptureRequest): Promise<CaptureOutcome> => {
    calls.push({ method: m, mode: req.mode, maxPages: req.maxPages });
    const step = queue[m].shift();
    if (!step) return Promise.resolve({ status: "CANCELLED" });
    try { return Promise.resolve(step(req)); } catch (e) { return Promise.reject(e); }
  };
  const adapter: CaptureAdapter = {
    manifest: { id, platform: o.platform ?? "android", vendor: o.vendor ?? "google", allowedFlavors: ["play-gms", "app-store", "huawei-appgallery", "harmony", "web"] },
    detect: o.detect ?? (async () => o.capabilities ?? caps({}, id)),
    scan: (r) => next("scan", r), captureRaw: (r) => next("captureRaw", r), importFiles: (r) => next("importFiles", r),
    // contract: delete every temp file this adapter created for the request, idempotently
    release: async (requestId) => { released.push(requestId); for (const r of await store.list()) if (r.requestId === requestId) await store.delete(r); },
  };
  return { adapter, calls, queue, released };
}

export const failWith = (code: CaptureErrorCode): Step => () => ({ status: "FAILED", error: new CaptureError(code) });

export function pagesOutcome(store: MemoryStore, req: CaptureRequest, payloads: Uint8Array[], o: { mime?: PageMime; origin?: PageOrigin; transforms?: TransformRecord[]; adapterId?: AdapterId } = {}): CaptureOutcome {
  const pages: CapturedPage[] = payloads.map((bytes, i) => ({ pageId: `p-${req.requestId.slice(0, 4)}-${store.count}-${i}`, file: store.add(req.requestId, bytes), mime: o.mime ?? "image/jpeg", byteSize: bytes.length, origin: o.origin ?? "NATIVE_SCANNER", widthPx: 1200, heightPx: 1600 }));
  return { status: "COMPLETED", pages, quality: [], metadata: { sdkVersion: "test", adapterId: o.adapterId ?? "android-mlkit", mode: req.mode, pageCount: pages.length, transforms: o.transforms ?? [], originalRetained: false, byteSizeBefore: 0, byteSizeAfter: 0, compressionProfile: "NONE", durationMs: 1, onDevice: true } };
}
export const okPages = (store: MemoryStore, payloads: Uint8Array[], o: Parameters<typeof pagesOutcome>[3] = {}): Step => (req) => pagesOutcome(store, req, payloads, o);

export const request = (over: Partial<CaptureRequest> = {}): CaptureRequest => ({ requestId: "req-0001-synthetic", mode: "DOCUMENT_SCAN", maxPages: 5, allowGalleryImport: true, locale: "en", ...over });

/* ---------- synthetic image bytes (no real pixels or documents) ---------- */
const seg = (marker: number, payload: number[]) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 255, ...payload];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** Little-endian TIFF with an orientation entry and a GPS pointer whose payload contains the marker text. */
export function exifPayload(orientation: number, marker = "SYNTHETIC-GPS-48.8566N"): number[] {
  const tiff = [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 2, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0x25, 0x88, 4, 0, 1, 0, 0, 0, 38, 0, 0, 0, 0, 0, 0, 0, ...text(marker)];
  return [...text("Exif"), 0, 0, ...tiff];
}

export const SYNTH_ENTROPY = [0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78, 0x9a];
export function syntheticJpeg(o: { orientation?: number; withIcc?: boolean; trailer?: boolean; entropy?: number[] } = {}): Uint8Array {
  const body = [
    0xff, 0xd8,
    ...seg(0xe0, [...text("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 2, 2, 9, 9, 9, 9, 9, 9, 9, 9]),            // JFIF with a 2x2 thumbnail
    ...(o.orientation ? seg(0xe1, exifPayload(o.orientation)) : seg(0xe1, [...text("Exif"), 0, 0, ...text("SYNTHETIC-GPS-NO-ORIENTATION")])),
    ...seg(0xe1, [...text("http://ns.adobe.com/xap/1.0/"), 0, ...text("SYNTHETIC-XMP-OWNER")]),
    ...seg(0xed, [...text("Photoshop 3.0"), 0, ...text("SYNTHETIC-IPTC")]),
    ...(o.withIcc ? seg(0xe2, [...text("ICC_PROFILE"), 0, 1, 1, 7, 7, 7]) : []),
    ...seg(0xfe, text("SYNTHETIC-COMMENT")),
    ...seg(0xdb, [0, ...Array(64).fill(8)]),
    ...seg(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...seg(0xda, [1, 1, 0, 0, 63, 0]),
    ...(o.entropy ?? SYNTH_ENTROPY),
    0xff, 0xd9,
    ...(o.trailer === false ? [] : text("SYNTHETIC-TRAILER-GPS")),
  ];
  return Uint8Array.from(body);
}

const crc = () => [0, 0, 0, 0]; // checksum is not verified by the SDK stripper (the server decodes the image)
const chunk = (type: string, data: number[]) => [(data.length >>> 24) & 255, (data.length >>> 16) & 255, (data.length >>> 8) & 255, data.length & 255, ...text(type), ...data, ...crc()];
export function syntheticPng(): Uint8Array {
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]), ...chunk("tEXt", text("Author\0SYNTHETIC-OWNER")), ...chunk("eXIf", text("SYNTHETIC-GPS")), ...chunk("tIME", [7, 234, 12, 25, 1, 2, 3]),
    ...chunk("pHYs", [0, 0, 11, 19, 0, 0, 11, 19, 1]), ...chunk("IDAT", [1, 2, 3, 4]), ...chunk("IEND", [])]);
}
export const containsText = (hay: Uint8Array, needle: string) => toHex(hay).includes(toHex(Uint8Array.from(text(needle))));
export const bytes = (n: number, seed = 7) => Uint8Array.from({ length: n }, (_, i) => (i * seed + 13) & 255);
