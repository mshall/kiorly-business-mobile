import { mapNativePermissionState, isPermissionGranted, queryPermission, requestPermission, PERMISSION_KINDS } from "../../../packages/device-capabilities/src";
import type { PermissionPortResult } from "../../../packages/device-capabilities/src";
import { createPermissionPortFake } from "../../../packages/device-capabilities/src/testing";

describe("native permission status mapping (absence-as-default)", () => {
  it("maps only known statuses and maps unrecognized values to unknown (never guesses)", () => {
    expect(mapNativePermissionState("granted")).toEqual({ state: "granted", canAskAgain: null });
    expect(mapNativePermissionState("denied")).toEqual({ state: "denied", canAskAgain: null });
    expect(mapNativePermissionState("blocked")).toEqual({ state: "denied", canAskAgain: false });
    expect(mapNativePermissionState({ status: "denied", canAskAgain: false })).toEqual({ state: "denied", canAskAgain: false });
    expect(mapNativePermissionState("undetermined")).toEqual({ state: "undetermined", canAskAgain: null });
    expect(mapNativePermissionState("restricted")).toEqual({ state: "restricted", canAskAgain: null });
    for (const bad of ["maybe", "", "yes", null, undefined, 123, {}, { status: "weird" }, { status: 1, canAskAgain: "yes" }]) {
      expect(mapNativePermissionState(bad as PermissionPortResult).state).toBe("unknown");
    }
  });

  it("isPermissionGranted is true ONLY for granted (unknown is never treated as permission)", () => {
    expect(isPermissionGranted("granted")).toBe(true);
    for (const s of ["denied", "undetermined", "restricted", "unknown"] as const) expect(isPermissionGranted(s)).toBe(false);
  });
});

describe("permission broker query and user-initiated request", () => {
  it("type signatures require userInitiated: true literal and all arguments (@ts-expect-error guards)", () => {
    // @ts-expect-error userInitiated false literal rejected by type
    void requestPermission("camera", { userInitiated: false }, {});
    // @ts-expect-error missing input argument rejected by type
    void requestPermission("camera");
  });

  it("runtime forged or false userInitiated is refused before ANY port call (query or request)", async () => {
    const p = createPermissionPortFake({ queryResult: "undetermined", requestResult: "granted" });
    const r = await requestPermission("camera", { userInitiated: false } as unknown as { userInitiated: true }, { permissions: { camera: p } });
    expect(r).toMatchObject({ state: "unknown", promptAttempted: false, reason: "user_initiation_required" });
    expect(p.queryCalls).toBe(0);
    expect(p.requestCalls).toBe(0);
  });

  it("already granted never re-prompts (requestCalls 0, queryCalls 1)", async () => {
    const p = createPermissionPortFake({ queryResult: "granted", requestResult: "granted" });
    const r = await requestPermission("camera", { userInitiated: true }, { permissions: { camera: p } });
    expect(r).toMatchObject({ state: "granted", action: "none", promptAttempted: false, reason: "already_granted" });
    expect(p.queryCalls).toBe(1);
    expect(p.requestCalls).toBe(0);
  });

  it("undetermined with userInitiated true prompts exactly once and maps request result", async () => {
    const p = createPermissionPortFake({ queryResult: "undetermined", requestResult: "granted" });
    const r = await requestPermission("camera", { userInitiated: true }, { permissions: { camera: p } });
    expect(r).toMatchObject({ state: "granted", action: "none", promptAttempted: true });
    expect(p.requestCalls).toBe(1);
  });

  it("denied with canAskAgain false or restricted or unknown never prompts and suggests settings only when appropriate", async () => {
    const deniedBlocked = createPermissionPortFake({ queryResult: { status: "denied", canAskAgain: false }, requestResult: "granted" });
    expect(await requestPermission("microphone", { userInitiated: true }, { permissions: { microphone: deniedBlocked } })).toMatchObject({ state: "denied", action: "open_settings", promptAttempted: false });
    expect(deniedBlocked.requestCalls).toBe(0);

    const restricted = createPermissionPortFake({ queryResult: "restricted" });
    expect(await requestPermission("photos", { userInitiated: true }, { permissions: { photos: restricted } })).toMatchObject({ state: "restricted", action: "none", promptAttempted: false });
    expect(restricted.requestCalls).toBe(0);

    const weird = createPermissionPortFake({ queryResult: "native-weird-value" });
    expect(await requestPermission("camera", { userInitiated: true }, { permissions: { camera: weird } })).toMatchObject({ state: "unknown", promptAttempted: false });
    expect(weird.requestCalls).toBe(0);
  });

  it("missing adapter, query failure and request throw all yield explicit unknown without guessing or leaking port error text", async () => {
    expect(await requestPermission("nfc_permission" as never, { userInitiated: true }, {})).toMatchObject({ state: "unknown", action: "unsupported", reason: "unsupported_permission" });
    expect(await requestPermission("camera", { userInitiated: true }, {})).toMatchObject({ state: "unknown", action: "unsupported", reason: "adapter_missing", promptAttempted: false });

    const qFail = createPermissionPortFake({ queryError: new Error("secret native detail") });
    const qr = await queryPermission("camera", { permissions: { camera: qFail } });
    expect(qr).toMatchObject({ state: "unknown", reason: "query_failed" });
    expect(JSON.stringify(qr)).not.toContain("secret native detail");

    const rFail = createPermissionPortFake({ queryResult: "undetermined", requestError: new Error("native permission detail") });
    const rr = await requestPermission("camera", { userInitiated: true }, { permissions: { camera: rFail } });
    expect(rr).toMatchObject({ state: "unknown", reason: "request_failed", promptAttempted: true });
    expect(JSON.stringify(rr)).not.toContain("native permission detail");
    expect(rFail.requestCalls).toBe(1);
  });

  it("prototype keys and unknown permission names never touch ports.permissions", async () => {
    const ports = { permissions: { camera: createPermissionPortFake({ queryResult: "granted" }) } };
    for (const bad of ["__proto__", "toString", "constructor"]) {
      const r = await requestPermission(bad as never, { userInitiated: true }, ports);
      expect(r.state).toBe("unknown");
      expect(r.reason).toBe("unsupported_permission");
    }
    expect(ports.permissions.camera.queryCalls).toBe(0);
  });

  it("kill switch off prevents requestPermission from calling query or request", async () => {
    const p = createPermissionPortFake({ queryResult: "undetermined", requestResult: "granted" });
    const r = await requestPermission("camera", { userInitiated: true }, { permissions: { camera: p } }, { isEnabled: () => false });
    expect(r).toMatchObject({ state: "unknown", reason: "disabled", promptAttempted: false });
    expect(p.queryCalls).toBe(0);
    expect(p.requestCalls).toBe(0);
  });

  it("queryPermission maps action hints and exposes PERMISSION_KINDS closed list", async () => {
    const p = createPermissionPortFake({ queryResult: "undetermined" });
    const q = await queryPermission("camera", { permissions: { camera: p } });
    expect(q).toMatchObject({ state: "undetermined", canRequest: true, action: "request" });
    expect(q.promptAttempted).toBe(false);
    expect(p.requestCalls).toBe(0);
    expect(PERMISSION_KINDS.length).toBeGreaterThanOrEqual(7);
  });
});
