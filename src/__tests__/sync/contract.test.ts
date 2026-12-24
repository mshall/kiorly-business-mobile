import {
  BASE_REVISION_HEADER, CONFLICT_SCHEMA, CONTRACT_VERSION_HEADER, IDEMPOTENCY_KEY_HEADER, MAX_OP_AGE_MS, PROPOSED_IDEMPOTENCY_RETENTION_MS, REPLAYED_HEADER, REVISION_HEADER,
  buildSyncHeaders, classifyHttpResponse, effectiveResolutions, localConflict, parseConflictEnvelope, parseRetryAfter,
} from "../../../packages/sync/src";

describe("headers", () => {
  test("every request carries the idempotency key and the contract version; the base revision only when there is one", () => {
    expect(buildSyncHeaders({ idempotencyKey: "k-1234567890123456", baseRevision: null })).toEqual({ [IDEMPOTENCY_KEY_HEADER]: "k-1234567890123456", [CONTRACT_VERSION_HEADER]: "1" });
    expect(buildSyncHeaders({ idempotencyKey: "k-1234567890123456", baseRevision: "r7" })[BASE_REVISION_HEADER]).toBe("r7");
  });
  test("a key can never outlive its server-side record: the proposed retention is longer than the oldest operation the device replays", () => {
    expect(PROPOSED_IDEMPOTENCY_RETENTION_MS).toBeGreaterThan(MAX_OP_AGE_MS);
  });
});

describe("classifyHttpResponse (reference mapping)", () => {
  const h = { [REVISION_HEADER]: "r9" };
  test.each([
    [{ status: 200, headers: h }, { status: "applied", revision: "r9", replayed: false }],
    [{ status: 201, headers: { ...h, [REPLAYED_HEADER.toLowerCase()]: "true" } }, { status: "applied", revision: "r9", replayed: true }],
    [{ status: 204 }, { status: "applied", revision: null, replayed: false }],
    [{ status: 401 }, { status: "auth" }],
    [{ status: 403 }, { status: "rejected", code: "HTTP_403", httpStatus: 403 }],
    [{ status: 422, body: { code: "VALIDATION" } }, { status: "rejected", code: "VALIDATION", httpStatus: 422 }],
    [{ status: 428 }, { status: "rejected", code: "PRECONDITION_REQUIRED", httpStatus: 428 }],
    [{ status: 409, body: { code: "IDEMPOTENCY_KEY_REUSED" } }, { status: "rejected", code: "IDEMPOTENCY_KEY_REUSED", httpStatus: 409 }],
  ])("%j", (input, expected) => { expect(classifyHttpResponse(input as never)).toEqual(expected); });
  test("409 and 412 are conflicts carrying the body; 408, 425, 429 and 5xx are retries; Retry-After becomes milliseconds", () => {
    expect(classifyHttpResponse({ status: 409, body: { a: 1 } })).toEqual({ status: "conflict", envelope: { a: 1 } });
    expect(classifyHttpResponse({ status: 412 }).status).toBe("conflict");
    for (const s of [408, 425, 429, 500, 502, 503]) expect(classifyHttpResponse({ status: s }).status).toBe("retry");
    expect(classifyHttpResponse({ status: 429, headers: { "Retry-After": "7" } })).toMatchObject({ status: "retry", retryAfterMs: 7000 });
  });
  test("an unexpected status is a retry, never an application", () => { expect(classifyHttpResponse({ status: 302 }).status).toBe("retry"); expect(classifyHttpResponse({ status: 0 }).status).toBe("retry"); });
  test("parseRetryAfter reads seconds and dates, clamps, and never returns a negative", () => {
    expect(parseRetryAfter(undefined)).toBeNull(); expect(parseRetryAfter("soon")).toBeNull();
    expect(parseRetryAfter("5")).toBe(5000); expect(parseRetryAfter("99999999")).toBe(86_400_000);
    const now = Date.parse("2026-12-26T10:00:00Z");
    expect(parseRetryAfter("Sat, 26 Dec 2026 10:00:30 GMT", now)).toBe(30_000);
    expect(parseRetryAfter("Sat, 26 Dec 2026 09:00:00 GMT", now)).toBe(0);
  });
});

describe("conflict envelope", () => {
  const good = { schema: CONFLICT_SCHEMA, code: "REVISION_MISMATCH", resource: { type: "encounter", id: "e1" }, baseRevision: "r1", serverRevision: "r2", serverState: { x: 1 }, fields: ["note", 7], allowedResolutions: ["keepMine", "bogus", "discard"] };
  test("a valid envelope is read field by field and unknown values are dropped", () => {
    const e = parseConflictEnvelope(good);
    expect(e).toMatchObject({ code: "REVISION_MISMATCH", baseRevision: "r1", serverRevision: "r2", resource: { type: "encounter", id: "e1" }, fields: ["note"], allowedResolutions: ["keepMine", "discard"], serverState: { x: 1 } });
  });
  test.each([[undefined], [null], ["text"], [42], [[]], [{}], [{ schema: "other", code: "REVISION_MISMATCH" }], [{ schema: CONFLICT_SCHEMA, code: "MADE_UP" }], [{ schema: CONFLICT_SCHEMA, code: "UNPARSEABLE" }]])("%j never throws and becomes UNPARSEABLE", (raw) => {
    expect(parseConflictEnvelope(raw).code).toBe("UNPARSEABLE");
  });
  test("an UNPARSEABLE or stale conflict never offers keepMine", () => {
    expect(effectiveResolutions(parseConflictEnvelope("x"))).toEqual(["retry", "discard"]);
    expect(effectiveResolutions(localConflict("OP_STALE"))).toEqual(["retry", "discard"]);
  });
  test("a finalised, deleted or invalid-transition record can only be discarded: nothing overwrites it", () => {
    for (const code of ["ALREADY_FINAL", "RESOURCE_GONE", "STATE_TRANSITION_INVALID"] as const) {
      expect(effectiveResolutions({ schema: CONFLICT_SCHEMA, code, baseRevision: "r1", serverRevision: "r2", allowedResolutions: ["keepMine", "retry", "discard"] })).toEqual(["discard"]);
    }
  });
  test("revision mismatch: keepMine is a person's choice; for a clinical operation the server must list it; the device only narrows the server's list", () => {
    const base = { schema: CONFLICT_SCHEMA, code: "REVISION_MISMATCH", baseRevision: "r1", serverRevision: "r2" } as const;
    expect(effectiveResolutions(base)).toEqual(["keepMine", "retry", "discard"]);
    expect(effectiveResolutions(base, { clinical: true })).toEqual(["retry", "discard"]);
    expect(effectiveResolutions({ ...base, allowedResolutions: ["keepMine", "discard"] }, { clinical: true })).toEqual(["keepMine", "discard"]);
    expect(effectiveResolutions({ ...base, allowedResolutions: ["discard"] })).toEqual(["discard"]);
  });
});
