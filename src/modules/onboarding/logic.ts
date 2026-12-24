/**
 * Onboarding in the staff app (backlog OB-31): the signed-in professional sees their provider application's tasks and credential status,
 * captures documents with the camera (quality hints first), and accepts Passport invitations that require a credential.
 * Shapes follow kiorex-contracts `openapi/kiorex-provider-onboarding.v1.openapi.json` (1.72.0+). Every decision (task status, verification,
 * activation gates) is the server's: a task becomes VERIFIED only by a person, never by the phone, and FIXTURE or SIMULATED evidence never opens a gate.
 * Pure logic only (unit-tested).
 */
export type TaskKind = "DOCUMENT" | "CREDENTIAL" | "AGREEMENT" | "KYC" | "KYB" | "PAYMENT" | "PROVISIONING" | "TRAINING";
export type TaskStatus = "NOT_REQUESTED" | "REQUIRED" | "SUBMITTED" | "PROCESSING" | "VERIFIED" | "UNVERIFIED" | "INCONCLUSIVE" | "REJECTED" | "EXPIRED" | "REVOKED" | "SUPERSEDED";
export interface ApplicationTask { taskKey: string; kind: TaskKind; status: TaskStatus; required?: boolean; evidenceRefs?: string[]; verificationSource?: "FIXTURE" | "SIMULATED" | "PRODUCTION" | "HUMAN"; dueAt?: string | null }
export interface ProviderApplication { applicationId: string; market: string; verticals: string[]; organizationType: string; operatingMode: string; status: string; verificationMode: string; tasks: ApplicationTask[]; createdAt: string; updatedAt: string }
export interface ActivationGate { gate: string; scope: { level: string; ref: string }; open: boolean; evaluatedAt: string; blockingReasons?: string[] }

/**
 * Provider Services origin for the applicant routes (`/me/provider-applications`, F-02). Only `EXPO_PUBLIC_PROVIDER_API` is read; there is no Marketplace
 * fallback and no default. Empty, malformed or plain http (except localhost) means "not configured": the entry point is hidden and nothing is requested.
 * Call sites pass the literal `process.env.EXPO_PUBLIC_PROVIDER_API` so Expo can inline it.
 */
export function providerOrigin(env: string | undefined): string {
  const v = (env ?? "").trim().replace(/\/+$/, "");
  if (!v) return "";
  try {
    const u = new URL(v);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol === "https:" || (u.protocol === "http:" && local)) return v;
  } catch { /* not a URL */ }
  return "";
}
/** The applicant routes exist only when a provider origin is configured. */
export const onboardingAvailable = (env: string | undefined): boolean => providerOrigin(env) !== "";

/**
 * Flag. ON by default since 26 Dec 2026 (founder order: flags default ON). Kill switches: the build variable EXPO_PUBLIC_KIORLY_ONBOARDING set to
 * `off` or `false`, or a product bootstrap carrying `kiorex.staff_onboarding: false` (proposed key; an explicit false always wins).
 * ON only shows the entry point and still needs a configured provider origin (`onboardingAvailable`); the server decides everything else
 * (its own applicant-portal flag, ownership, scan and verification), so a server that has the portal off answers "not available".
 */
export function onboardingEnabled(env: string | undefined, flags: (Record<string, boolean> | undefined)[]): boolean {
  if (flags.some((f) => f?.["kiorex.staff_onboarding"] === false)) return false;
  if (["off", "false", "0"].includes((env ?? "").trim().toLowerCase())) return false;
  return true;
}

/** What the person must do on a task (nothing for a task waiting on a person at Kiorly). */
export type TaskAction = "upload" | "wait" | "done" | "redo" | "none";
export function taskAction(t: ApplicationTask): TaskAction {
  if (t.status === "VERIFIED") return "done";
  if (t.status === "SUBMITTED" || t.status === "PROCESSING") return "wait";
  if (t.status === "REJECTED" || t.status === "EXPIRED" || t.status === "REVOKED" || t.status === "UNVERIFIED" || t.status === "INCONCLUSIVE") return capturable(t) ? "redo" : "none";
  if (t.status === "REQUIRED") return capturable(t) ? "upload" : "none";
  return "none";
}
/** Only document-like tasks are captured on the phone; KYC, payment, provisioning and training happen elsewhere. */
export const capturable = (t: Pick<ApplicationTask, "kind">) => t.kind === "DOCUMENT" || t.kind === "CREDENTIAL" || t.kind === "KYB" || t.kind === "AGREEMENT";
export const taskTone = (s: TaskStatus): "success" | "warning" | "danger" | "ocean" | "muted" =>
  s === "VERIFIED" ? "success" : s === "SUBMITTED" || s === "PROCESSING" ? "ocean" : s === "REQUIRED" ? "warning" : s === "REJECTED" || s === "EXPIRED" || s === "REVOKED" || s === "UNVERIFIED" ? "danger" : "muted";

/** To-do first (needs the person), then waiting, then done; required before optional; then by due date. */
export function sortTasks(tasks: ApplicationTask[]): ApplicationTask[] {
  const rank: Record<TaskAction, number> = { redo: 0, upload: 1, wait: 2, none: 3, done: 4 };
  return [...tasks].filter((t) => t.status !== "NOT_REQUESTED" && t.status !== "SUPERSEDED")
    .sort((a, b) => rank[taskAction(a)] - rank[taskAction(b)] || Number(b.required ?? false) - Number(a.required ?? false) || (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9") || a.taskKey.localeCompare(b.taskKey));
}
export function progress(tasks: ApplicationTask[]) {
  const live = tasks.filter((t) => t.status !== "NOT_REQUESTED" && t.status !== "SUPERSEDED" && (t.required ?? true));
  return { done: live.filter((t) => t.status === "VERIFIED").length, total: live.length, todo: live.filter((t) => ["upload", "redo"].includes(taskAction(t))).length };
}

/** Credential status for the professional: the CREDENTIAL tasks, with the strongest problem first. FIXTURE/SIMULATED never reads as verified. */
export type CredentialState = "verified" | "pending" | "action" | "problem" | "none";
export function credentialState(tasks: ApplicationTask[]): { state: CredentialState; verifiedBy?: string } {
  const c = tasks.filter((t) => t.kind === "CREDENTIAL" && t.status !== "NOT_REQUESTED" && t.status !== "SUPERSEDED");
  if (!c.length) return { state: "none" };
  if (c.some((t) => ["EXPIRED", "REVOKED", "REJECTED", "UNVERIFIED"].includes(t.status))) return { state: "problem" };
  if (c.some((t) => t.status === "REQUIRED" || t.status === "INCONCLUSIVE")) return { state: "action" };
  if (c.some((t) => t.status === "SUBMITTED" || t.status === "PROCESSING")) return { state: "pending" };
  const real = c.every((t) => t.status === "VERIFIED" && (t.verificationSource === "HUMAN" || t.verificationSource === "PRODUCTION"));
  return real ? { state: "verified" } : { state: "pending" };
}

// ------------------------------------------------------------------------------------------------ document capture quality
/** The applicant upload rule of Provider Services (decoded bytes, JSON base64 body). A bigger file is refused on the phone, before anything is sent. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MIN_LONG_SIDE = 1200;
export type QualityHint = "tooSmall" | "tooLarge" | "rotate" | "ok";
/** Checks a captured photo before upload. The server still sniffs the type, scans and caps the size. */
export function qualityHints(p: { width?: number; height?: number; bytes?: number | null }): QualityHint[] {
  const out: QualityHint[] = [];
  const w = p.width ?? 0, h = p.height ?? 0;
  if (Math.max(w, h) < MIN_LONG_SIDE) out.push("tooSmall");
  if (p.bytes != null && p.bytes > MAX_UPLOAD_BYTES) out.push("tooLarge");
  if (w > 0 && h > 0 && Math.max(w, h) / Math.min(w, h) > 2.2) out.push("rotate");
  return out.length ? out : ["ok"];
}
export const blocking = (h: QualityHint[]) => h.includes("tooLarge");

/** Camera libraries may return a data URL on the web; the server wants the bare base64 text. */
export const cleanBase64 = (b64: string): string => b64.replace(/^data:[^;,]*;base64,/, "").replace(/\s+/g, "");
/** Decoded size of a base64 string, without decoding it. */
export function base64Bytes(b64: string): number {
  const c = cleanBase64(b64); if (!c) return 0;
  const pad = c.endsWith("==") ? 2 : c.endsWith("=") ? 1 : 0;
  return Math.floor((c.length * 3) / 4) - pad;
}
/** Body of `POST /me/provider-applications/:id/documents` (JSON, not multipart). */
export interface DocumentUploadBody { taskKey: string; fileName: string; mimeType: string; contentBase64: string }
export const documentUploadBody = (taskKey: string, base64: string): DocumentUploadBody => ({ taskKey, fileName: "document.jpg", mimeType: "image/jpeg", contentBase64: cleanBase64(base64) });

/** Failures worth trying again: no connection, "slow down" and the gateway family. A 500 is not retried (the server decided), nor is any 4xx. */
export const isRetryable = (e: { status?: number } | null | undefined): boolean => !!e && (e.status === 0 || e.status === 429 || e.status === 502 || e.status === 503 || e.status === 504);
/** Bounded retry with growing waits (default 2 retries: 0.8 s, 1.6 s). `sleep` is injectable for tests. */
export async function withRetry<T>(run: () => Promise<T>, o: { retries?: number; baseMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<T> {
  const retries = o.retries ?? 2; const base = o.baseMs ?? 800; const sleep = o.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 0; ; attempt++) {
    try { return await run(); }
    catch (e) { if (attempt >= retries || !isRetryable(e as { status?: number })) throw e; await sleep(base * 2 ** attempt); }
  }
}

// ------------------------------------------------------------------------------------------------ Passport invitations
export interface Invitation { invitation_id: string; org_id: string; legal_name: string; role_hint: string; expires_at: string; invited_by_name?: string | null; credential_required?: { kind: string; taskKey?: string } | null }
/** An invitation that requires a credential can be accepted only after the credential document was captured (evidence reference). */
export const acceptBody = (inv: Invitation, evidenceRef: string | null) => (inv.credential_required ? (evidenceRef ? { credential_evidence_ref: evidenceRef } : null) : {});

const KNOWN = ["TASK_CLOSED", "UPLOAD_QUARANTINED", "FILE_TOO_LARGE", "UNSUPPORTED_TYPE", "INVITATION_NOT_FOUND", "INVITATION_USED", "INVITATION_REVOKED", "INVITATION_EXPIRED", "CREDENTIAL_REQUIRED", "FEATURE_DISABLED",
  "APPLICATION_NOT_FOUND", "DOCUMENT_NOT_REQUESTED", "DOCUMENT_LOCKED", "APPLICATION_LOCKED", "EVIDENCE_NOT_FOUND", "FILE_UNREADABLE", "SCAN_UNAVAILABLE", "SERVICE_BUSY"] as const;
/** Codes the applicant routes send that share a sentence with a client code. */
const ALIAS: Record<string, string> = { FILE_TYPE_NOT_ALLOWED: "UNSUPPORTED_TYPE", FILE_TYPE_MISMATCH: "UNSUPPORTED_TYPE", FILE_EMPTY: "FILE_UNREADABLE", INVALID_CONTENT: "FILE_UNREADABLE", EVIDENCE_REQUIRED: "EVIDENCE_NOT_FOUND" };
/**
 * Message key of a failure. A foreign, closed or unknown application all arrive as the same 404 `APPLICATION_NOT_FOUND`, and are worded the same, so the
 * screen never tells which one it was. Anything unknown stays generic.
 */
export function onboardingErrorKey(e: { status?: number; code?: string } | null | undefined): string {
  if (!e) return "common.failed";
  if (e.status === 0) return "onboarding.err.OFFLINE";
  const code = e.code ? (ALIAS[e.code] ?? e.code) : "";
  if (code && (KNOWN as readonly string[]).includes(code)) return `onboarding.err.${code}`;
  if (e.status === 401) return "onboarding.err.SIGN_IN";
  if (e.status === 403) return "common.notAllowed";
  if (e.status === 413) return "onboarding.err.FILE_TOO_LARGE";
  if (e.status === 415) return "onboarding.err.UNSUPPORTED_TYPE";
  if (e.status === 429 || e.status === 502 || e.status === 503 || e.status === 504) return "onboarding.err.SERVICE_BUSY";
  return "common.failed";
}
