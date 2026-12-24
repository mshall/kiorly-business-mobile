import { applyJitter, backoffDelayMs, createJitteredSleep, decideRetry, DEFAULT_BACKOFF, MAX_RETRY_AFTER_MS, type BackoffPolicy } from "../../../packages/network-adaptation/src";

const none: BackoffPolicy = { baseMs: 100, maxMs: 5000, factor: 2, jitter: "NONE", maxAttempts: 5 };

describe("backoffDelayMs", () => {
  it("doubles from the base and caps at maxMs", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((a) => backoffDelayMs(a, none))).toEqual([100, 200, 400, 800, 1600, 3200, 5000]);
  });
  it("matches the Document Capture runner formula (base * 2^(attempt-1)) when jitter is off", () => {
    for (let a = 1; a <= 5; a++) expect(backoffDelayMs(a, { ...none, baseMs: 500, maxMs: 1e9 })).toBe(500 * 2 ** (a - 1));
  });
  it("never overflows or returns NaN for absurd attempts", () => {
    for (const a of [1e9, Number.MAX_SAFE_INTEGER, Infinity, -Infinity, NaN, -5, 0, 0.4, 2.9]) {
      const d = backoffDelayMs(a, none); expect(Number.isFinite(d)).toBe(true); expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThanOrEqual(5000);
    }
    expect(backoffDelayMs(2.9, none)).toBe(200);
    expect(backoffDelayMs(-3, none)).toBe(100);
  });
  it("FULL jitter spreads over 0..delay, EQUAL over delay/2..delay, deterministic with an injected random", () => {
    const full = { ...none, jitter: "FULL" as const }; const equal = { ...none, jitter: "EQUAL" as const };
    expect(backoffDelayMs(3, full, () => 0)).toBe(0);
    expect(backoffDelayMs(3, full, () => 0.5)).toBe(200);
    expect(backoffDelayMs(3, full, () => 0.999999)).toBeLessThan(400);
    expect(backoffDelayMs(3, equal, () => 0)).toBe(200);
    expect(backoffDelayMs(3, equal, () => 0.999999)).toBeLessThan(400);
  });
  it("jitter stays within bounds for the real random and for hostile random functions", () => {
    for (let i = 0; i < 500; i++) { const d = backoffDelayMs(4, DEFAULT_BACKOFF); expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThanOrEqual(4000); }
    for (const r of [() => NaN, () => -1, () => 7, () => Infinity]) { const d = applyJitter(1000, "FULL", r); expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(1000); }
  });
  it("two clients with different randoms do not retry in lockstep", () => {
    const a = new Set(Array.from({ length: 50 }, () => backoffDelayMs(5, DEFAULT_BACKOFF)));
    expect(a.size).toBeGreaterThan(10);
  });
});

describe("createJitteredSleep (adopt in the Document Capture runner through its `sleep` option, no change to that package)", () => {
  it("uses the runner's computed delay as the upper bound", async () => {
    const calls: number[] = []; const sleep = createJitteredSleep(async (ms) => { calls.push(ms); }, { random: () => 0.5 });
    await sleep(1000); await sleep(4000);
    expect(calls).toEqual([500, 2000]);
  });
  it("caps absurd delays", async () => {
    const calls: number[] = []; const sleep = createJitteredSleep(async (ms) => { calls.push(ms); }, { jitter: "NONE", maxMs: 3000 });
    await sleep(10 ** 9);
    expect(calls).toEqual([3000]);
  });
});

describe("decideRetry", () => {
  const base = { attempt: 1, connection: "MODERATE" as const, failure: {}, idempotent: true, policy: none, random: () => 0.5 };

  it("retries with backoff", () => { expect(decideRetry({ ...base, policy: { ...none, jitter: "NONE" } })).toEqual({ action: "RETRY", delayMs: 100 }); });
  it("stops after maxAttempts", () => { expect(decideRetry({ ...base, attempt: 5 })).toEqual({ action: "GIVE_UP", reason: "ATTEMPTS_EXHAUSTED" }); });
  it("offline waits for the network and does not burn attempts", () => {
    expect(decideRetry({ ...base, connection: "OFFLINE", attempt: 99 })).toEqual({ action: "WAIT_FOR_NETWORK" });
  });
  it("respects retryable false and client errors", () => {
    expect(decideRetry({ ...base, failure: { retryable: false } })).toEqual({ action: "GIVE_UP", reason: "NOT_RETRYABLE" });
    for (const s of [400, 401, 403, 404, 409, 422]) expect(decideRetry({ ...base, failure: { httpStatus: s } })).toEqual({ action: "GIVE_UP", reason: "CLIENT_ERROR" });
    for (const s of [408, 425, 429, 500, 502, 503, 504]) expect(decideRetry({ ...base, failure: { httpStatus: s } }).action).toBe("RETRY");
  });
  it("never repeats a request that may have been applied unless it is idempotent (no repeated payments, prints, clinical writes)", () => {
    expect(decideRetry({ ...base, idempotent: false, failure: { httpStatus: 503 } })).toEqual({ action: "GIVE_UP", reason: "NOT_IDEMPOTENT" });
    expect(decideRetry({ ...base, idempotent: false, failure: {} })).toEqual({ action: "GIVE_UP", reason: "NOT_IDEMPOTENT" }); // timeout: unknown whether applied
    expect(decideRetry({ ...base, idempotent: false, failure: { sent: true } })).toEqual({ action: "GIVE_UP", reason: "NOT_IDEMPOTENT" });
    expect(decideRetry({ ...base, idempotent: false, failure: { sent: false } }).action).toBe("RETRY"); // never left the device
    expect(decideRetry({ ...base, idempotent: false, connection: "OFFLINE", failure: { sent: false } })).toEqual({ action: "WAIT_FOR_NETWORK" });
    expect(decideRetry({ ...base, idempotent: false, connection: "OFFLINE", failure: {} })).toEqual({ action: "GIVE_UP", reason: "NOT_IDEMPOTENT" });
  });
  it("Retry-After is a floor, clamped, and ignores nonsense", () => {
    const p = { ...base, policy: { ...none, jitter: "NONE" as const } };
    expect(decideRetry({ ...p, failure: { retryAfterMs: 4000 } })).toEqual({ action: "RETRY", delayMs: 4000 });
    expect(decideRetry({ ...p, failure: { retryAfterMs: 10 } })).toEqual({ action: "RETRY", delayMs: 100 });
    expect(decideRetry({ ...p, failure: { retryAfterMs: 10 ** 9 } })).toEqual({ action: "RETRY", delayMs: MAX_RETRY_AFTER_MS });
    for (const bad of [NaN, -5, Infinity, null]) expect(decideRetry({ ...p, failure: { retryAfterMs: bad as number } })).toEqual({ action: "RETRY", delayMs: 100 });
  });
});
