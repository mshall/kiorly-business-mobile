import { isWearablesEnabled } from "./flag";
import { unsupported } from "./errors";
import { healthMessage, type HealthMessageKey } from "./messages";
import type { Unsupported } from "./types";

export const WEARABLE_KINDS = ["smartwatch", "fitness_band", "smart_ring", "patch", "other_wearable", "unknown"] as const;
export type WearableKind = (typeof WEARABLE_KINDS)[number];
export type WearableViaStore = "healthkit" | "health_connect" | "huawei_health" | "ble_direct";

export interface WearableSource {
  readonly kind: WearableKind;
  readonly viaStore: WearableViaStore;
  readonly deviceLabel: string | null;
  readonly lastSampleAt: string | null;
  readonly lastSyncAt: string | null;
}

export type FreshnessState = "fresh" | "stale" | "never";

export type WearableSummaryResult =
  | { readonly status: "ok"; readonly items: readonly { readonly source: WearableSource; readonly freshness: FreshnessState; readonly messageKey: HealthMessageKey }[] }
  | Unsupported;

const STORES: readonly WearableViaStore[] = ["healthkit", "health_connect", "huawei_health", "ble_direct"];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const isoOrNull = (v: unknown): { iso: string; ms: number } | null => {
  if (typeof v !== "string") return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? { iso: v, ms } : null;
};

const toViaStore = (r: Record<string, unknown>): WearableViaStore | null => {
  if (typeof r.viaStore === "string" && (STORES as readonly string[]).includes(r.viaStore)) return r.viaStore as WearableViaStore;
  if (typeof r.source === "string" && (STORES as readonly string[]).slice(0, 3).includes(r.source)) return r.source as WearableViaStore;
  return null;
};

/** Pure source cards from sample metadata. Never guesses kind from label text and never invents a store; groups by viaStore+kind in first-seen order. */
export function describeSources(samples: readonly unknown[]): WearableSource[] {
  if (!Array.isArray(samples)) return [];
  interface Group { kind: WearableKind; viaStore: WearableViaStore; deviceLabel: string | null; lastSampleIso: string | null; lastSampleMs: number; lastSyncIso: string | null; lastSyncMs: number }
  const groups = new Map<string, Group>();
  for (const item of samples) {
    if (!isObj(item)) continue;
    const viaStore = toViaStore(item);
    if (!viaStore) continue;
    const kind: WearableKind = typeof item.wearableKind === "string" && (WEARABLE_KINDS as readonly string[]).includes(item.wearableKind) ? (item.wearableKind as WearableKind) : "unknown";
    const label = typeof item.deviceLabel === "string" && item.deviceLabel.trim().length > 0 && item.deviceLabel.length <= 100 ? item.deviceLabel.trim() : null;
    const sampleTs = isoOrNull(item.lastSampleAt) ?? isoOrNull(item.start);
    const syncTs = isoOrNull(item.lastSyncAt);
    const key = `${viaStore}|${kind}`;
    let g = groups.get(key);
    if (!g) {
      g = { kind, viaStore, deviceLabel: label, lastSampleIso: sampleTs?.iso ?? null, lastSampleMs: sampleTs?.ms ?? -Infinity, lastSyncIso: syncTs?.iso ?? null, lastSyncMs: syncTs?.ms ?? -Infinity };
      groups.set(key, g);
    } else {
      if (g.deviceLabel === null && label !== null) g.deviceLabel = label;
      if (sampleTs && sampleTs.ms > g.lastSampleMs) { g.lastSampleMs = sampleTs.ms; g.lastSampleIso = sampleTs.iso; }
      if (syncTs && syncTs.ms > g.lastSyncMs) { g.lastSyncMs = syncTs.ms; g.lastSyncIso = syncTs.iso; }
    }
  }
  return [...groups.values()].map((g) => Object.freeze({
    kind: g.kind, viaStore: g.viaStore, deviceLabel: g.deviceLabel, lastSampleAt: g.lastSampleIso, lastSyncAt: g.lastSyncIso,
  }));
}

/** Local staleness from sample timestamp vs injected now: null/invalid sample time never; future skew or invalid policy stale; exact threshold fresh. */
export function freshness(source: WearableSource, nowIso: string, policy: { readonly staleAfterMinutes: number }): FreshnessState {
  const sample = isoOrNull(source?.lastSampleAt);
  if (!sample) return "never";
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(nowMs)) return "stale";
  const mins = policy?.staleAfterMinutes;
  if (typeof mins !== "number" || !Number.isFinite(mins) || mins < 0) return "stale";
  const ageMs = nowMs - sample.ms;
  if (ageMs < 0) return "stale";
  return ageMs <= mins * 60_000 ? "fresh" : "stale";
}

export function wearableSummary(flagValue: boolean | null | undefined, samples: readonly unknown[], nowIso: string, policy: { readonly staleAfterMinutes: number }): WearableSummaryResult {
  if (!isWearablesEnabled(flagValue)) return unsupported("kill_switch");
  const sources = describeSources(samples);
  return {
    status: "ok",
    items: sources.map((s) => {
      const f = freshness(s, nowIso, policy);
      const messageKey: HealthMessageKey = f === "fresh" ? "freshness.fresh" : f === "stale" ? "freshness.stale" : "freshness.never";
      return { source: s, freshness: f, messageKey };
    }),
  };
}

export function wearableFreshnessLabel(locale: string, state: FreshnessState): string {
  return healthMessage(locale, (`freshness.${state}`) as HealthMessageKey);
}
