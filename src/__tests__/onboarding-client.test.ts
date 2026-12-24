/** F-02 client: aligned with the Provider Services applicant routes (`docs/APPLICANT_ME_ROUTES.md`, provider-services PR 100). FIXTURE_TESTED over a fetch stub; nothing reaches a network. */
import { ApiError } from "@/api/errors";
import { call, onboardingBase, submitDocument, type CallInit } from "@/modules/onboarding/api";
import { MAX_UPLOAD_BYTES, base64Bytes, cleanBase64, documentUploadBody, isRetryable, onboardingAvailable, onboardingErrorKey, providerOrigin, qualityHints, withRetry } from "@/modules/onboarding/logic";

jest.mock("@/lib/storage", () => ({ prefs: { get: jest.fn(async () => null), set: jest.fn(async () => {}) }, secureStore: { get: jest.fn(), set: jest.fn(), remove: jest.fn() } }));
jest.mock("@/auth/SessionProvider", () => ({ useSessions: () => ({ sessions: {}, products: [], isEntitled: () => true }) }));

const BASE = "https://provider.example.test/api/v1";
type Seen = { url: string; method: string; headers: Record<string, string>; body: unknown };
let seen: Seen[] = [];
/** Answers are consumed in order, one per request. A number is an HTTP failure with that status; "net" throws like a lost connection. */
function stub(...answers: Array<unknown | { status: number; body?: unknown } | "net">) {
  seen = []; let i = 0;
  (global as { fetch: unknown }).fetch = jest.fn(async (url: string, init: { method?: string; headers: Record<string, string>; body?: string }) => {
    seen.push({ url, method: init.method ?? "GET", headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    const a = answers[Math.min(i++, answers.length - 1)];
    if (a === "net") throw new TypeError("Network request failed");
    if (a && typeof a === "object" && "status" in (a as object) && typeof (a as { status: unknown }).status === "number") { const f = a as { status: number; body?: unknown }; return { ok: false, status: f.status, statusText: "x", text: async () => JSON.stringify(f.body ?? {}) }; }
    return { ok: true, status: 200, text: async () => JSON.stringify(a) };
  });
}
const noSleep = jest.fn(async () => {});
const kx = <T,>(path: string, init?: CallInit) => call<T>(BASE, path, "pp-access", { sleep: noSleep, ...init });
beforeEach(() => { noSleep.mockClear(); });

describe("provider origin (empty means hidden, never a Marketplace fallback)", () => {
  afterEach(() => { for (const k of ["EXPO_PUBLIC_PROVIDER_API", "EXPO_PUBLIC_PLATFORM_API", "EXPO_PUBLIC_KIORLY_API", "EXPO_PUBLIC_KIOREX_API"]) delete process.env[k]; });
  it("accepts https, localhost over http, and trims trailing slashes; everything else is unconfigured", () => {
    expect(providerOrigin("https://provider.example.test/api/v1/")).toBe(BASE);
    expect(providerOrigin("http://localhost:4000/api/v1")).toBe("http://localhost:4000/api/v1");
    for (const bad of [undefined, "", "   ", "http://provider.example.test/api/v1", "ftp://x.test", "not a url", "/api/v1"]) expect(providerOrigin(bad)).toBe("");
    expect(onboardingAvailable("https://p.example.test")).toBe(true); expect(onboardingAvailable(undefined)).toBe(false);
  });
  it("ignores every Marketplace and legacy origin: with only those set the feature is off and nothing is requested", async () => {
    process.env.EXPO_PUBLIC_PLATFORM_API = "https://market.example.test/api/v1"; process.env.EXPO_PUBLIC_KIORLY_API = "https://market.example.test/api/v1"; process.env.EXPO_PUBLIC_KIOREX_API = "https://legacy.example.test/api/v1";
    expect(onboardingBase()).toBe(""); expect(onboardingAvailable(process.env.EXPO_PUBLIC_PROVIDER_API)).toBe(false);
    stub({ applications: [] });
    await expect(call(onboardingBase(), "/me/provider-applications", "t")).rejects.toMatchObject({ status: 404, code: "NOT_CONFIGURED" });
    expect((global.fetch as jest.Mock)).not.toHaveBeenCalled();
  });
  it("is read at the call, from the provider variable only", () => {
    process.env.EXPO_PUBLIC_PROVIDER_API = BASE; expect(onboardingBase()).toBe(BASE);
    delete process.env.EXPO_PUBLIC_PROVIDER_API; expect(onboardingBase()).toBe("");
  });
  it("without a session nothing is sent", async () => {
    stub({});
    await expect(call(BASE, "/me/provider-applications", null)).rejects.toMatchObject({ status: 401 });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("published route shapes", () => {
  const APP = { applicationId: "pap_1", market: "EG", verticals: ["CLINIC"], organizationType: "INDEPENDENT_PROFESSIONAL", operatingMode: "KIORLY_STANDALONE", status: "AWAITING_DOCUMENTS", verificationMode: "SIMULATED", tasks: [{ taskKey: "tax_card", kind: "DOCUMENT", status: "REQUIRED", evidenceRefs: [] }], createdAt: "x", updatedAt: "x" };
  it("lists applications and activation gates (gates carry `blockingReasons`)", async () => {
    stub({ applications: [APP] }, { gates: [{ gate: "SOFTWARE_SUBSCRIPTION", scope: { level: "ORGANISATION", ref: "o" }, open: false, evaluatedAt: "x", blockingReasons: ["DOCUMENTS_PROCESSING"] }] });
    expect((await kx<{ applications: unknown[] }>("/me/provider-applications")).applications).toHaveLength(1);
    const g = await kx<{ gates: Array<{ blockingReasons: string[] }> }>("/me/provider-applications/pap_1/activation-gates");
    expect(g.gates[0]!.blockingReasons).toEqual(["DOCUMENTS_PROCESSING"]);
    expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual([`GET ${BASE}/me/provider-applications`, `GET ${BASE}/me/provider-applications/pap_1/activation-gates`]);
    expect(seen[0]!.headers.Authorization).toBe("Bearer pp-access"); expect(seen[0]!.headers["X-Kiorly-Client"]).toBeTruthy();
  });
  it("uploads JSON (not multipart) with the four fields, then attaches the returned reference with its own key", async () => {
    stub({ evidenceRef: "pdoc_9" }, APP);
    let n = 0; const ref = await submitDocument(kx, { applicationId: "pap_1", taskKey: "tax_card", base64: "/9j/4AAQ", newKey: () => `k${++n}` });
    expect(ref).toBe("pdoc_9");
    expect(seen[0]).toMatchObject({ method: "POST", url: `${BASE}/me/provider-applications/pap_1/documents`, body: { taskKey: "tax_card", fileName: "document.jpg", mimeType: "image/jpeg", contentBase64: "/9j/4AAQ" } });
    expect(seen[0]!.headers["Content-Type"]).toBe("application/json"); expect(seen[0]!.headers["Idempotency-Key"]).toBe("kw-doc-k1");
    expect(seen[1]).toMatchObject({ method: "POST", url: `${BASE}/me/provider-applications/pap_1/tasks/tax_card/evidence`, body: { evidenceRef: "pdoc_9" } });
    expect(seen[1]!.headers["Idempotency-Key"]).toBe("kw-ev-k2");
  });
  it("path parts are encoded, so an odd id cannot change the route", async () => {
    stub({ evidenceRef: "r" }, APP);
    await submitDocument(kx, { applicationId: "a/../b", taskKey: "t k", base64: "AAAA", newKey: () => "k" });
    expect(seen[0]!.url).toBe(`${BASE}/me/provider-applications/a%2F..%2Fb/documents`); expect(seen[1]!.url).toBe(`${BASE}/me/provider-applications/a%2F..%2Fb/tasks/t%20k/evidence`);
  });
  it("an upload that returns no reference is a failure, and nothing is attached", async () => {
    stub({ evidenceRef: null });
    await expect(submitDocument(kx, { applicationId: "pap_1", taskKey: "tax_card", base64: "AAAA", newKey: () => "k" })).rejects.toBeInstanceOf(ApiError);
    expect(seen).toHaveLength(1);
  });
});

describe("the 5 MB rule", () => {
  it("measures the decoded size of the encoded photo, with or without a data-URL prefix", () => {
    for (const n of [0, 1, 2, 3, 4, 1000, MAX_UPLOAD_BYTES]) expect(base64Bytes(Buffer.alloc(n, 7).toString("base64"))).toBe(n);
    expect(base64Bytes(`data:image/jpeg;base64,${Buffer.alloc(10).toString("base64")}`)).toBe(10);
    expect(cleanBase64("data:image/jpeg;base64,AA AA\n")).toBe("AAAA");
    expect(documentUploadBody("t", "data:image/jpeg;base64,AAAA").contentBase64).toBe("AAAA");
  });
  it("exactly 5 MB passes the phone check; one byte more is blocked before sending", () => {
    expect(MAX_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
    expect(qualityHints({ width: 3000, height: 4000, bytes: MAX_UPLOAD_BYTES })).toEqual(["ok"]);
    expect(qualityHints({ width: 3000, height: 4000, bytes: MAX_UPLOAD_BYTES + 1 })).toEqual(["tooLarge"]);
  });
});

describe("error mapping", () => {
  it("a foreign, a closed and an unknown application read exactly the same (the server sends one 404)", () => {
    const keys = ["a foreign one", "a closed one", "an unknown one"].map((message) => onboardingErrorKey(new ApiError(404, "APPLICATION_NOT_FOUND", message)));
    expect(new Set(keys)).toEqual(new Set(["onboarding.err.APPLICATION_NOT_FOUND"]));
  });
  it("maps the applicant route codes and statuses to the screen's words", () => {
    const k = (status: number, code?: string) => onboardingErrorKey({ status, ...(code ? { code } : {}) });
    expect(k(413, "FILE_TOO_LARGE")).toBe("onboarding.err.FILE_TOO_LARGE"); expect(k(413)).toBe("onboarding.err.FILE_TOO_LARGE");
    expect(k(415, "FILE_TYPE_NOT_ALLOWED")).toBe("onboarding.err.UNSUPPORTED_TYPE"); expect(k(415, "FILE_TYPE_MISMATCH")).toBe("onboarding.err.UNSUPPORTED_TYPE");
    expect(k(400, "FILE_EMPTY")).toBe("onboarding.err.FILE_UNREADABLE"); expect(k(400, "INVALID_CONTENT")).toBe("onboarding.err.FILE_UNREADABLE");
    expect(k(404, "DOCUMENT_NOT_REQUESTED")).toBe("onboarding.err.DOCUMENT_NOT_REQUESTED"); expect(k(409, "DOCUMENT_LOCKED")).toBe("onboarding.err.DOCUMENT_LOCKED"); expect(k(409, "APPLICATION_LOCKED")).toBe("onboarding.err.APPLICATION_LOCKED");
    expect(k(404, "EVIDENCE_NOT_FOUND")).toBe("onboarding.err.EVIDENCE_NOT_FOUND"); expect(k(400, "EVIDENCE_REQUIRED")).toBe("onboarding.err.EVIDENCE_NOT_FOUND");
    expect(k(503, "SCAN_UNAVAILABLE")).toBe("onboarding.err.SCAN_UNAVAILABLE"); expect(k(503, "HTTP_503")).toBe("onboarding.err.SERVICE_BUSY"); expect(k(429)).toBe("onboarding.err.SERVICE_BUSY");
    expect(k(403, "FEATURE_DISABLED")).toBe("onboarding.err.FEATURE_DISABLED"); expect(k(0)).toBe("onboarding.err.OFFLINE"); expect(k(401, "X")).toBe("onboarding.err.SIGN_IN");
    expect(k(500, "WHATEVER")).toBe("common.failed"); expect(onboardingErrorKey(undefined)).toBe("common.failed");
  });
  it("every mapped message exists in English and Arabic", () => {
    const { onboardingStrings } = jest.requireActual("@/i18n/modules/onboarding") as typeof import("@/i18n/modules/onboarding");
    const logic = jest.requireActual("@/modules/onboarding/logic") as typeof import("@/modules/onboarding/logic");
    const codes = ["APPLICATION_NOT_FOUND", "DOCUMENT_NOT_REQUESTED", "DOCUMENT_LOCKED", "APPLICATION_LOCKED", "EVIDENCE_NOT_FOUND", "FILE_UNREADABLE", "SCAN_UNAVAILABLE", "SERVICE_BUSY", "FILE_TOO_LARGE", "UNSUPPORTED_TYPE"];
    for (const c of codes) { expect(logic.onboardingErrorKey({ status: 400, code: c })).toBe(`onboarding.err.${c}`); expect((onboardingStrings.en as never as { onboarding: { err: Record<string, string> } }).onboarding.err[c]).toBeTruthy(); expect((onboardingStrings.ar as never as { onboarding: { err: Record<string, string> } }).onboarding.err[c]).toBeTruthy(); }
  });
});

describe("offline and retry", () => {
  it("only a lost connection, 429 and the gateway family are retried", () => {
    for (const s of [0, 429, 502, 503, 504]) expect(isRetryable({ status: s })).toBe(true);
    for (const s of [400, 401, 403, 404, 409, 413, 415, 500]) expect(isRetryable({ status: s })).toBe(false);
    expect(isRetryable(undefined)).toBe(false);
  });
  it("withRetry waits 0.8 s then 1.6 s, succeeds when the service comes back, and gives up after two retries", async () => {
    const sleeps: number[] = []; const sleep = async (ms: number) => { sleeps.push(ms); };
    let n = 0; expect(await withRetry(async () => { if (++n < 3) throw new ApiError(503, "X", "x"); return "ok"; }, { sleep })).toBe("ok"); expect(sleeps).toEqual([800, 1600]);
    let m = 0; await expect(withRetry(async () => { m++; throw new ApiError(0, "NETWORK", "x"); }, { sleep })).rejects.toMatchObject({ status: 0 }); expect(m).toBe(3);
    let k = 0; await expect(withRetry(async () => { k++; throw new ApiError(404, "APPLICATION_NOT_FOUND", "x"); }, { sleep })).rejects.toMatchObject({ status: 404 }); expect(k).toBe(1);
  });
  it("a read retries by default; a write does not unless it says so", async () => {
    stub("net", { status: 503 }, { applications: [] });
    expect(await kx("/me/provider-applications")).toEqual({ applications: [] }); expect(seen).toHaveLength(3); expect(noSleep).toHaveBeenCalledTimes(2);
    stub("net", {});
    await expect(kx("/me/provider-applications/pap_1/something", { json: {} })).rejects.toMatchObject({ status: 0 }); expect(seen).toHaveLength(1);
  });
  it("a document upload survives one lost connection and ends with a single attached reference", async () => {
    stub("net", { evidenceRef: "pdoc_2" }, {});
    expect(await submitDocument(kx, { applicationId: "pap_1", taskKey: "tax_card", base64: "AAAA", newKey: () => "k" })).toBe("pdoc_2");
    expect(seen.map((s) => s.url.split("/provider-applications/")[1])).toEqual(["pap_1/documents", "pap_1/documents", "pap_1/tasks/tax_card/evidence"]);
  });
  it("a refusal is not retried (closed task: one request, then the message)", async () => {
    stub({ status: 409, body: { code: "DOCUMENT_LOCKED", message: "locked" } });
    await expect(submitDocument(kx, { applicationId: "pap_1", taskKey: "tax_card", base64: "AAAA", newKey: () => "k" })).rejects.toMatchObject({ status: 409, code: "DOCUMENT_LOCKED" });
    expect(seen).toHaveLength(1);
  });
});
