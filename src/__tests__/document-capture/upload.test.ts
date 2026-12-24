import * as nodeCrypto from "crypto";
import { CAPTURE_MODES, CaptureError, MODE_POLICIES, type CaptureMode } from "../../../packages/document-capture/src";
import { DEFAULT_CHUNK_BYTES, MAX_CHUNKS_PER_PART, MIN_CHUNK_BYTES, planChunks, remainingChunks } from "../../../packages/document-capture/src/upload/chunks";
import { prepareUpload } from "../../../packages/document-capture/src/upload/prepare";
import { runUpload, type UploadTarget } from "../../../packages/document-capture/src/upload/runner";
import { canStripInSdk, stripJpegMetadata, stripPngMetadata } from "../../../packages/document-capture/src/upload/strip";
import type { EditApplier } from "../../../packages/document-capture/src/session/edits";
import { NO_EDITS } from "../../../packages/document-capture/src/session/edits";
import type { SessionPage } from "../../../packages/document-capture/src/session/session";
import { FakeClock, MemoryStore, SYNTH_ENTROPY, bytes, containsText, syntheticJpeg, syntheticPng } from "./runtime-fixtures";

const DOC_MODES = CAPTURE_MODES.filter((m) => MODE_POLICIES[m].transformsAllowed);
const NON_DOC = CAPTURE_MODES.filter((m) => !MODE_POLICIES[m].transformsAllowed);
const sha = (b: Uint8Array) => nodeCrypto.createHash("sha256").update(b).digest("hex");
const ENTROPY = Uint8Array.from(SYNTH_ENTROPY);
const indexOfSub = (hay: Uint8Array, needle: Uint8Array) => { for (let i = 0; i + needle.length <= hay.length; i++) { let ok = true; for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) { ok = false; break; } if (ok) return i; } return -1; };

describe("JPEG metadata stripping (delivery copies of paper documents)", () => {
  it("removes EXIF/GPS, XMP, IPTC, comments, the JFIF thumbnail and trailing data; keeps the pixel data byte for byte", () => {
    const src = syntheticJpeg({ withIcc: true });
    expect(containsText(src, "SYNTHETIC-GPS")).toBe(true);
    const out = stripJpegMetadata(src);
    for (const t of ["SYNTHETIC-GPS", "SYNTHETIC-XMP-OWNER", "SYNTHETIC-IPTC", "SYNTHETIC-COMMENT", "SYNTHETIC-TRAILER-GPS", "Exif", "Photoshop"]) expect(containsText(out, t)).toBe(false);
    expect(indexOfSub(out, ENTROPY)).toBeGreaterThan(0); // scan data untouched, including the byte stuffing and the restart marker
    expect(containsText(out, "ICC_PROFILE")).toBe(true); // colour profile kept
    expect([out[0], out[1], out[out.length - 2], out[out.length - 1]]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    expect(out.length).toBeLessThan(src.length);
  });
  it("keeps the orientation so a rotated photo still displays upright, as a minimal EXIF block with nothing else", () => {
    const out = stripJpegMetadata(syntheticJpeg({ orientation: 6 }));
    expect(containsText(out, "SYNTHETIC-GPS")).toBe(false);
    const i = indexOfSub(out, Uint8Array.of(0x45, 0x78, 0x69, 0x66, 0, 0)); // "Exif\0\0"
    expect(i).toBeGreaterThan(0);
    const tiff = out.subarray(i + 6);
    expect(Array.from(tiff.subarray(0, 4))).toEqual([0x4d, 0x4d, 0, 0x2a]);
    expect(Array.from(tiff.subarray(8, 10))).toEqual([0, 1]); // exactly one IFD entry
    expect(Array.from(tiff.subarray(10, 12))).toEqual([0x01, 0x12]); expect(tiff[19]).toBe(6);
    // stripping twice is stable (idempotent)
    expect(Array.from(stripJpegMetadata(out))).toEqual(Array.from(out));
  });
  it("a default orientation adds no EXIF block at all", () => { expect(containsText(stripJpegMetadata(syntheticJpeg({ orientation: 1 })), "Exif")).toBe(false); });
  it("malformed or truncated input fails closed with MIME_NOT_ALLOWED", () => {
    const good = syntheticJpeg({ trailer: false });
    for (const bad of [new Uint8Array(), Uint8Array.of(1, 2, 3, 4), good.subarray(0, 20), good.subarray(0, good.length - 2), Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0x00, 0x01)]) {
      expect(() => stripJpegMetadata(bad)).toThrow(CaptureError);
      try { stripJpegMetadata(bad); } catch (e) { expect((e as CaptureError).code).toBe("MIME_NOT_ALLOWED"); }
    }
  });
});

describe("PNG metadata stripping", () => {
  it("removes text, EXIF and time chunks and keeps critical and density chunks", () => {
    const src = syntheticPng(); const out = stripPngMetadata(src);
    for (const t of ["tEXt", "eXIf", "tIME", "SYNTHETIC"]) expect(containsText(out, t)).toBe(false);
    for (const t of ["IHDR", "pHYs", "IDAT", "IEND"]) expect(containsText(out, t)).toBe(true);
    expect(Array.from(out.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });
  it("fails closed on a bad signature or a file without IEND", () => {
    expect(() => stripPngMetadata(syntheticJpeg())).toThrow(CaptureError);
    expect(() => stripPngMetadata(syntheticPng().subarray(0, 60))).toThrow(CaptureError);
  });
  it("only JPEG and PNG are stripped in the SDK; PDF, HEIC and WebP are left to the server", () => {
    expect(["image/jpeg", "image/png"].every(canStripInSdk)).toBe(true);
    expect(["application/pdf", "image/heic", "image/webp", "application/dicom"].some(canStripInSdk)).toBe(false);
  });
});

describe("resumable chunk plan", () => {
  it("covers the file exactly once with no overlap", () => {
    for (const size of [1, 65535, 65536, 1_000_000, 1024 * 1024, 5 * 1024 * 1024 + 17]) {
      const plan = planChunks(size);
      expect(plan.reduce((n, c) => n + c.length, 0)).toBe(size);
      plan.forEach((c, i) => { expect(c.index).toBe(i); expect(c.offset).toBe(i === 0 ? 0 : plan[i - 1].offset + plan[i - 1].length); });
    }
    expect(planChunks(DEFAULT_CHUNK_BYTES * 2 + 1)).toHaveLength(3);
  });
  it("never plans more than the per-part request cap", () => { expect(planChunks(MIN_CHUNK_BYTES * (MAX_CHUNKS_PER_PART + 50), MIN_CHUNK_BYTES).length).toBeLessThanOrEqual(MAX_CHUNKS_PER_PART); });
  it("rejects an empty file and a too-small chunk size", () => {
    expect(() => planChunks(0)).toThrow(CaptureError); expect(() => planChunks(10, 10)).toThrow(CaptureError); expect(() => planChunks(1.5)).toThrow(CaptureError);
  });
  it("lists what the server still needs and ignores unknown indexes", () => {
    const plan = planChunks(MIN_CHUNK_BYTES * 4, MIN_CHUNK_BYTES);
    expect(remainingChunks(plan, [0, 2, 99]).map((c) => c.index)).toEqual([1, 3]);
    expect(remainingChunks(plan, [])).toHaveLength(4);
  });
});

const sessionPage = (store: MemoryStore, data: Uint8Array, over: Partial<SessionPage> = {}): SessionPage => ({ pageId: `pg-${store.count}`, file: store.add("req-1", data), mime: "image/jpeg", byteSize: data.length, origin: "NATIVE_SCANNER", edits: NO_EDITS, ...over });
const input = (mode: CaptureMode, pages: SessionPage[]) => ({ requestId: "req-1", mode, adapterId: "android-mlkit" as const, pages });

describe("upload preparation: document modes make a sanitised DELIVERY copy", () => {
  it.each(DOC_MODES.filter((m) => !MODE_POLICIES[m].retainOriginalAlongside))("%s: the uploaded bytes are the stripped copy, the original is superseded, hashes match the delivered bytes", async (mode) => {
    const store = new MemoryStore(); const src = syntheticJpeg({ orientation: 3 });
    const page = sessionPage(store, src);
    const prep = await prepareUpload(input(mode, [page]), { store, clock: new FakeClock() });
    const part = prep.parts[0];
    expect(part.role).toBe("DELIVERY_COPY"); expect(part.metadataStrippedBySdk).toBe(true);
    const delivered = await store.read(part.file, 0, part.byteSize);
    expect(containsText(delivered, "SYNTHETIC-GPS")).toBe(false);
    expect(part.sha256).toBe(sha(delivered)); expect(part.byteSize).toBe(delivered.length);
    expect(part.file.handle).not.toBe(page.file.handle);
    expect(prep.supersededFiles.map((f) => f.handle)).toEqual([page.file.handle]); // the GPS-carrying original is not kept
    expect(prep.deliveryFiles.map((f) => f.handle)).toEqual([part.file.handle]);
    expect(prep.retainedOriginals).toEqual([]);
    expect(prep.metadata.transforms).toEqual([{ op: "METADATA_STRIP", by: "SDK_OPTIMISER" }]);
    expect(prep.metadata.originalRetained).toBe(false);
    expect(prep.clientChecksAreHintsOnly).toBe(true);
  });
  it("consent and historical records keep the unmodified original as a separate part", async () => {
    for (const mode of ["CONSENT_DOCUMENT", "HISTORICAL_RECORD"] as const) {
      const store = new MemoryStore(); const src = syntheticJpeg();
      const page = sessionPage(store, src);
      const prep = await prepareUpload(input(mode, [page]), { store });
      expect(prep.retainedOriginals).toHaveLength(1);
      expect(prep.retainedOriginals[0]).toMatchObject({ role: "ORIGINAL_AS_CAPTURED", sha256: sha(src), metadataStrippedBySdk: false });
      expect(prep.retainedOriginals[0].file.handle).toBe(page.file.handle);
      expect(prep.supersededFiles).toEqual([]);
      expect(prep.metadata.originalRetained).toBe(true);
      expect(prep.parts[0].sha256).not.toBe(sha(src));
    }
  });
  it("file names are generated and carry nothing from the person or the document", async () => {
    const store = new MemoryStore();
    const prep = await prepareUpload(input("ID_DOCUMENT", [sessionPage(store, syntheticJpeg()), sessionPage(store, syntheticPng(), { mime: "image/png" }), sessionPage(store, bytes(100), { mime: "application/pdf" })]), { store });
    expect(prep.parts.map((p) => p.filename)).toEqual(["page-001.jpg", "page-002.png", "page-003.pdf"]);
  });
  it("a PDF is delivered as is and flagged for server-side stripping", async () => {
    const store = new MemoryStore(); const pdf = bytes(500);
    const page = sessionPage(store, pdf, { mime: "application/pdf" });
    const prep = await prepareUpload(input("DOCUMENT_SCAN", [page]), { store });
    expect(prep.parts[0]).toMatchObject({ metadataStrippedBySdk: false, role: "DELIVERY_COPY", sha256: sha(pdf) });
    expect(prep.parts[0].file.handle).toBe(page.file.handle);
    expect(prep.supersededFiles).toEqual([]); expect(prep.metadata.transforms).toEqual([]);
  });
  it("a corrupt image is refused and leaves no partial copy behind", async () => {
    const store = new MemoryStore();
    const good = sessionPage(store, syntheticJpeg()); const bad = sessionPage(store, bytes(40));
    const before = store.count;
    await expect(prepareUpload(input("DOCUMENT_SCAN", [good, bad]), { store })).rejects.toMatchObject({ code: "MIME_NOT_ALLOWED" });
    expect(store.count).toBe(before); // the first page's delivery copy was removed
  });
  it("pending edits without an applier are refused; with one they are applied before stripping and recorded", async () => {
    const store = new MemoryStore();
    const page = sessionPage(store, syntheticJpeg(), { edits: { rotation: 1 } });
    await expect(prepareUpload(input("DOCUMENT_SCAN", [page]), { store })).rejects.toMatchObject({ code: "DEVICE_UNSUPPORTED" });
    const applier: EditApplier = { apply: async ({ file, mime, edits }) => { expect(edits.rotation).toBe(1); const b = await store.read(file, 0, 10_000); const out = store.add("req-1", b); return { file: out, mime, byteSize: b.length }; } };
    const prep = await prepareUpload(input("DOCUMENT_SCAN", [page]), { store, editApplier: applier });
    expect(prep.metadata.transforms).toEqual(expect.arrayContaining([{ op: "ROTATE", by: "SDK_OPTIMISER" }, { op: "METADATA_STRIP", by: "SDK_OPTIMISER" }]));
    expect(prep.supersededFiles).toHaveLength(2); // the original and the edited intermediate
    expect(prep.deliveryFiles).toHaveLength(1);
  });
});

describe("upload preparation: every other mode never changes a byte", () => {
  it.each(NON_DOC)("%s: uploaded as captured, same file, same bytes, not stripped, nothing superseded, no transformation recorded", async (mode) => {
    const store = new MemoryStore(); const src = syntheticJpeg({ orientation: 6 });
    const page = sessionPage(store, src);
    const writes = jest.spyOn(store, "write");
    const prep = await prepareUpload(input(mode, [page]), { store });
    expect(writes).not.toHaveBeenCalled();
    expect(prep.parts[0].file.handle).toBe(page.file.handle);
    expect(prep.parts[0]).toMatchObject({ role: "ORIGINAL_AS_CAPTURED", metadataStrippedBySdk: false, sha256: sha(src), byteSize: src.length });
    expect(containsText(await store.read(page.file, 0, src.length), "SYNTHETIC-GPS")).toBe(true); // original left exactly as captured
    expect(prep.supersededFiles).toEqual([]); expect(prep.deliveryFiles).toEqual([]);
    expect(prep.metadata.transforms).toEqual([]);
    expect(prep.metadata.compressionProfile).toBe("NONE");
    expect(prep.metadata.byteSizeAfter).toBe(prep.metadata.byteSizeBefore);
  });
  it.each(NON_DOC)("%s: a hand-built state with edits is a hard error", async (mode) => {
    const store = new MemoryStore();
    await expect(prepareUpload(input(mode, [sessionPage(store, syntheticJpeg(), { edits: { rotation: 2 } })]), { store, editApplier: { apply: jest.fn() } })).rejects.toMatchObject({ code: "TRANSFORMATION_FORBIDDEN" });
  });
});

describe("idempotency key and metadata", () => {
  it("is stable for the same session and content, different for other content, another session or another mode", async () => {
    const mk = async (data: Uint8Array, requestId = "req-1", mode: CaptureMode = "DOCUMENT_SCAN") => { const store = new MemoryStore(); return (await prepareUpload({ requestId, mode, adapterId: "web", pages: [sessionPage(store, data)] }, { store })).idempotencyKey; };
    const a = await mk(syntheticJpeg()); const b = await mk(syntheticJpeg());
    expect(a).toBe(b); expect(a).toMatch(/^kdc1-[0-9a-f]{64}$/);
    expect(await mk(syntheticJpeg({ entropy: [1, 2, 3] }))).not.toBe(a);
    expect(await mk(syntheticJpeg(), "req-2")).not.toBe(a);
    expect(await mk(syntheticJpeg(), "req-1", "ID_DOCUMENT")).not.toBe(a);
  });
  it("metadata contains only contract fields, the SDK version, sizes and counts, and no names or locations", async () => {
    const store = new MemoryStore();
    const prep = await prepareUpload(input("DOCUMENT_SCAN", [sessionPage(store, syntheticJpeg())]), { store, clock: new FakeClock() });
    expect(Object.keys(prep.metadata).sort()).toEqual(["adapterId", "byteSizeAfter", "byteSizeBefore", "compressionProfile", "contentSha256", "durationMs", "mode", "onDevice", "originalRetained", "pageCount", "sdkVersion", "transforms"]);
    expect(prep.metadata.sdkVersion).toBe("0.3.0"); expect(prep.metadata.onDevice).toBe(true); expect(prep.metadata.contentSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(prep)).not.toMatch(/SYNTHETIC|\.jpg"\s*:\s*"[^"]*\//);
  });
  it("refuses an empty page list", async () => { await expect(prepareUpload(input("DOCUMENT_SCAN", []), { store: new MemoryStore() })).rejects.toMatchObject({ code: "INTERNAL" }); });
});

/* ---------------------------------------------------------------- runner */

class FakeTarget implements UploadTarget {
  received = new Map<number, Set<number>>(); completes: unknown[] = []; failNext: unknown[] = []; statusThrows = false; puts = 0; seenBytes: Uint8Array[] = [];
  async status({ partIndex }: { partIndex: number }) { if (this.statusThrows) throw new Error("offline"); return [...(this.received.get(partIndex) ?? [])]; }
  async putChunk(i: Parameters<UploadTarget["putChunk"]>[0]) { this.puts++; const f = this.failNext.shift(); if (f) throw f; this.seenBytes.push(i.bytes); (this.received.get(i.partIndex) ?? this.received.set(i.partIndex, new Set()).get(i.partIndex)!).add(i.chunk.index); }
  async complete(i: unknown) { this.completes.push(i); }
}

describe("upload runner: chunks, retry, resume, cancel", () => {
  const prepare = async (size: number) => { const store = new MemoryStore(); const data = bytes(size, 9); const page = sessionPage(store, data, { mime: "application/pdf" }); return { store, data, prep: await prepareUpload(input("DOCUMENT_SCAN", [page]), { store, chunkBytes: MIN_CHUNK_BYTES }) }; };
  it("sends every chunk in order, reassembles to the original bytes, then completes once with the key", async () => {
    const { store, data, prep } = await prepare(MIN_CHUNK_BYTES * 2 + 100); const t = new FakeTarget(); const progress: number[] = [];
    const r = await runUpload(prep, store, t, { onProgress: (s) => progress.push(s) });
    expect(r).toEqual({ status: "DONE" });
    expect(Buffer.concat(t.seenBytes.map((b) => Buffer.from(b)))).toEqual(Buffer.from(data));
    expect(t.completes).toHaveLength(1); expect(t.completes[0]).toMatchObject({ idempotencyKey: prep.idempotencyKey, mode: "DOCUMENT_SCAN" });
    expect(progress[progress.length - 1]).toBe(3);
  });
  it("retries a transient failure with backoff and succeeds", async () => {
    const { store, prep } = await prepare(MIN_CHUNK_BYTES); const t = new FakeTarget(); t.failNext = [new Error("net"), new Error("net")];
    const sleeps: number[] = [];
    expect(await runUpload(prep, store, t, { maxAttempts: 3, baseDelayMs: 100, sleep: async (ms) => { sleeps.push(ms); } })).toEqual({ status: "DONE" });
    expect(sleeps).toEqual([100, 200]);
  });
  it("gives up after the attempts, as a RETRYABLE structured error with no message text", async () => {
    const { store, prep } = await prepare(MIN_CHUNK_BYTES); const t = new FakeTarget(); t.failNext = [new Error("secret host 10.0.0.1"), new Error("x"), new Error("x")];
    const r = await runUpload(prep, store, t, { maxAttempts: 3, sleep: async () => undefined });
    expect(r).toMatchObject({ status: "FAILED", error: { code: "INTERNAL", retryable: true, phase: "UPLOAD" } });
    expect(JSON.stringify(r)).not.toContain("10.0.0.1"); expect(t.completes).toEqual([]);
  });
  it("a permanent refusal (retryable false) is not retried", async () => {
    const { store, prep } = await prepare(MIN_CHUNK_BYTES); const t = new FakeTarget(); t.failNext = [Object.assign(new Error("403"), { retryable: false })];
    const r = await runUpload(prep, store, t, { maxAttempts: 5, sleep: async () => undefined });
    expect(r).toMatchObject({ status: "FAILED", error: { retryable: false } }); expect(t.puts).toBe(1);
  });
  it("resumes: a second run sends only the chunks the server does not have", async () => {
    const { store, prep } = await prepare(MIN_CHUNK_BYTES * 3); const t = new FakeTarget();
    t.received.set(0, new Set([0, 1])); // the server already holds chunks 0 and 1 of 3
    const r = await runUpload(prep, store, t);
    expect(r).toEqual({ status: "DONE" }); expect(t.puts).toBe(1); expect(t.seenBytes[0].length).toBe(MIN_CHUNK_BYTES);
  });
  it("works when the status call fails (offline start): everything is sent, the key keeps it idempotent", async () => {
    const { store, prep } = await prepare(MIN_CHUNK_BYTES * 2); const t = new FakeTarget(); t.statusThrows = true;
    expect(await runUpload(prep, store, t)).toEqual({ status: "DONE" }); expect(t.puts).toBe(2);
  });
  it("cancel before or during the send returns CANCELLED and does not complete", async () => {
    const { store, prep } = await prepare(MIN_CHUNK_BYTES * 2); const t = new FakeTarget();
    const ac = new AbortController(); ac.abort();
    expect(await runUpload(prep, store, t, { signal: ac.signal })).toEqual({ status: "CANCELLED" });
    const t2 = new FakeTarget(); t2.failNext = [Object.assign(new Error("a"), { name: "AbortError" })];
    expect(await runUpload(prep, store, t2)).toEqual({ status: "CANCELLED" }); expect(t2.completes).toEqual([]);
  });
  it("uploads retained originals after the delivery parts, with their role", async () => {
    const store = new MemoryStore(); const prep = await prepareUpload(input("CONSENT_DOCUMENT", [sessionPage(store, syntheticJpeg())]), { store }); const t = new FakeTarget();
    await runUpload(prep, store, t);
    expect((t.completes[0] as { parts: { role: string }[] }).parts.map((p) => p.role)).toEqual(["DELIVERY_COPY", "ORIGINAL_AS_CAPTURED"]);
  });
});

