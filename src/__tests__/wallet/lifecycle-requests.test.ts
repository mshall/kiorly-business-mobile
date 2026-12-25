import {
  buildRevokeRequest, buildUpdateRequest, mapPassStatus, mapOperationResponse, WALLET_PASS_STATES, WALLET_ERROR_CODES,
} from "../../../packages/wallet/src";
import { NOW, DAY, REF } from "./helpers";

describe("WN-04 revoke and update pure request builders", () => {
  it("builds closed revoke request on static path with body-only opaque ref and reason code", () => {
    const r = buildRevokeRequest({ passRef: REF, reasonCode: "CONSENT_WITHDRAWN", requestId: "req_0123456789abcdef" });
    expect(r).toEqual({
      ok: true,
      request: {
        method: "POST",
        path: "/wallet/passes/revoke",
        body: { passRef: REF, reasonCode: "CONSENT_WITHDRAWN", requestId: "req_0123456789abcdef" },
      },
    });
    if (r.ok) expect(JSON.stringify(r.request.path)).not.toContain(REF);
  });

  it("revoke builder refuses unknown fields, bad refs and bad reasons with codes only, but NEVER blocks revoke when kill switch is OFF", () => {
    const base = { passRef: REF, reasonCode: "CONSENT_WITHDRAWN", requestId: "req_0123456789abcdef" };
    for (const bad of [
      { ...base, actorName: "Jane Doe" },
      { ...base, passRef: "short" },
      { ...base, reasonCode: "BECAUSE_I_SAID_SO" },
      { ...base, requestId: "x" },
    ]) {
      const r = buildRevokeRequest(bad);
      expect(r).toEqual({ ok: false, code: "INVALID", fallback: "in_app_code" });
      expect(JSON.stringify(r)).not.toContain("Jane Doe");
    }
    const offRevoke = buildRevokeRequest(base, { isEnabled: false });
    expect(offRevoke.ok).toBe(true);
    if (offRevoke.ok) expect(offRevoke.request.body).toEqual({ passRef: REF, reasonCode: "CONSENT_WITHDRAWN", requestId: "req_0123456789abcdef" });
    expect(buildRevokeRequest(base, { basePath: "https://evil.example/x" })).toEqual({ ok: false, code: "INVALID", fallback: "in_app_code" });
  });

  it("update builder validates draft policy (lifetime cap, startsAt rules) and optional expectedRevision", () => {
    const ok = buildUpdateRequest({ passRef: REF, templateId: "appointment", startsAt: NOW + 2 * DAY, expiresAt: NOW + 2 * DAY + 60000, requestId: "req_update_0001", expectedRevision: 2 }, NOW);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.request.body).toMatchObject({ passRef: REF, templateId: "appointment", expectedRevision: 2 });
    expect(buildUpdateRequest({ passRef: REF, templateId: "appointment", expiresAt: NOW + DAY, requestId: "req_update_0001" }, NOW)).toEqual({ ok: false, code: "INVALID", fallback: "in_app_code" });
    expect(buildUpdateRequest({ passRef: REF, templateId: "membership", startsAt: NOW + DAY, expiresAt: NOW + 10 * DAY, requestId: "req_update_0001" }, NOW)).toEqual({ ok: false, code: "INVALID", fallback: "in_app_code" });
    expect(buildUpdateRequest({ passRef: REF, templateId: "membership", expiresAt: NOW + 400 * DAY, requestId: "req_update_0001" }, NOW)).toEqual({ ok: false, code: "INVALID", fallback: "in_app_code" });
    expect(buildUpdateRequest({ passRef: REF, templateId: "membership", expiresAt: NOW + 10 * DAY, requestId: "req_update_0001", expectedRevision: 0 }, NOW)).toEqual({ ok: false, code: "INVALID", fallback: "in_app_code" });
    expect(buildUpdateRequest({ passRef: REF, templateId: "membership", expiresAt: NOW + 10 * DAY, requestId: "req_update_0001", extra: 1 }, NOW).ok).toBe(false);
    expect(buildUpdateRequest({ passRef: REF, templateId: "membership", expiresAt: NOW + 10 * DAY, requestId: "req_update_0001" }, NOW, { isEnabled: false })).toEqual({ ok: false, code: "UNSUPPORTED", fallback: "in_app_code" });
  });
});

describe("WN-04 lifecycle status mapping and operation response mapping (in_app_code fallback, no false install)", () => {
  it("maps all 11 contracts states; INSTALL_REPORTED and DISTRIBUTED are never confirmed installed", () => {
    expect(WALLET_PASS_STATES).toHaveLength(11);
    const seenKeys = new Set<string>();
    for (const s of WALLET_PASS_STATES) {
      const v = mapPassStatus(s);
      expect(typeof v.status).toBe("string");
      expect(typeof v.messageKey).toBe("string");
      expect(typeof v.installedConfirmed).toBe("boolean");
      expect(v.fallback).toBe("in_app_code");
      seenKeys.add(v.messageKey);
    }
    expect(mapPassStatus("INSTALL_REPORTED")).toMatchObject({ installedConfirmed: false });
    expect(mapPassStatus("INSTALL_REPORTED").status).not.toBe("active");
    expect(mapPassStatus("DISTRIBUTED").installedConfirmed).toBe(false);
    expect(mapPassStatus("DRAFTED").installedConfirmed).toBe(false);
    expect(mapPassStatus("ACTIVE")).toMatchObject({ status: "active", installedConfirmed: true });
    expect(mapPassStatus("REVOKED")).toMatchObject({ status: "revoked", installedConfirmed: false });
    expect(mapPassStatus("EXPIRED").status).toBe("expired");
    expect(mapPassStatus("NOT_A_REAL_STATE").status).toBe("unknown");
  });

  it("operation response mapping: explicit ok only on ok:true, unsupported/rate-limit/failure codes with in_app_code and no provider text leak", () => {
    expect(mapOperationResponse({ ok: true }, "revoke")).toMatchObject({ status: "ok", fallback: "in_app_code" });
    expect(mapOperationResponse({ ok: true }, "update").messageKey).toBe("wallet.update_requested");
    for (const op of ["revoke", "update"] as const) {
      const uns = mapOperationResponse({ ok: false, code: "UNSUPPORTED" }, op);
      expect(uns).toMatchObject({ status: "unsupported", code: "UNSUPPORTED", fallback: "in_app_code" });
      expect(uns.messageKey).toBe(op === "update" ? "wallet.update_unsupported" : "wallet.unsupported");
      expect(mapOperationResponse({ ok: false, code: "RATE_LIMITED" }, op)).toMatchObject({ status: "rate_limited", code: "RATE_LIMITED", fallback: "in_app_code" });
      expect(mapOperationResponse({ httpStatus: 429 }, op)).toMatchObject({ status: "rate_limited", fallback: "in_app_code" });
      expect(mapOperationResponse({ ok: false, code: "PROVIDER_REJECTED", message: "secret provider detail token" }, op)).toMatchObject({ status: "failed", fallback: "in_app_code" });
      expect(JSON.stringify(mapOperationResponse({ ok: false, code: "PROVIDER_REJECTED", message: "secret provider detail token" }, op))).not.toContain("secret provider detail");
      expect(mapOperationResponse(null, op).fallback).toBe("in_app_code");
      expect(mapOperationResponse(new Error("boom secret"), op).status).toBe("failed");
    }
    expect(WALLET_ERROR_CODES).toHaveLength(6);
  });
});
