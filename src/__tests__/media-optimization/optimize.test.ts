import { MAX_ATTEMPTS, optimizeImage } from "../../../packages/media-optimization/src";
import type { MediaEvent } from "../../../packages/media-optimization/src";
import { config, fakeEncoder, photo } from "./helpers";

describe("gates, in order", () => {
  it("kill switch OFF: nothing is read or encoded, result says disabled", async () => {
    const enc = fakeEncoder(4000, 3000);
    expect(await optimizeImage(config(enc, { isEnabled: false }), "src", photo())).toEqual({ status: "disabled" });
    expect(enc.calls).toHaveLength(0);
    expect(await optimizeImage(config(enc, { isEnabled: undefined }), "src", photo({ width: 100, height: 100, bytes: 1000, metadata: "none" }))).toMatchObject({ status: "unchanged" });
    expect(await optimizeImage(config(enc, { isEnabled: null }), "src", photo({ width: 100, height: 100, bytes: 1000, metadata: "none" }))).toMatchObject({ status: "unchanged" });
  });
  it("clinical originals are never encoded, even when the input is otherwise invalid", async () => {
    const enc = fakeEncoder(4000, 3000);
    for (const mediaClass of ["clinical_original", "dermatology", "dicom", "constructor"]) {
      expect(await optimizeImage(config(enc), "src", photo({ mediaClass }))).toEqual({ status: "unchanged", reason: "CLINICAL_ORIGINAL" });
      expect(await optimizeImage(config(enc), "src", photo({ mediaClass, width: -1, mime: "application/pdf" }))).toEqual({ status: "unchanged", reason: "CLINICAL_ORIGINAL" });
    }
    expect(enc.calls).toHaveLength(0);
  });
  it("kill switch is checked before the clinical gate", async () => { expect(await optimizeImage(config(null, { isEnabled: false }), "s", photo({ mediaClass: "clinical_original" }))).toEqual({ status: "disabled" }); });
  it("unsupported media types and invalid input are reported with a code, no encoder call", async () => {
    const enc = fakeEncoder(4000, 3000);
    expect(await optimizeImage(config(enc), "src", photo({ mime: "image/gif" }))).toEqual({ status: "unsupported", reason: "MIME_NOT_SUPPORTED" });
    expect(await optimizeImage(config(enc), "src", photo({ width: 0 }))).toEqual({ status: "invalid", reason: "BAD_DIMENSIONS" });
    expect(await optimizeImage(config(enc), "src", photo({ bytes: 70 * 1024 * 1024 }))).toEqual({ status: "invalid", reason: "SOURCE_TOO_LARGE" });
    expect(await optimizeImage(config(enc), "", photo())).toEqual({ status: "invalid", reason: "BAD_SOURCE_REF" });
    expect(enc.calls).toHaveLength(0);
  });
  it("a clean photo inside the budget is returned unchanged without the encoder (and without a port)", async () => {
    expect(await optimizeImage(config(null), "src", photo({ width: 1600, height: 1200, bytes: 900_000, metadata: "none" }))).toEqual({ status: "unchanged", reason: "ALREADY_WITHIN_BUDGET" });
  });
  it("no encoder port: explicit unsupported, never a fake result", async () => {
    expect(await optimizeImage(config(null), "src", photo())).toEqual({ status: "unsupported", reason: "NO_ENCODER" });
    expect(await optimizeImage({ isEnabled: true, ports: {} as never }, "src", photo())).toEqual({ status: "unsupported", reason: "NO_ENCODER" });
  });
});

describe("encode request", () => {
  it("first attempt uses the plan: profile edge, start quality, jpeg, metadata stripped, orientation applied", async () => {
    const enc = fakeEncoder(4000, 3000);
    const r = await optimizeImage(config(enc), "src", photo());
    expect(enc.calls[0]).toEqual({ longEdgePx: 2048, quality: 0.85, outputMime: "image/jpeg", stripMetadata: true, applyOrientation: true });
    expect(r).toMatchObject({ status: "optimized", ref: "out-1", width: 2048, height: 1536, outputMime: "image/jpeg", attempts: 1 });
    expect(r.bytes).toBe(Math.floor(2048 * 1536 * 0.85 * 0.5));
    expect(enc.released).toEqual([]);
  });
  it("the source reference is passed through untouched", async () => {
    const seen: string[] = []; const enc = fakeEncoder(4000, 3000);
    await optimizeImage({ isEnabled: true, ports: { encode: async (s, q) => { seen.push(s); return enc.encode(s, q); } } }, "ph://asset/42", photo());
    expect(seen).toEqual(["ph://asset/42"]);
  });
  it("network caps lower the first request", async () => {
    const enc = fakeEncoder(4000, 3000);
    await optimizeImage(config(enc), "src", photo(), { maxLongEdgePx: 1280, quality: 0.7, targetBytes: 900_000 });
    expect(enc.calls[0]).toMatchObject({ longEdgePx: 1280, quality: 0.7 });
  });
});

describe("step-down loop", () => {
  it("lowers quality by 0.1 until the target is met, releasing every rejected attempt", async () => {
    const enc = fakeEncoder(4000, 3000, 0.7);
    const r = await optimizeImage(config(enc), "src", photo());
    expect(enc.calls.map((c) => c.quality)).toEqual([0.85, 0.75, 0.65]);
    expect(enc.calls.every((c) => c.longEdgePx === 2048)).toBe(true);
    expect(r).toMatchObject({ status: "optimized", ref: "out-3", attempts: 3 });
    expect(enc.released).toEqual(["out-1", "out-2"]);
  });
  it("quality never goes below the minimum; then the edge shrinks by 0.8 down to the minimum edge", async () => {
    const enc = fakeEncoder(4000, 3000, 6);
    const r = await optimizeImage(config(enc), "src", photo());
    expect(enc.calls.map((c) => [c.longEdgePx, c.quality])).toEqual([[2048, 0.85], [2048, 0.75], [2048, 0.65], [2048, 0.6], [1638, 0.6], [1310, 0.6], [1048, 0.6], [1024, 0.6]]);
    expect(enc.calls.every((c) => c.quality >= 0.6 && c.longEdgePx >= 1024)).toBe(true);
    expect(r.status).not.toBe("optimized");
  });
  it("stops at the attempt cap even if the ladder is longer", async () => {
    const enc = fakeEncoder(40000, 30000, 6);
    await optimizeImage(config(enc), "src", photo({ width: 10000, height: 10000, bytes: 60_000_000, mediaClass: "attachment" }), { maxLongEdgePx: 2048 });
    expect(enc.calls.length).toBeLessThanOrEqual(MAX_ATTEMPTS);
  });
  it("ends above the target but within twice the target: best effort, the smallest attempt, the others released", async () => {
    const enc = fakeEncoder(4000, 3000, 4);
    const r = await optimizeImage(config(enc), "src", photo());
    expect(r.status).toBe("best_effort");
    const last = enc.calls.length;
    expect(r.ref).toBe(`out-${last}`);
    expect(r.bytes!).toBeGreaterThan(1_500_000); expect(r.bytes!).toBeLessThanOrEqual(3_000_000);
    expect(enc.released).toEqual(Array.from({ length: last - 1 }, (_, i) => `out-${i + 1}`));
  });
  it("above twice the target: too_large and nothing is kept", async () => {
    const enc = fakeEncoder(4000, 3000, 8);
    const r = await optimizeImage(config(enc), "src", photo());
    expect(r).toMatchObject({ status: "too_large", reason: "OVER_HARD_CAP" });
    expect(r.ref).toBeUndefined();
    expect(enc.released).toHaveLength(enc.calls.length);
  });
  it("png with alpha shrinks the edge only and keeps png", async () => {
    const enc = fakeEncoder(3000, 3000, 1);
    const r = await optimizeImage(config(enc), "src", photo({ mime: "image/png", hasAlpha: true, width: 3000, height: 3000, bytes: 9_000_000 }));
    expect(enc.calls.every((c) => c.outputMime === "image/png" && c.quality === 1)).toBe(true);
    expect(enc.calls.map((c) => c.longEdgePx)).toEqual([2048, 1638, 1310, 1048]);
    expect(r).toMatchObject({ status: "optimized", outputMime: "image/png", attempts: 4 });
  });
  it("a smaller target from the network budget is honoured, a larger one is not", async () => {
    const enc = fakeEncoder(4000, 3000, 0.7);
    const r = await optimizeImage(config(enc), "src", photo(), { targetBytes: 2_000_000 });
    expect(r).toMatchObject({ status: "optimized", attempts: 3 });
    const r2 = await optimizeImage(config(fakeEncoder(4000, 3000, 0.7)), "src", photo(), { targetBytes: 1_000_000 });
    expect(r2.attempts).toBeGreaterThan(1);
  });
});

describe("step-down boundaries and exact ladders", () => {
  const constant = (bytes: number) => { const released: string[] = []; const calls: number[] = []; let n = 0; return { released, calls, ports: { encode: async (_s: string, q: { longEdgePx: number }) => { n += 1; calls.push(q.longEdgePx); return { ref: `c${n}`, bytes, width: 100, height: 100 }; }, release: (r: string) => { released.push(r); } } }; };
  it("exactly the target is optimized on the first attempt", async () => {
    const c = constant(1_500_000);
    expect(await optimizeImage({ isEnabled: true, ports: c.ports }, "s", photo())).toMatchObject({ status: "optimized", attempts: 1, ref: "c1" });
  });
  it("exactly twice the target is best effort, one byte more is too large", async () => {
    const a = constant(3_000_000);
    const r = await optimizeImage({ isEnabled: true, ports: a.ports }, "s", photo());
    expect(r).toMatchObject({ status: "best_effort", ref: "c1" });
    expect(a.released).toEqual(a.calls.slice(1).map((_, i) => `c${i + 2}`));
    const b = constant(3_000_001);
    expect(await optimizeImage({ isEnabled: true, ports: b.ports }, "s", photo())).toMatchObject({ status: "too_large" });
  });
  it("a tie keeps the earlier output and releases the later one", async () => {
    const c = constant(2_000_000);
    const r = await optimizeImage({ isEnabled: true, ports: c.ports }, "s", photo());
    expect(r.ref).toBe("c1");
    expect(c.released).not.toContain("c1");
    expect(c.released).toHaveLength(c.calls.length - 1);
  });
  it("quality ladder has no floating point drift (cap 0.8 gives 0.8, 0.7, 0.6)", async () => {
    const c = constant(9_000_000); const qs: number[] = [];
    await optimizeImage({ isEnabled: true, ports: { encode: async (_s, q) => { qs.push(q.quality); return c.ports.encode(_s, q); } } }, "s", photo(), { quality: 0.8 });
    expect(qs.slice(0, 4)).toEqual([0.8, 0.7, 0.6, 0.6]);
  });
  it("edge ladder rounds down (avatar, cap 507: 507, 405, 324, 259, 256)", async () => {
    const c = constant(9_000_000);
    await optimizeImage({ isEnabled: true, ports: c.ports }, "s", photo({ mediaClass: "avatar" }), { maxLongEdgePx: 507 });
    expect(c.calls.filter((_, i) => i >= 0).filter((e, i, a) => a.indexOf(e) === i)).toEqual([507, 405, 324, 259, 256]);
  });
});

describe("encoder output is verified, failures are codes", () => {
  it("a malformed output that carries a reference is still released", async () => {
    const released: string[] = [];
    const r = await optimizeImage({ isEnabled: true, ports: { encode: async () => ({ ref: "tmp-1", bytes: 0, width: 10, height: 10 }), release: (x) => { released.push(x); } } }, "s", photo());
    expect(r).toEqual({ status: "failed", reason: "BAD_ENCODER_OUTPUT" });
    expect(released).toEqual(["tmp-1"]);
  });
  const bad = (out: unknown) => ({ isEnabled: true, ports: { encode: async () => out as never, release: () => {} } });
  it("rejects malformed output (no ref, zero or fractional bytes, bad dimensions, an edge above the request)", async () => {
    for (const out of [null, {}, { ref: "", bytes: 10, width: 10, height: 10 }, { ref: "r", bytes: 0, width: 10, height: 10 }, { ref: "r", bytes: 1.5, width: 10, height: 10 }, { ref: "r", bytes: 10, width: 0, height: 10 }, { ref: "r", bytes: 10, width: 10, height: -1 }, { ref: "r", bytes: 10, width: 4000, height: 10 }, { ref: 5, bytes: 10, width: 10, height: 10 }])
      expect(await optimizeImage(bad(out), "src", photo())).toEqual({ status: "failed", reason: "BAD_ENCODER_OUTPUT" });
  });
  it("an encoder that throws gives ENCODER_FAILED and releases earlier attempts", async () => {
    const enc = fakeEncoder(4000, 3000, 0.7); let n = 0;
    const r = await optimizeImage({ isEnabled: true, ports: { encode: async (s, q) => { n += 1; if (n === 3) throw new Error("secret path /x"); return enc.encode(s, q); }, release: enc.release } }, "src", photo());
    expect(r).toEqual({ status: "failed", reason: "ENCODER_FAILED" });
    expect(enc.released).toEqual(["out-1", "out-2"]);
  });
  it("a throwing release port never changes the outcome", async () => {
    const enc = fakeEncoder(4000, 3000, 0.7);
    const r = await optimizeImage({ isEnabled: true, ports: { encode: enc.encode, release: () => { throw new Error("x"); } } }, "src", photo());
    expect(r.status).toBe("optimized");
    const r2 = await optimizeImage({ isEnabled: true, ports: { encode: enc.encode, release: async () => { throw new Error("x"); } } }, "src", photo());
    expect(r2.status).toBe("optimized");
  });
  it("works without a release port", async () => {
    const enc = fakeEncoder(4000, 3000, 0.7);
    expect((await optimizeImage({ isEnabled: true, ports: { encode: enc.encode } }, "src", photo())).status).toBe("optimized");
  });
});

describe("events carry codes and counts only", () => {
  it("one event per call, no source reference, no sizes of a person's data, throwing sink ignored", async () => {
    const events: MediaEvent[] = []; const enc = fakeEncoder(4000, 3000, 0.7);
    await optimizeImage(config(enc, { onEvent: (e) => events.push(e) }), "ph://private/IMG_john_clinic.jpg", photo());
    expect(events).toEqual([{ type: "media.optimize", status: "optimized", attempts: 3 }]);
    expect(JSON.stringify(events)).not.toMatch(/john|ph:|IMG_/);
    const ev2: MediaEvent[] = [];
    await optimizeImage(config(null, { onEvent: (e) => ev2.push(e) }), "s", photo());
    await optimizeImage(config(null, { isEnabled: false, onEvent: (e) => ev2.push(e) }), "s", photo());
    await optimizeImage(config(null, { onEvent: (e) => ev2.push(e) }), "s", photo({ mediaClass: "clinical_original" }));
    expect(ev2).toEqual([{ type: "media.optimize", status: "unsupported", reason: "NO_ENCODER" }, { type: "media.optimize", status: "disabled" }, { type: "media.optimize", status: "unchanged", reason: "CLINICAL_ORIGINAL" }]);
    const r = await optimizeImage(config(null, { isEnabled: false, onEvent: () => { throw new Error("sink"); } }), "s", photo());
    expect(r).toEqual({ status: "disabled" });
  });
  it("encoder error text never leaks into the result", async () => {
    const r = await optimizeImage({ isEnabled: true, ports: { encode: async () => { throw new Error("/Users/x/secret.jpg"); } } }, "s", photo());
    expect(JSON.stringify(r)).not.toMatch(/secret|Users/);
  });
});
