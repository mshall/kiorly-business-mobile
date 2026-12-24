import { isServerAssurance, isStepUpMethod, METHOD_LEVELS } from "../assurance";
import { MAX_STEP_UP_AGE_SECONDS as MAX_AGE_GUARD } from "../constants";
import type { StepUpChallenge, StepUpRequirement, StepUpVerdict } from "./types";

const TOKEN = /^[A-Za-z0-9._~:\-]{1,128}$/;
const PURPOSE = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+){0,5}$/;
const B64URL = /^[A-Za-z0-9_\-]{8,512}$/;
const MAX_PROOF = 4096;
const MAX_OPTIONS = 16_384;

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const posInt = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max ? v : null);

export function isValidPurpose(p: unknown): p is string { return typeof p === "string" && p.length <= 64 && PURPOSE.test(p); }

export function validateRequirement(r: unknown): r is StepUpRequirement {
  const o = obj(r);
  return !!o && isValidPurpose(o.purpose) && isServerAssurance(o.minAssurance) && posInt(o.maxAgeSeconds, MAX_AGE_GUARD) !== null;
}

/** Strict parse: unknown fields are dropped, anything malformed returns null (the caller denies). */
export function parseChallenge(raw: unknown): StepUpChallenge | null {
  const o = obj(raw);
  if (!o) return null;
  const { challengeId, purpose, minAssurance, allowedMethods, nonce, ttlSeconds, passkeyRequestOptionsJson } = o;
  if (typeof challengeId !== "string" || !TOKEN.test(challengeId)) return null;
  if (!isValidPurpose(purpose) || !isServerAssurance(minAssurance)) return null;
  if (!Array.isArray(allowedMethods) || allowedMethods.length === 0 || allowedMethods.length > 4 || !allowedMethods.every(isStepUpMethod)) return null;
  if (typeof nonce !== "string" || !B64URL.test(nonce)) return null;
  const ttl = posInt(ttlSeconds, 600);
  if (ttl === null) return null;
  if (passkeyRequestOptionsJson !== undefined && (typeof passkeyRequestOptionsJson !== "string" || passkeyRequestOptionsJson.length > MAX_OPTIONS)) return null;
  const methods = Array.from(new Set(allowedMethods));
  return { challengeId, purpose, minAssurance, allowedMethods: methods, nonce, ttlSeconds: ttl, ...(passkeyRequestOptionsJson !== undefined ? { passkeyRequestOptionsJson } : {}) };
}

/**
 * Parse a verdict. `verified` must be exactly `true`; a missing, false or non-boolean value is a rejection, not a parse failure,
 * so the caller can tell "server said no" from "server sent garbage".
 */
export function parseVerdict(raw: unknown): { kind: "VERDICT"; verdict: StepUpVerdict } | { kind: "REJECTED" } | { kind: "INVALID" } {
  const o = obj(raw);
  if (!o) return { kind: "INVALID" };
  if (o.verified === false) return { kind: "REJECTED" };
  if (o.verified !== true) return { kind: "INVALID" };
  const { challengeId, purpose, method, assurance, ttlSeconds, proof } = o;
  if (typeof challengeId !== "string" || !TOKEN.test(challengeId) || !isValidPurpose(purpose)) return { kind: "INVALID" };
  if (!isStepUpMethod(method) || !isServerAssurance(assurance)) return { kind: "INVALID" };
  if (!METHOD_LEVELS[method].includes(assurance)) return { kind: "INVALID" };
  const ttl = posInt(ttlSeconds, MAX_AGE_GUARD);
  if (ttl === null || typeof proof !== "string" || proof.length < 8 || proof.length > MAX_PROOF) return { kind: "INVALID" };
  return { kind: "VERDICT", verdict: { challengeId, purpose, method, assurance, ttlSeconds: ttl, proof } };
}
