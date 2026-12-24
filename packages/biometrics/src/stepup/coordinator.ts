import { isStepUpMethod, meetsAssurance, METHOD_LEVELS, type StepUpMethod } from "../assurance";
import { DEFAULT_STEP_UP_TIMEOUT_MS } from "../constants";
import { StepUpGrantStore, mintGrant, satisfiesStepUp, type StepUpGrant } from "./grant";
import { parseChallenge, parseVerdict, validateRequirement } from "./parse";
import type { StepUpAssertion, StepUpChallenge, StepUpDenialCode, StepUpRequirement } from "./types";

/**
 * Step-up coordinator.
 *
 * Dependencies are exactly: a transport to the server, and assertion providers (passkey client, privileged-MFA client). There is NO biometric port in this
 * module and no way to pass one: a local biometric prompt cannot take part in a step-up, not even as a fallback. When no provider can satisfy the requirement
 * the answer is a denial (NOT_AVAILABLE), never a weaker path. Every error, timeout and malformed answer is a denial.
 */
export interface StepUpTransport {
  requestChallenge(requirement: StepUpRequirement, signal: AbortSignal): Promise<unknown>;
  verify(assertion: StepUpAssertion, signal: AbortSignal): Promise<unknown>;
}

/** What a provider returns. Anything else is treated as a failed assertion. */
export type ProviderResult = { readonly kind: "ASSERTION"; readonly response: string } | { readonly kind: "CANCELLED" } | { readonly kind: "UNAVAILABLE" };
export interface AssertionProvider {
  readonly method: StepUpMethod;
  isAvailable(): Promise<boolean>;
  getAssertion(challenge: StepUpChallenge, signal: AbortSignal): Promise<ProviderResult>;
}

export type StepUpResult = { readonly ok: true; readonly grant: StepUpGrant } | { readonly ok: false; readonly code: StepUpDenialCode };

export interface StepUpDeps {
  readonly transport: StepUpTransport;
  /** Tried in this order. */
  readonly providers: readonly AssertionProvider[];
  readonly now: () => number;
  readonly timeoutMs?: number;
}

const deny = (code: StepUpDenialCode): StepUpResult => ({ ok: false, code });
class Timeout extends Error {}

function withDeadline<T>(p: Promise<T>, ms: number, ctl: AbortController): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<never>((_, rej) => { timer = setTimeout(() => { ctl.abort(); rej(new Timeout()); }, ms); });
  return Promise.race([p, t]).finally(() => { if (timer) clearTimeout(timer); });
}

export async function runStepUp(requirement: StepUpRequirement, deps: StepUpDeps): Promise<StepUpResult> {
  if (!validateRequirement(requirement)) return deny("INVALID_REQUIREMENT");
  const ctl = new AbortController();
  const timeoutMs = Math.max(1, Math.min(deps.timeoutMs ?? DEFAULT_STEP_UP_TIMEOUT_MS, 600_000));
  try { return await withDeadline(flow(requirement, deps, ctl.signal), timeoutMs, ctl); }
  catch (e) { return deny(e instanceof Timeout ? "TIMEOUT" : "ASSERTION_FAILED"); }
}

async function usableProviders(requirement: StepUpRequirement, providers: readonly AssertionProvider[]): Promise<AssertionProvider[]> {
  const out: AssertionProvider[] = [];
  for (const p of providers) {
    if (!p || !isStepUpMethod(p.method)) continue;
    if (!METHOD_LEVELS[p.method].some((lvl) => meetsAssurance(lvl, requirement.minAssurance))) continue; // this method can never reach the level
    let ok = false;
    try { ok = (await p.isAvailable()) === true; } catch { ok = false; }
    if (ok) out.push(p);
  }
  return out;
}

async function flow(req: StepUpRequirement, deps: StepUpDeps, signal: AbortSignal): Promise<StepUpResult> {
  const usable = await usableProviders(req, deps.providers);
  if (usable.length === 0) return deny("NOT_AVAILABLE"); // fail closed: no weaker fallback exists

  let rawChallenge: unknown;
  try { rawChallenge = await deps.transport.requestChallenge(req, signal); } catch { return deny("CHALLENGE_FAILED"); }
  const receivedChallengeAt = deps.now();
  const challenge = parseChallenge(rawChallenge);
  if (!challenge) return deny("CHALLENGE_INVALID");
  if (challenge.purpose !== req.purpose || !meetsAssurance(challenge.minAssurance, req.minAssurance)) return deny("CHALLENGE_INVALID"); // the server may raise the bar, never lower it

  const provider = usable.find((p) => challenge.allowedMethods.includes(p.method) && METHOD_LEVELS[p.method].some((l) => meetsAssurance(l, challenge.minAssurance)));
  if (!provider) return deny("NOT_AVAILABLE");

  let result: unknown;
  try { result = await provider.getAssertion(challenge, signal); } catch { return deny("ASSERTION_FAILED"); }
  const r = result as { kind?: unknown; response?: unknown } | null;
  if (r?.kind === "CANCELLED") return deny("CANCELLED");
  if (r?.kind === "UNAVAILABLE") return deny("NOT_AVAILABLE");
  if (r?.kind !== "ASSERTION" || typeof r.response !== "string" || r.response.length === 0 || r.response.length > 16_384) return deny("ASSERTION_FAILED");

  const afterAssertion = deps.now();
  if (afterAssertion < receivedChallengeAt || afterAssertion - receivedChallengeAt >= challenge.ttlSeconds * 1000) return deny("CHALLENGE_EXPIRED");

  let rawVerdict: unknown;
  try { rawVerdict = await deps.transport.verify({ challengeId: challenge.challengeId, method: provider.method, response: r.response }, signal); } catch { return deny("VERIFY_FAILED"); }
  const receivedAt = deps.now();
  const parsed = parseVerdict(rawVerdict);
  if (parsed.kind === "REJECTED") return deny("VERDICT_REJECTED");
  if (parsed.kind === "INVALID") return deny("VERDICT_INVALID");
  const v = parsed.verdict;
  if (v.challengeId !== challenge.challengeId || v.purpose !== req.purpose || v.method !== provider.method) return deny("VERDICT_MISMATCH");
  if (!meetsAssurance(v.assurance, challenge.minAssurance) || !meetsAssurance(v.assurance, req.minAssurance)) return deny("ASSURANCE_TOO_LOW");
  if (receivedAt < receivedChallengeAt) return deny("VERDICT_INVALID");
  return { ok: true, grant: mintGrant(v, receivedAt, req) };
}

/** Reuse a still-valid grant from the store, otherwise run the flow and keep the new grant. */
export async function ensureStepUp(requirement: StepUpRequirement, deps: StepUpDeps, store: StepUpGrantStore): Promise<StepUpResult> {
  if (validateRequirement(requirement)) {
    const cached = store.find(requirement, deps.now());
    if (cached && satisfiesStepUp(cached, requirement, deps.now()).ok) return { ok: true, grant: cached };
  }
  const r = await runStepUp(requirement, deps);
  if (r.ok) store.put(r.grant);
  return r;
}
