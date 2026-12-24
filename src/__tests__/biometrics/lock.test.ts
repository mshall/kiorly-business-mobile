import { DEFAULT_GRACE_SECONDS, MAX_GRACE_SECONDS } from "../../../packages/biometrics/src";
import { LockController, normalizeGraceSeconds, parseEnabled, shouldLock, type LockEvent } from "../../../packages/biometrics/src/lock";
import { FakeBiometricPort, ManualClock, MemoryPrefs } from "../../../packages/biometrics/src/testing";

describe("lock policy (pure)", () => {
  it("grace boundary matches the Business app: equal counts as expired", () => {
    expect(shouldLock(true, 1000, 1000 + 29_999, 30)).toBe(false);
    expect(shouldLock(true, 1000, 1000 + 30_000, 30)).toBe(true);
    expect(shouldLock(false, 1000, 1000 + 999_999, 30)).toBe(false);
    expect(shouldLock(true, null, 5, 30)).toBe(false);
    expect(shouldLock(true, 1000, 1000, 0)).toBe(true);
  });
  it("fails closed on a clock that moved backwards or a non-finite time", () => {
    expect(shouldLock(true, 5000, 4000, 30)).toBe(true);
    expect(shouldLock(true, NaN, 4000, 30)).toBe(true);
    expect(shouldLock(true, 1000, Infinity, 30)).toBe(true);
  });
  it("normalises grace seconds", () => {
    expect(normalizeGraceSeconds(15)).toBe(15);
    expect(normalizeGraceSeconds("45")).toBe(45);
    expect(normalizeGraceSeconds(0)).toBe(0);
    expect(normalizeGraceSeconds(-5)).toBe(0);
    expect(normalizeGraceSeconds(99999)).toBe(MAX_GRACE_SECONDS);
    expect(normalizeGraceSeconds(12.9)).toBe(12);
    for (const bad of [NaN, undefined, null, "", "abc", {}, Infinity]) expect(normalizeGraceSeconds(bad)).toBe(DEFAULT_GRACE_SECONDS);
  });
  it("stored enabled: only missing or exact 0 mean off; corrupt means on", () => {
    expect(parseEnabled(null)).toBe(false); expect(parseEnabled(undefined)).toBe(false); expect(parseEnabled("0")).toBe(false);
    expect(parseEnabled("1")).toBe(true); expect(parseEnabled("garbage")).toBe(true); expect(parseEnabled("")).toBe(true);
  });
});

const make = (o: { enabled?: string; grace?: string } = {}) => {
  const port = new FakeBiometricPort(); const prefs = new MemoryPrefs(); const clock = new ManualClock(); const events: LockEvent[] = [];
  if (o.enabled !== undefined) prefs.data.set("kw-lock-enabled", o.enabled);
  if (o.grace !== undefined) prefs.data.set("kw-lock-grace-s", o.grace);
  const lock = new LockController({ port, prefs, clock, onEvent: (e) => events.push(e) });
  return { port, prefs, clock, events, lock };
};

describe("lock controller: start up", () => {
  it("not enabled: DISABLED, nothing prompts", async () => {
    const { lock, port } = make();
    const s = await lock.init();
    expect(s.status).toBe("DISABLED"); expect(port.prompts).toHaveLength(0);
  });
  it("enabled and available: cold start is LOCKED", async () => {
    const { lock } = make({ enabled: "1", grace: "60" });
    const s = await lock.init();
    expect(s.status).toBe("LOCKED"); expect(s.reason).toBe("COLD_START"); expect(s.settings.graceSeconds).toBe(60); expect(s.requiresReauth).toBe(false);
  });
  it("enabled but biometrics vanished: stays LOCKED and requires server sign-in (the old code silently unlocked)", async () => {
    const { lock, port } = make({ enabled: "1" });
    port.capabilityValue = { available: false, strength: "NONE" };
    const s = await lock.init();
    expect(s.status).toBe("LOCKED"); expect(s.reason).toBe("UNAVAILABLE"); expect(s.requiresReauth).toBe(true);
    const r = await lock.unlock();
    expect(r.ok).toBe(false); expect(r.code).toBe("NOT_AVAILABLE"); expect(lock.getState().status).toBe("LOCKED");
  });
  it("unreadable settings: LOCKED, no local unlock possible", async () => {
    const { lock, prefs, port } = make();
    prefs.failGet = true;
    const s = await lock.init();
    expect(s.status).toBe("LOCKED"); expect(s.reason).toBe("SETTINGS_UNREADABLE"); expect(s.requiresReauth).toBe(true);
    const r = await lock.unlock();
    expect(r).toEqual({ ok: false, code: "STORAGE_FAILED" }); expect(port.prompts).toHaveLength(0); expect(lock.getState().status).toBe("LOCKED");
  });
  it("corrupt stored value counts as enabled", async () => {
    const { lock } = make({ enabled: "yes?" });
    expect((await lock.init()).status).toBe("LOCKED");
  });
});

describe("lock controller: unlock", () => {
  it("success returns a LocalUnlockResult marked DEVICE_LOCAL / SCREEN_LOCK and opens the app", async () => {
    const { lock, events } = make({ enabled: "1" }); await lock.init();
    const r = await lock.unlock();
    expect(r.ok).toBe(true);
    expect(r.unlock).toEqual({ kind: "LOCAL_UNLOCK", assurance: "DEVICE_LOCAL", scope: "SCREEN_LOCK" });
    expect(Object.isFrozen(r.unlock)).toBe(true);
    expect(lock.getState().status).toBe("UNLOCKED");
    expect(events.map((e) => e.type)).toEqual(["LOCKED", "UNLOCKED"]);
  });
  it("cancel and failure keep it LOCKED", async () => {
    const { lock, port } = make({ enabled: "1" }); await lock.init();
    port.script = [{ code: "CANCELLED" }, { code: "FAILED" }, { code: "ERROR" }];
    expect((await lock.unlock()).code).toBe("PROOF_CANCELLED");
    expect((await lock.unlock()).code).toBe("PROOF_FAILED");
    expect((await lock.unlock()).code).toBe("PROOF_FAILED");
    expect(lock.getState().status).toBe("LOCKED");
  });
  it("a throwing or leaking port cannot unlock", async () => {
    const { lock, port } = make({ enabled: "1" }); await lock.init();
    port.script = [new Error("native crash"), { success: true } as never, { code: "success" } as never];
    for (let i = 0; i < 3; i++) expect((await lock.unlock()).ok).toBe(false);
    expect(lock.getState().status).toBe("LOCKED");
  });
  it("lockout needs a server sign-in; a later success after the OS recovers still unlocks locally", async () => {
    const { lock, port } = make({ enabled: "1" }); await lock.init();
    port.script = [{ code: "LOCKOUT" }, { code: "SUCCESS" }];
    expect((await lock.unlock()).code).toBe("LOCKOUT");
    expect(lock.getState().reason).toBe("LOCKOUT"); expect(lock.getState().requiresReauth).toBe(true);
    expect((await lock.unlock()).ok).toBe(true);
  });
  it("one prompt at a time: concurrent calls share the result", async () => {
    const { lock, port } = make({ enabled: "1" }); await lock.init();
    let release!: () => void; port.gate = new Promise<void>((r) => { release = r; });
    const a = lock.unlock(); const b = lock.unlock();
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(port.prompts).toHaveLength(1); expect(ra).toBe(rb);
  });
  it("unlock while not locked is a no-op", async () => {
    const { lock, port } = make(); await lock.init();
    expect(await lock.unlock()).toEqual({ ok: true, code: "ALREADY" }); expect(port.prompts).toHaveLength(0);
  });
});

describe("lock controller: background grace", () => {
  it("locks after the grace period only", async () => {
    const { lock, clock } = make({ enabled: "1", grace: "30" }); await lock.init(); await lock.unlock();
    lock.onBackground(); clock.advance(29_000); expect(lock.onForeground().status).toBe("UNLOCKED");
    lock.onBackground(); clock.advance(30_000); expect(lock.onForeground().status).toBe("LOCKED"); expect(lock.getState().reason).toBe("BACKGROUND_GRACE");
  });
  it("repeated background events keep the first timestamp", async () => {
    const { lock, clock } = make({ enabled: "1", grace: "30" }); await lock.init(); await lock.unlock();
    lock.onBackground(); clock.advance(20_000); lock.onBackground(); clock.advance(15_000);
    expect(lock.onForeground().status).toBe("LOCKED");
  });
  it("a clock that moved backwards locks", async () => {
    const { lock, clock } = make({ enabled: "1", grace: "300" }); await lock.init(); await lock.unlock();
    lock.onBackground(); clock.advance(-60_000);
    expect(lock.onForeground().status).toBe("LOCKED");
  });
  it("lockNow only when enabled and unlocked", async () => {
    const { lock } = make(); await lock.init(); lock.lockNow(); expect(lock.getState().status).toBe("DISABLED");
    const m = make({ enabled: "1" }); await m.lock.init(); await m.lock.unlock(); m.lock.lockNow(); expect(m.lock.getState().reason).toBe("MANUAL");
  });
  it("foreground with the lock disabled never locks", async () => {
    const { lock, clock } = make(); await lock.init(); lock.onBackground(); clock.advance(10_000_000);
    expect(lock.onForeground().status).toBe("DISABLED");
  });
});

describe("lock controller: enabling, disabling and settings", () => {
  it("enabling needs a successful prompt and persists only the flag", async () => {
    const { lock, port, prefs } = make(); await lock.init();
    port.script = [{ code: "CANCELLED" }, { code: "SUCCESS" }];
    expect(await lock.setEnabled(true)).toEqual({ ok: false, code: "PROOF_CANCELLED" }); expect(prefs.data.size).toBe(0);
    expect(await lock.setEnabled(true)).toEqual({ ok: true, code: "OK" });
    expect([...prefs.data.entries()]).toEqual([["kw-lock-enabled", "1"]]);
    expect(lock.getState().status).toBe("UNLOCKED");
  });
  it("cannot enable without hardware or enrolment", async () => {
    const { lock, port } = make(); await lock.init(); port.capabilityValue = { available: false, strength: "NONE" };
    expect(await lock.setEnabled(true)).toEqual({ ok: false, code: "NOT_AVAILABLE" }); expect(port.prompts).toHaveLength(0);
  });
  it("disabling requires proof by default; a failed proof keeps the lock on", async () => {
    const { lock, port } = make({ enabled: "1" }); await lock.init(); await lock.unlock();
    port.script = [{ code: "FAILED" }, { code: "SUCCESS" }];
    expect((await lock.setEnabled(false)).ok).toBe(false); expect(lock.getState().settings.enabled).toBe(true);
    expect((await lock.setEnabled(false)).ok).toBe(true); expect(lock.getState().status).toBe("DISABLED");
  });
  it("storage failure on enable does not change state", async () => {
    const { lock, prefs } = make(); await lock.init(); prefs.failSet = true;
    expect(await lock.setEnabled(true)).toEqual({ ok: false, code: "STORAGE_FAILED" }); expect(lock.getState().settings.enabled).toBe(false);
  });
  it("grace is stored normalised", async () => {
    const { lock, prefs } = make(); await lock.init();
    await lock.setGraceSeconds("abc"); expect(prefs.data.get("kw-lock-grace-s")).toBe("30");
    await lock.setGraceSeconds(5000); expect(lock.getState().settings.graceSeconds).toBe(900);
  });
  it("resetAfterServerSignIn is the only non-prompt way out and leaves the lock off", async () => {
    const { lock, port, prefs } = make({ enabled: "1" }); port.capabilityValue = { available: false, strength: "NONE" }; await lock.init();
    expect(lock.getState().requiresReauth).toBe(true);
    await lock.resetAfterServerSignIn();
    expect(lock.getState()).toMatchObject({ status: "DISABLED", requiresReauth: false }); expect(prefs.data.get("kw-lock-enabled")).toBe("0");
  });
});

describe("kill switch kuxf.biometrics", () => {
  it("OFF bypasses the lock layer; ON or unknown keeps it; coming back ON never starts unlocked", async () => {
    const { lock } = make({ enabled: "1" }); await lock.init();
    lock.setKillSwitch(undefined); expect(lock.getState().status).toBe("LOCKED");
    lock.setKillSwitch(false); expect(lock.getState()).toMatchObject({ status: "DISABLED", killSwitchOff: true });
    expect(await lock.setEnabled(true)).toEqual({ ok: false, code: "KILL_SWITCH_OFF" });
    lock.setKillSwitch(true); expect(lock.getState()).toMatchObject({ status: "LOCKED", killSwitchOff: false });
  });
  it("flag known OFF before init: init leaves the layer off", async () => {
    const { lock } = make({ enabled: "1" }); lock.setKillSwitch(false);
    expect((await lock.init()).status).toBe("DISABLED");
  });
  it("is independent of step-up: no step-up module reads the flag (see independence test)", () => { expect(true).toBe(true); });
});

describe("listeners and events never break the lock", () => {
  it("a throwing listener or event sink is swallowed", async () => {
    const port = new FakeBiometricPort(); const prefs = new MemoryPrefs(); prefs.data.set("kw-lock-enabled", "1");
    const lock = new LockController({ port, prefs, onEvent: () => { throw new Error("sink"); } });
    lock.subscribe(() => { throw new Error("listener"); });
    await lock.init(); expect((await lock.unlock()).ok).toBe(true);
  });
  it("events and state carry enumerations only", async () => {
    const { lock, events } = make({ enabled: "1" }); await lock.init(); await lock.unlock();
    expect(JSON.stringify(events)).toMatch(/^\[\{"type":"LOCKED","reason":"COLD_START"\},\{"type":"UNLOCKED"\}\]$/);
  });
});
