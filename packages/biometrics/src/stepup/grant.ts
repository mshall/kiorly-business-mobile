import { isServerAssurance, meetsAssurance, type ServerAssurance, type StepUpMethod } from "../assurance";
import { MAX_STEP_UP_AGE_SECONDS } from "../constants";
import { validateRequirement } from "./parse";
import type { StepUpRequirement, StepUpVerdict } from "./types";

declare const grantBrand: unique symbol;

/**
 * Evidence that the SERVER verified a passkey or privileged-MFA assertion for one purpose.
 *
 * It cannot be built by hand. The only constructor (`mintGrant`) is internal and the package entry points do not export it; every grant is also registered in a
 * module-private WeakSet, so a structural copy (spread, JSON round trip, `Object.create`) or a `LocalUnlockResult` is not a grant at runtime, and the `grantBrand`
 * makes the same true for the compiler. Memory only: there is no serialiser and nothing is persisted.
 */
export interface StepUpGrant {
  readonly [grantBrand]: true;
  readonly kind: "STEP_UP_GRANT";
  readonly purpose: string;
  readonly assurance: ServerAssurance;
  readonly method: StepUpMethod;
  readonly challengeId: string;
  /** Client clock when the verdict was received. Ages are measured from here (no server-clock dependence). */
  readonly receivedAt: number;
  readonly validUntil: number;
  /** Opaque server-signed proof to attach to the protected request. The server verifies it again. */
  readonly proof: string;
}

const minted = new WeakSet<object>();

/** Internal. Called by the coordinator only, after every check on the verdict passed. */
export function mintGrant(v: StepUpVerdict, receivedAt: number, requirement: StepUpRequirement): StepUpGrant {
  const ttlMs = Math.min(v.ttlSeconds, requirement.maxAgeSeconds, MAX_STEP_UP_AGE_SECONDS) * 1000;
  const g = Object.freeze({ kind: "STEP_UP_GRANT", purpose: v.purpose, assurance: v.assurance, method: v.method, challengeId: v.challengeId, receivedAt, validUntil: receivedAt + ttlMs, proof: v.proof }) as unknown as StepUpGrant;
  minted.add(g);
  return g;
}

export const isStepUpGrant = (x: unknown): x is StepUpGrant => typeof x === "object" && x !== null && minted.has(x);

export type StepUpCheckCode = "OK" | "NOT_A_GRANT" | "LOCAL_ONLY" | "INVALID_REQUIREMENT" | "PURPOSE_MISMATCH" | "ASSURANCE_TOO_LOW" | "EXPIRED" | "CLOCK_INVALID";
export interface StepUpCheck { readonly ok: boolean; readonly code: StepUpCheckCode }

/**
 * Does this grant satisfy this requirement right now? The parameter type excludes `LocalUnlockResult`; at runtime anything that is not a registered grant is refused,
 * and a local-unlock shaped value gets the specific code LOCAL_ONLY. Fail closed on every doubt (clock moved back, unknown level, bad requirement).
 */
export function satisfiesStepUp(grant: StepUpGrant, requirement: StepUpRequirement, now: number): StepUpCheck {
  const c = grant as unknown as { kind?: unknown; assurance?: unknown } | null;
  if (!isStepUpGrant(grant)) return { ok: false, code: c && (c.kind === "LOCAL_UNLOCK" || c.assurance === "DEVICE_LOCAL") ? "LOCAL_ONLY" : "NOT_A_GRANT" };
  if (!validateRequirement(requirement)) return { ok: false, code: "INVALID_REQUIREMENT" };
  if (!Number.isFinite(now) || now < grant.receivedAt) return { ok: false, code: "CLOCK_INVALID" };
  if (grant.purpose !== requirement.purpose) return { ok: false, code: "PURPOSE_MISMATCH" };
  if (!isServerAssurance(grant.assurance) || !meetsAssurance(grant.assurance, requirement.minAssurance)) return { ok: false, code: "ASSURANCE_TOO_LOW" };
  if (now >= grant.validUntil || now - grant.receivedAt > requirement.maxAgeSeconds * 1000) return { ok: false, code: "EXPIRED" };
  return { ok: true, code: "OK" };
}

export class StepUpRequiredError extends Error {
  readonly code: StepUpCheckCode;
  constructor(code: StepUpCheckCode) { super(`STEP_UP_REQUIRED:${code}`); this.name = "StepUpRequiredError"; this.code = code; }
}

/** Throwing form for call sites that guard a sensitive action. Returns the proof string to attach to the request. */
export function requireStepUp(candidate: unknown, requirement: StepUpRequirement, now: number): string {
  const r = satisfiesStepUp(candidate as StepUpGrant, requirement, now);
  if (!r.ok) throw new StepUpRequiredError(r.code);
  return (candidate as StepUpGrant).proof;
}

/** In-memory holder so a screen can reuse a still-valid grant. Cleared on lock, sign-out and background (see `bindGrantsToLock`). */
export class StepUpGrantStore {
  private readonly grants = new Map<string, StepUpGrant>();
  put(g: StepUpGrant): void { if (isStepUpGrant(g)) this.grants.set(g.purpose, g); }
  find(requirement: StepUpRequirement, now: number): StepUpGrant | null {
    const g = this.grants.get(requirement.purpose);
    if (!g) return null;
    if (satisfiesStepUp(g, requirement, now).ok) return g;
    if (now >= g.validUntil || now < g.receivedAt) this.grants.delete(requirement.purpose);
    return null;
  }
  clear(): void { this.grants.clear(); }
  get size(): number { return this.grants.size; }
}
