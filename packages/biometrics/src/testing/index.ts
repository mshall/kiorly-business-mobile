import { UNAVAILABLE_CAPABILITY, type BiometricCapability, type BiometricPort, type PromptOutcome, type PromptRequest } from "../outcome";
import type { AssertionProvider, ProviderResult, StepUpTransport } from "../stepup/coordinator";
import type { StepUpAssertion, StepUpRequirement } from "../stepup/types";
import type { ClockPort, PrefsPort } from "../lock/controller";
import type { StepUpMethod } from "../assurance";

/** Test doubles. No native code, no randomness. Importing this entry in an app bundle is pointless but harmless. */
export class FakeBiometricPort implements BiometricPort {
  capabilityValue: BiometricCapability = { available: true, strength: "STRONG" };
  /** Answers consumed in order; the last one repeats. */
  script: Array<PromptOutcome | Error | Record<string, unknown>> = [{ code: "SUCCESS" }];
  prompts: PromptRequest[] = [];
  gate: Promise<void> | null = null;
  async capability(): Promise<BiometricCapability> { return this.capabilityValue; }
  async prompt(req: PromptRequest): Promise<PromptOutcome> {
    this.prompts.push(req);
    if (this.gate) await this.gate;
    const next = this.script.length > 1 ? this.script.shift()! : this.script[0]!;
    if (next instanceof Error) throw next;
    return next as PromptOutcome;
  }
  static unavailable(): FakeBiometricPort { const f = new FakeBiometricPort(); f.capabilityValue = UNAVAILABLE_CAPABILITY; f.script = [{ code: "NOT_AVAILABLE" }]; return f; }
}

export class MemoryPrefs implements PrefsPort {
  readonly data = new Map<string, string>();
  failGet = false; failSet = false;
  async get(k: string): Promise<string | null> { if (this.failGet) throw new Error("storage"); return this.data.get(k) ?? null; }
  async set(k: string, v: string): Promise<void> { if (this.failSet) throw new Error("storage"); this.data.set(k, v); }
}

export class ManualClock implements ClockPort {
  constructor(public t = 1_000_000) {}
  now(): number { return this.t; }
  advance(ms: number): void { this.t += ms; }
}

export class FakeStepUpTransport implements StepUpTransport {
  challengeAnswer: unknown | Error;
  verifyAnswer: unknown | Error;
  requests: StepUpRequirement[] = [];
  assertions: StepUpAssertion[] = [];
  constructor(o: { challenge: unknown | Error; verdict: unknown | Error }) { this.challengeAnswer = o.challenge; this.verifyAnswer = o.verdict; }
  async requestChallenge(r: StepUpRequirement): Promise<unknown> { this.requests.push(r); if (this.challengeAnswer instanceof Error) throw this.challengeAnswer; return this.challengeAnswer; }
  async verify(a: StepUpAssertion): Promise<unknown> { this.assertions.push(a); if (this.verifyAnswer instanceof Error) throw this.verifyAnswer; return this.verifyAnswer; }
}

export class FakeProvider implements AssertionProvider {
  calls = 0;
  constructor(readonly method: StepUpMethod, public available = true, public result: ProviderResult | Error | unknown = { kind: "ASSERTION", response: "assertion-opaque-value" }) {}
  async isAvailable(): Promise<boolean> { return this.available; }
  async getAssertion(): Promise<ProviderResult> { this.calls++; if (this.result instanceof Error) throw this.result; return this.result as ProviderResult; }
}

/** A well-formed server challenge and verdict for tests; override fields to build the bad cases. */
export const sampleChallenge = (over: Record<string, unknown> = {}) => ({
  challengeId: "ch-0001", purpose: "payout.change", minAssurance: "PASSKEY_UV", allowedMethods: ["PASSKEY", "PRIVILEGED_MFA"], nonce: "bm9uY2Utc2FtcGxlLTAwMQ", ttlSeconds: 120, ...over,
});
export const sampleVerdict = (over: Record<string, unknown> = {}) => ({
  verified: true, challengeId: "ch-0001", purpose: "payout.change", method: "PASSKEY", assurance: "PASSKEY_UV", ttlSeconds: 300, proof: "server-signed-proof-sample", ...over,
});
