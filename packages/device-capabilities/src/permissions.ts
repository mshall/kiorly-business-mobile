import type { DeviceCapMessageKey } from "./errors";
import { emitCodeEvent, isPackageEnabled } from "./policy";
import type { DeviceCapCommonConfig, PermissionAction, PermissionBrokerPorts, PermissionKind, PermissionPort, PermissionPortResult, PermissionResult, PermissionState } from "./types";

export const PERMISSION_KINDS: readonly PermissionKind[] = Object.freeze([
  "camera", "microphone", "photos", "notifications", "bluetooth", "location", "contacts",
]);

export const isPermissionKind = (v: unknown): v is PermissionKind =>
  typeof v === "string" && (PERMISSION_KINDS as readonly string[]).includes(v);

export function mapNativePermissionState(raw: PermissionPortResult | unknown): { state: PermissionState; canAskAgain: boolean | null } {
  let status: string;
  let explicitCanAsk: boolean | null = null;
  if (typeof raw === "string") {
    status = raw;
  } else if (raw && typeof raw === "object") {
    const obj = raw as { status?: unknown; canAskAgain?: unknown };
    if (typeof obj.status !== "string") return { state: "unknown", canAskAgain: null };
    status = obj.status;
    if (typeof obj.canAskAgain === "boolean") explicitCanAsk = obj.canAskAgain;
  } else {
    return { state: "unknown", canAskAgain: null };
  }

  switch (status) {
    case "granted": return { state: "granted", canAskAgain: null };
    case "denied": return { state: "denied", canAskAgain: explicitCanAsk };
    case "blocked": return { state: "denied", canAskAgain: false };
    case "undetermined": return { state: "undetermined", canAskAgain: explicitCanAsk };
    case "restricted": return { state: "restricted", canAskAgain: null };
    default: return { state: "unknown", canAskAgain: null };
  }
}

export const isPermissionGranted = (state: PermissionState): boolean => state === "granted";

const messageKeyForState = (state: PermissionState): DeviceCapMessageKey => {
  switch (state) {
    case "granted": return "devicecap.permission.granted";
    case "denied": return "devicecap.permission.denied";
    case "undetermined": return "devicecap.permission.undetermined";
    case "restricted": return "devicecap.permission.restricted";
    default: return "devicecap.permission.unknown";
  }
};

const safePermissionLabel = (kind: unknown): string => (typeof kind === "string" && isPermissionKind(kind) ? kind : "unknown");

const lookupPort = (kind: unknown, ports: PermissionBrokerPorts | null | undefined): PermissionPort | undefined => {
  if (!isPermissionKind(kind) || !ports || typeof ports !== "object" || !ports.permissions || typeof ports.permissions !== "object") return undefined;
  const table = ports.permissions as Partial<Record<PermissionKind, PermissionPort | undefined>>;
  return table[kind];
};

function makeResult(
  kind: unknown, state: PermissionState, canRequest: boolean, canAskAgain: boolean | null,
  action: PermissionAction, reason: string, promptAttempted: boolean,
): PermissionResult {
  return {
    permission: safePermissionLabel(kind),
    state, canRequest, canAskAgain, action, reason, promptAttempted,
    messageKey: messageKeyForState(state),
  };
}

export async function queryPermission(kind: PermissionKind, ports: PermissionBrokerPorts, cfg?: DeviceCapCommonConfig): Promise<PermissionResult> {
  if (!isPermissionKind(kind)) {
    const r = makeResult(kind, "unknown", false, null, "unsupported", "unsupported_permission", false);
    emitCodeEvent(cfg?.onEvent, { type: "permission.query", status: r.state, reason: r.reason });
    return r;
  }
  const port = lookupPort(kind, ports);
  if (!port || typeof port.query !== "function") {
    const r = makeResult(kind, "unknown", false, null, "unsupported", "adapter_missing", false);
    emitCodeEvent(cfg?.onEvent, { type: "permission.query", status: r.state, reason: r.reason });
    return r;
  }
  let raw: PermissionPortResult;
  try { raw = await port.query(); }
  catch {
    const r = makeResult(kind, "unknown", false, null, "none", "query_failed", false);
    emitCodeEvent(cfg?.onEvent, { type: "permission.query", status: r.state, reason: r.reason });
    return r;
  }
  const m = mapNativePermissionState(raw);
  const canReqPort = typeof port.request === "function";
  let action: PermissionAction = "none";
  if (m.state === "undetermined" && canReqPort) action = "request";
  else if (m.state === "denied") action = m.canAskAgain === false || !canReqPort ? "open_settings" : "request";
  const r = makeResult(kind, m.state, canReqPort, m.canAskAgain, action, "queried", false);
  emitCodeEvent(cfg?.onEvent, { type: "permission.query", status: r.state, reason: r.reason });
  return r;
}

export async function requestPermission(
  kind: PermissionKind,
  input: { userInitiated: true },
  ports: PermissionBrokerPorts,
  cfg?: DeviceCapCommonConfig,
): Promise<PermissionResult> {
  const emit = (r: PermissionResult) => { emitCodeEvent(cfg?.onEvent, { type: "permission.request", status: r.state, reason: r.reason }); return r; };

  if (!input || input.userInitiated !== true) {
    return emit(makeResult(kind, "unknown", false, null, "none", "user_initiation_required", false));
  }
  if (!isPackageEnabled(cfg)) {
    return emit(makeResult(kind, "unknown", false, null, "none", "disabled", false));
  }
  if (!isPermissionKind(kind)) {
    return emit(makeResult(kind, "unknown", false, null, "unsupported", "unsupported_permission", false));
  }
  const port = lookupPort(kind, ports);
  if (!port || typeof port.query !== "function") {
    return emit(makeResult(kind, "unknown", false, null, "unsupported", "adapter_missing", false));
  }
  let qRaw: PermissionPortResult;
  try { qRaw = await port.query(); }
  catch {
    return emit(makeResult(kind, "unknown", false, null, "none", "query_failed", false));
  }
  const qm = mapNativePermissionState(qRaw);
  const hasReq = typeof port.request === "function";
  if (qm.state === "granted") return emit(makeResult(kind, "granted", hasReq, null, "none", "already_granted", false));
  if (qm.state === "restricted") return emit(makeResult(kind, "restricted", false, null, "none", "restricted", false));
  if (qm.state === "unknown") return emit(makeResult(kind, "unknown", hasReq, null, "none", "query_unknown", false));
  if (qm.state === "denied" && (qm.canAskAgain === false || !hasReq)) {
    return emit(makeResult(kind, "denied", hasReq && qm.canAskAgain !== false, qm.canAskAgain, "open_settings", qm.canAskAgain === false ? "can_ask_again_false" : "no_request_port", false));
  }

  const req = port.request!;
  try {
    const rRaw = await req.call(port);
    const rm = mapNativePermissionState(rRaw);
    const action: PermissionAction = rm.state === "granted" ? "none" : rm.state === "denied" && rm.canAskAgain === false ? "open_settings" : "none";
    return emit(makeResult(kind, rm.state, hasReq, rm.canAskAgain, action, "requested", true));
  } catch {
    return emit(makeResult(kind, "unknown", hasReq, null, "none", "request_failed", true));
  }
}
