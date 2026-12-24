import { BASE_BUDGETS, STATIC_BUDGET, MIN_CHUNK_BYTES, applyDataSaver, budgetFor, imageTreatment, isDataSaver, shouldDeferUpload, CONNECTION_CLASSES, type TransferBudget } from "../../../packages/network-adaptation/src";

const sizeFields = ["chunkBytes", "maxConcurrentTransfers", "maxRequestBytes", "imageMaxLongEdgePx", "imageQuality", "implicitDownloadMaxBytes"] as const;

describe("budget ordering", () => {
  it("every size field is monotonic FAST >= MODERATE >= UNKNOWN >= SLOW", () => {
    const order = ["FAST", "MODERATE", "UNKNOWN", "SLOW"] as const;
    for (const f of sizeFields) for (let i = 0; i < order.length - 1; i++) expect(BASE_BUDGETS[order[i]][f]).toBeGreaterThanOrEqual(BASE_BUDGETS[order[i + 1]][f]);
  });
  it("UNKNOWN is never more generous than MODERATE in any way", () => {
    const u = BASE_BUDGETS.UNKNOWN, m = BASE_BUDGETS.MODERATE;
    for (const f of sizeFields) expect(u[f]).toBeLessThanOrEqual(m[f]);
    expect(u.requestTimeoutMs).toBeGreaterThanOrEqual(m.requestTimeoutMs - 0);
    expect(u.allowPrefetch && !m.allowPrefetch).toBe(false);
    expect(u.allowAutoplay && !m.allowAutoplay).toBe(false);
  });
  it("only FAST prefetches or autoplays", () => {
    for (const c of CONNECTION_CLASSES) { const b = BASE_BUDGETS[c]; expect(b.allowPrefetch).toBe(c === "FAST"); expect(b.allowAutoplay).toBe(c === "FAST"); }
  });
  it("slower classes wait longer for a response", () => { expect(BASE_BUDGETS.SLOW.requestTimeoutMs).toBeGreaterThan(BASE_BUDGETS.FAST.requestTimeoutMs); });
  it("chunk sizes respect the Document Capture floor (64 KiB) and are whole numbers", () => {
    for (const c of CONNECTION_CLASSES) { const b = BASE_BUDGETS[c]; expect(b.chunkBytes).toBeGreaterThanOrEqual(MIN_CHUNK_BYTES); expect(Number.isInteger(b.chunkBytes)).toBe(true); }
    expect(MIN_CHUNK_BYTES).toBe(65536);
  });
  it("offline allows no transfers and never a concurrency above zero", () => {
    expect(BASE_BUDGETS.OFFLINE.transfersAllowed).toBe(false); expect(BASE_BUDGETS.OFFLINE.maxConcurrentTransfers).toBe(0);
    for (const c of CONNECTION_CLASSES.filter((x) => x !== "OFFLINE")) expect(BASE_BUDGETS[c].transfersAllowed).toBe(true);
  });
  it("STATIC_BUDGET equals the current Document Capture runner defaults (1 MiB chunks, 3 attempts, 500 ms)", () => {
    expect(STATIC_BUDGET.chunkBytes).toBe(1024 * 1024); expect(STATIC_BUDGET.retry.maxAttempts).toBe(3); expect(STATIC_BUDGET.retry.baseMs).toBe(500);
  });
  it("every retry policy is sane", () => {
    for (const b of [...CONNECTION_CLASSES.map((c) => BASE_BUDGETS[c]), STATIC_BUDGET]) { expect(b.retry.maxAttempts).toBeGreaterThanOrEqual(1); expect(b.retry.baseMs).toBeGreaterThan(0); expect(b.retry.maxMs).toBeGreaterThanOrEqual(b.retry.baseMs); }
  });
});

describe("data saver", () => {
  it("platform hints apply on AUTO; the user's choice wins both ways", () => {
    expect(isDataSaver({})).toBe(false);
    expect(isDataSaver({ saveData: true })).toBe(true);
    expect(isDataSaver({ metered: true })).toBe(true);
    expect(isDataSaver({ saveData: null, metered: null })).toBe(false); // unknown hint is not a request
    expect(isDataSaver({ preference: "DATA_SAVER" })).toBe(true);
    expect(isDataSaver({ preference: "FULL", saveData: true, metered: true })).toBe(false);
  });
  it("never increases any limit, and turns off prefetch and autoplay", () => {
    for (const c of CONNECTION_CLASSES) {
      const b = BASE_BUDGETS[c], d = applyDataSaver(b);
      for (const f of sizeFields) expect(d[f]).toBeLessThanOrEqual(b[f]);
      expect(d.allowPrefetch).toBe(false); expect(d.allowAutoplay).toBe(false);
      expect(d.chunkBytes).toBeGreaterThanOrEqual(MIN_CHUNK_BYTES);
      expect(d.imageQuality).toBeGreaterThanOrEqual(0.5);
      expect(d.transfersAllowed).toBe(b.transfersAllowed);
      expect(d.deferUploadsAboveBytes).not.toBeNull();
    }
  });
  it("FULL preference does not make UNKNOWN or SLOW faster", () => {
    expect(budgetFor({ connection: "UNKNOWN", preference: "FULL" })).toEqual(BASE_BUDGETS.UNKNOWN);
    expect(budgetFor({ connection: "SLOW", preference: "FULL", saveData: true })).toEqual(BASE_BUDGETS.SLOW);
  });
  it("budgetFor combines class and saver", () => {
    expect(budgetFor({ connection: "FAST" })).toEqual(BASE_BUDGETS.FAST);
    expect(budgetFor({ connection: "FAST", saveData: true })).toEqual(applyDataSaver(BASE_BUDGETS.FAST));
    expect(budgetFor({ connection: "bogus" as never })).toEqual(BASE_BUDGETS.UNKNOWN);
  });
});

describe("upload deferral", () => {
  const MiB = 1024 * 1024;
  it("offline always defers", () => { expect(shouldDeferUpload(BASE_BUDGETS.OFFLINE, { bytes: 1, urgent: true })).toBe(true); });
  it("slow connections defer large uploads, not small or urgent ones", () => {
    expect(shouldDeferUpload(BASE_BUDGETS.SLOW, { bytes: 20 * MiB })).toBe(true);
    expect(shouldDeferUpload(BASE_BUDGETS.SLOW, { bytes: 20 * MiB, urgent: true })).toBe(false);
    expect(shouldDeferUpload(BASE_BUDGETS.SLOW, { bytes: 1 * MiB })).toBe(false);
  });
  it("fast connections never defer; data saver defers at 5 MiB", () => {
    expect(shouldDeferUpload(BASE_BUDGETS.FAST, { bytes: 500 * MiB })).toBe(false);
    expect(shouldDeferUpload(applyDataSaver(BASE_BUDGETS.FAST), { bytes: 6 * MiB })).toBe(true);
    expect(shouldDeferUpload(applyDataSaver(BASE_BUDGETS.FAST), { bytes: 4 * MiB })).toBe(false);
  });
});

describe("image treatment: the network never degrades a clinical original", () => {
  it("clinical originals are never transformed on any class, with or without data saver", () => {
    for (const c of CONNECTION_CLASSES) for (const saver of [false, true]) expect(imageTreatment("CLINICAL_ORIGINAL", budgetFor({ connection: c, saveData: saver }))).toEqual({ transform: false });
  });
  it("delivery copies follow the budget; previews are smaller", () => {
    const b: TransferBudget = BASE_BUDGETS.MODERATE;
    expect(imageTreatment("DELIVERY", b)).toEqual({ transform: true, maxLongEdgePx: b.imageMaxLongEdgePx, quality: b.imageQuality });
    const p = imageTreatment("PREVIEW", BASE_BUDGETS.FAST);
    expect(p.transform && p.maxLongEdgePx).toBeLessThanOrEqual(512);
    expect(p.transform && p.quality).toBeLessThanOrEqual(0.7);
  });
});
