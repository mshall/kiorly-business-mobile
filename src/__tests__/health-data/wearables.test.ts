import {
  WEARABLE_KINDS, describeSources, freshness, wearableSummary, wearableFreshnessLabel,
  WEARABLES_FLAG_KEY, HEALTH_DATA_FLAG_KEY, isWearablesEnabled, normaliseSample,
} from "../../../packages/health-data/src";
import type { WearableSource } from "../../../packages/health-data/src";

const NOW = "2026-12-25T10:30:00.000Z";

describe("CAP-23 wearables flag helpers and pure source derivation", () => {
  it("flag keys schema-valid and default ON unless strict false; 6 closed kinds", () => {
    expect(WEARABLES_FLAG_KEY).toBe("kuxf.wearables");
    expect(HEALTH_DATA_FLAG_KEY).toBe("kuxf.health_data");
    for (const k of [WEARABLES_FLAG_KEY, HEALTH_DATA_FLAG_KEY]) expect(k).toMatch(/^[a-z0-9_.<>]+$/);
    expect(isWearablesEnabled(undefined)).toBe(true);
    expect(isWearablesEnabled(false)).toBe(false);
    expect([...WEARABLE_KINDS].sort()).toEqual(["fitness_band", "other_wearable", "patch", "smart_ring", "smartwatch", "unknown"].sort());
  });

  it("derive viaStore from explicit viaStore or HealthSample source; never guess kind from deviceLabel text; skip unknown store", () => {
    const realSample = normaliseSample({ value: 80, unit: "bpm", start: "2026-12-25T10:00:00.000Z", end: "2026-12-25T10:01:00.000Z" }, "heart_rate", "healthkit");
    expect(realSample).not.toBeNull();
    const rows = [
      { ...realSample!, wearableKind: "smartwatch", lastSyncAt: "2026-12-25T10:15:00.000Z", deviceLabel: "Watch A" },
      { source: "health_connect", wearableKind: "fitness_band", start: "2026-12-25T09:00:00.000Z" },
      { source: "healthkit", deviceLabel: "Apple Watch Ultra" }, // no wearableKind -> MUST be unknown, not guessed from label!
      { viaStore: "ble_direct", wearableKind: "smart_ring", lastSampleAt: "2026-12-25T10:20:00.000Z" },
      { wearableKind: "smartwatch", lastSampleAt: "2026-12-25T10:20:00.000Z" }, // no viaStore and no source -> skipped, never guessed
    ];
    const s = describeSources(rows as never);
    expect(s).toHaveLength(4);
    expect(s.map((x) => x.kind)).toEqual(["smartwatch", "fitness_band", "unknown", "smart_ring"]);
    expect(s[0]).toMatchObject({ kind: "smartwatch", viaStore: "healthkit", deviceLabel: "Watch A", lastSampleAt: "2026-12-25T10:00:00.000Z", lastSyncAt: "2026-12-25T10:15:00.000Z" });
    expect(s[2]).toMatchObject({ kind: "unknown", viaStore: "healthkit" });
    expect(s[3]).toMatchObject({ kind: "smart_ring", viaStore: "ble_direct" });
    expect(describeSources(null as never)).toEqual([]);
  });

  it("aggregates groups by viaStore and kind keeping max valid timestamps and first non-null label", () => {
    const rows = [
      { viaStore: "healthkit", wearableKind: "smartwatch", deviceLabel: "W1", lastSampleAt: "2026-12-25T09:00:00.000Z", lastSyncAt: "2026-12-25T09:05:00.000Z" },
      { viaStore: "healthkit", wearableKind: "smartwatch", deviceLabel: "W2", lastSampleAt: "2026-12-25T10:00:00.000Z", lastSyncAt: "2026-12-25T10:05:00.000Z" },
      { viaStore: "healthkit", wearableKind: "fitness_band", deviceLabel: "B1", lastSampleAt: "bad-date" },
    ];
    const s = describeSources(rows);
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ deviceLabel: "W1", lastSampleAt: "2026-12-25T10:00:00.000Z", lastSyncAt: "2026-12-25T10:05:00.000Z" });
    expect(s[1]).toMatchObject({ deviceLabel: "B1", lastSampleAt: null });
  });
});

describe("CAP-23 freshness boundaries and kill-switch summary", () => {
  const src: WearableSource = { kind: "smartwatch", viaStore: "healthkit", deviceLabel: null, lastSampleAt: "2026-12-25T10:00:00.000Z", lastSyncAt: null };

  it("fresh at exact threshold, stale +1ms, never for null/invalid lastSampleAt, stale on future clock skew or invalid policy", () => {
    expect(freshness(src, NOW, { staleAfterMinutes: 30 })).toBe("fresh");
    expect(freshness(src, "2026-12-25T10:30:00.001Z", { staleAfterMinutes: 30 })).toBe("stale");
    expect(freshness(src, "2026-12-25T09:00:00.000Z", { staleAfterMinutes: 30 })).toBe("stale"); // future sample vs now
    expect(freshness({ ...src, lastSampleAt: null }, NOW, { staleAfterMinutes: 30 })).toBe("never");
    expect(freshness({ ...src, lastSampleAt: "nope" }, NOW, { staleAfterMinutes: 30 })).toBe("never");
    expect(freshness(src, "invalid-now", { staleAfterMinutes: 30 })).toBe("stale");
    expect(freshness(src, NOW, { staleAfterMinutes: -1 })).toBe("stale");
  });

  it("wearableSummary hides content on kill switch false via exact Unsupported kill_switch, and labels localized", () => {
    expect(wearableSummary(false, [src], NOW, { staleAfterMinutes: 30 })).toEqual({ status: "unsupported", reason: "kill_switch" });
    const ok = wearableSummary(true, [src], NOW, { staleAfterMinutes: 30 });
    expect(ok.status).toBe("ok");
    if (ok.status !== "ok") throw new Error("expected ok");
    expect(ok.items).toHaveLength(1);
    expect(ok.items[0]).toMatchObject({ freshness: "fresh", messageKey: "freshness.fresh" });
    for (const l of ["ar", "en", "fr", "es"]) {
      for (const st of ["fresh", "stale", "never"] as const) expect(wearableFreshnessLabel(l, st).length).toBeGreaterThan(2);
    }
  });
});
