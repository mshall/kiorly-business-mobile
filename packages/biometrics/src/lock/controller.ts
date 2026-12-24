import { DEFAULT_GRACE_SECONDS, LOCK_PREF_KEYS } from "../constants";
import { guardPort, type BiometricPort, type BiometricCapability } from "../outcome";
import { normalizeGraceSeconds, parseEnabled, shouldLock, type LockSettings } from "./policy";

/**
 * Screen lock controller. Pure state machine over ports (biometric prompt, preferences, clock), no React, no native import.
 *
 * What a successful unlock means: `LocalUnlockResult`, assurance DEVICE_LOCAL, scope SCREEN_LOCK. It re-opens an already authenticated session on this phone.
 * It is not authentication and not step-up: `satisfiesStepUp` (see `step-up`) rejects it by construction.
 *
 * Fail closed: unreadable settings, biometrics that vanished while the lock is on, a clock that went backwards and an unknown prompt answer all keep the app LOCKED.
 * The only ways out of LOCKED are a successful prompt or `resetAfterServerSignIn()`, which the app calls after a genuine server sign-in.
 */
export type LockStatus = "DISABLED" | "UNLOCKED" | "LOCKED";
export type LockReason = "COLD_START" | "BACKGROUND_GRACE" | "MANUAL" | "UNAVAILABLE" | "LOCKOUT" | "SETTINGS_UNREADABLE";

export interface LockState {
  readonly status: LockStatus;
  readonly reason: LockReason | null;
  /** True when the OS prompt cannot be used (vanished enrolment, lockout, unreadable settings): only a server sign-in can open the app. */
  readonly requiresReauth: boolean;
  readonly available: boolean;
  readonly settings: LockSettings;
  /** True when the kill switch `kuxf.biometrics` is explicitly OFF: the lock layer is bypassed, the server session timeout applies. */
  readonly killSwitchOff: boolean;
}

/** Evidence of a local unlock. Deliberately a different shape from a step-up grant. */
export interface LocalUnlockResult { readonly kind: "LOCAL_UNLOCK"; readonly assurance: "DEVICE_LOCAL"; readonly scope: "SCREEN_LOCK" }

export type LockActionCode = "OK" | "ALREADY" | "NOT_AVAILABLE" | "PROOF_FAILED" | "PROOF_CANCELLED" | "LOCKOUT" | "STORAGE_FAILED" | "KILL_SWITCH_OFF";
export interface LockActionResult { readonly ok: boolean; readonly code: LockActionCode }
export interface UnlockResult extends LockActionResult { readonly unlock?: LocalUnlockResult }

/** Privacy-safe event: enumerations only. */
export interface LockEvent { readonly type: "LOCKED" | "UNLOCKED" | "ENABLED" | "DISABLED" | "PROMPT_FAILED" | "KILL_SWITCH"; readonly reason?: LockReason }

export interface PrefsPort { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void> }
export interface ClockPort { now(): number }

export interface LockControllerOptions {
  readonly port: BiometricPort;
  readonly prefs: PrefsPort;
  readonly clock?: ClockPort;
  /** Require a successful prompt to switch the lock off. Default true. */
  readonly requireProofToDisable?: boolean;
  readonly onEvent?: (e: LockEvent) => void;
}

const freezeUnlock = (): LocalUnlockResult => Object.freeze({ kind: "LOCAL_UNLOCK" as const, assurance: "DEVICE_LOCAL" as const, scope: "SCREEN_LOCK" as const });

export class LockController {
  private readonly port: BiometricPort;
  private readonly prefs: PrefsPort;
  private readonly clock: ClockPort;
  private readonly requireProofToDisable: boolean;
  private readonly onEvent?: (e: LockEvent) => void;
  private readonly listeners = new Set<(s: LockState) => void>();
  private backgroundedAt: number | null = null;
  private inflight: Promise<UnlockResult> | null = null;
  private storedEnabled = false;
  private state: LockState = { status: "DISABLED", reason: null, requiresReauth: false, available: false, settings: { enabled: false, graceSeconds: DEFAULT_GRACE_SECONDS }, killSwitchOff: false };

  constructor(o: LockControllerOptions) {
    this.port = guardPort(o.port);
    this.prefs = o.prefs;
    this.clock = o.clock ?? { now: () => Date.now() };
    this.requireProofToDisable = o.requireProofToDisable ?? true;
    this.onEvent = o.onEvent;
  }

  getState(): LockState { return this.state; }
  subscribe(l: (s: LockState) => void): () => void { this.listeners.add(l); return () => { this.listeners.delete(l); }; }

  private emit(e: LockEvent): void { try { this.onEvent?.(e); } catch { /* telemetry never breaks the lock */ } }
  private set(patch: Partial<LockState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) { try { l(this.state); } catch { /* listener errors never break the lock */ } }
  }
  private lock(reason: LockReason, requiresReauth = false): void {
    if (this.state.killSwitchOff) return;
    const was = this.state.status;
    this.set({ status: "LOCKED", reason, requiresReauth });
    if (was !== "LOCKED") this.emit({ type: "LOCKED", reason });
  }

  /** Read settings and capability. A stored "enabled" always starts LOCKED (cold start is locked). Call once at app start. */
  async init(): Promise<LockState> {
    let enabledRaw: string | null; let graceRaw: string | null;
    try { [enabledRaw, graceRaw] = await Promise.all([this.prefs.get(LOCK_PREF_KEYS.enabled), this.prefs.get(LOCK_PREF_KEYS.graceSeconds)]); }
    catch {
      this.storedEnabled = true;
      this.set({ settings: { enabled: true, graceSeconds: DEFAULT_GRACE_SECONDS } });
      this.lock("SETTINGS_UNREADABLE", true);
      return this.state;
    }
    const cap: BiometricCapability = await this.port.capability();
    this.storedEnabled = parseEnabled(enabledRaw);
    const settings: LockSettings = { enabled: this.storedEnabled, graceSeconds: normalizeGraceSeconds(graceRaw) };
    this.set({ settings, available: cap.available });
    if (!settings.enabled) { this.set({ status: "DISABLED", reason: null, requiresReauth: false }); return this.state; }
    if (this.state.killSwitchOff) { this.set({ status: "DISABLED" }); return this.state; }
    if (!cap.available) this.lock("UNAVAILABLE", true); else this.lock("COLD_START");
    return this.state;
  }

  /** Kill switch from the flag snapshot: `false` switches the lock layer off, `true` and `undefined` (flag unknown) keep it on. */
  setKillSwitch(flagValue: boolean | undefined): void {
    const off = flagValue === false;
    if (off === this.state.killSwitchOff) return;
    this.emit({ type: "KILL_SWITCH" });
    if (off) { this.set({ killSwitchOff: true, status: "DISABLED", reason: null, requiresReauth: false }); return; }
    this.set({ killSwitchOff: false, status: this.storedEnabled ? "LOCKED" : "DISABLED", reason: this.storedEnabled ? "COLD_START" : null }); // coming back on never starts unlocked
  }

  async setEnabled(on: boolean): Promise<LockActionResult> {
    if (this.state.killSwitchOff) return { ok: false, code: "KILL_SWITCH_OFF" };
    if (on) {
      const cap = await this.port.capability();
      this.set({ available: cap.available });
      if (!cap.available) return { ok: false, code: "NOT_AVAILABLE" };
      const proof = await this.proof();
      if (!proof.ok) return proof;
    } else if (this.state.settings.enabled && this.requireProofToDisable) {
      const proof = await this.proof();
      if (!proof.ok) return proof;
    }
    try { await this.prefs.set(LOCK_PREF_KEYS.enabled, on ? "1" : "0"); } catch { return { ok: false, code: "STORAGE_FAILED" }; }
    this.storedEnabled = on;
    this.set({ settings: { ...this.state.settings, enabled: on }, status: on ? "UNLOCKED" : "DISABLED", reason: null, requiresReauth: false });
    this.emit({ type: on ? "ENABLED" : "DISABLED" });
    return { ok: true, code: "OK" };
  }

  async setGraceSeconds(raw: unknown): Promise<LockActionResult> {
    const graceSeconds = normalizeGraceSeconds(raw);
    try { await this.prefs.set(LOCK_PREF_KEYS.graceSeconds, String(graceSeconds)); } catch { return { ok: false, code: "STORAGE_FAILED" }; }
    this.set({ settings: { ...this.state.settings, graceSeconds } });
    return { ok: true, code: "OK" };
  }

  /** App went to background or inactive. Only the first call of a background spell counts. */
  onBackground(): void { if (this.backgroundedAt == null) this.backgroundedAt = this.clock.now(); }

  /** App is active again. Locks when the grace period has run out (or the clock is untrustworthy). */
  onForeground(): LockState {
    const at = this.backgroundedAt; this.backgroundedAt = null;
    if (this.state.status === "UNLOCKED" && shouldLock(this.state.settings.enabled, at, this.clock.now(), this.state.settings.graceSeconds)) this.lock("BACKGROUND_GRACE");
    return this.state;
  }

  lockNow(): void { if (this.state.status === "UNLOCKED" && this.state.settings.enabled) this.lock("MANUAL"); }

  /** Ask the OS to unlock. One prompt at a time: a second call while one is open shares its result. */
  unlock(): Promise<UnlockResult> {
    if (this.state.status !== "LOCKED") return Promise.resolve({ ok: true, code: "ALREADY" });
    if (!this.inflight) this.inflight = this.doUnlock().finally(() => { this.inflight = null; });
    return this.inflight;
  }

  private async doUnlock(): Promise<UnlockResult> {
    if (this.state.reason === "SETTINGS_UNREADABLE") return { ok: false, code: "STORAGE_FAILED" }; // never unlock locally on settings we could not read
    if (this.state.reason === "LOCKOUT" || this.state.reason === "UNAVAILABLE") {
      // Try once more: the OS may have recovered (lockout expired, enrolment restored). A success is an ordinary local unlock.
      const cap = await this.port.capability();
      this.set({ available: cap.available });
      if (!cap.available) { this.set({ requiresReauth: true }); return { ok: false, code: "NOT_AVAILABLE" }; }
    }
    const r = await this.port.prompt({ messageKey: "biometrics.prompt.unlock", allowDeviceCredential: true });
    if (r.code === "SUCCESS") {
      this.set({ status: "UNLOCKED", reason: null, requiresReauth: false });
      this.emit({ type: "UNLOCKED" });
      return { ok: true, code: "OK", unlock: freezeUnlock() };
    }
    this.emit({ type: "PROMPT_FAILED" });
    if (r.code === "LOCKOUT") { this.set({ reason: "LOCKOUT", requiresReauth: true }); return { ok: false, code: "LOCKOUT" }; }
    if (r.code === "NOT_AVAILABLE" || r.code === "NOT_ENROLLED") { this.set({ reason: "UNAVAILABLE", requiresReauth: true, available: false }); return { ok: false, code: "NOT_AVAILABLE" }; }
    return { ok: false, code: r.code === "CANCELLED" ? "PROOF_CANCELLED" : "PROOF_FAILED" };
  }

  /**
   * Call ONLY after a genuine server sign-in (the app's real authentication). Clears the lock requirement and switches the lock off so the user re-enrols it deliberately.
   * It is the single non-prompt way out of LOCKED and exists because a lost enrolment must not strand the user.
   */
  async resetAfterServerSignIn(): Promise<void> {
    try { await this.prefs.set(LOCK_PREF_KEYS.enabled, "0"); } catch { /* the in-memory reset below still applies */ }
    this.storedEnabled = false;
    this.set({ settings: { ...this.state.settings, enabled: false }, status: "DISABLED", reason: null, requiresReauth: false });
    this.emit({ type: "DISABLED" });
  }

  private async proof(): Promise<LockActionResult> {
    const r = await this.port.prompt({ messageKey: "biometrics.prompt.confirm", allowDeviceCredential: true });
    if (r.code === "SUCCESS") return { ok: true, code: "OK" };
    if (r.code === "LOCKOUT") return { ok: false, code: "LOCKOUT" };
    if (r.code === "NOT_AVAILABLE" || r.code === "NOT_ENROLLED") return { ok: false, code: "NOT_AVAILABLE" };
    return { ok: false, code: r.code === "CANCELLED" ? "PROOF_CANCELLED" : "PROOF_FAILED" };
  }
}
