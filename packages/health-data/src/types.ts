export const HEALTH_TYPES = [
  "steps", "heart_rate", "resting_heart_rate", "blood_pressure", "blood_glucose", "oxygen_saturation", "body_temperature", "weight", "height", "sleep_session",
] as const;
export type HealthType = (typeof HEALTH_TYPES)[number];

export const SOURCES = ["healthkit", "health_connect", "huawei_health"] as const;
export type Source = (typeof SOURCES)[number];

export type UnsupportedReason = "platform" | "no_native_port" | "store_not_declared" | "kill_switch" | "source_unavailable";
export interface Unsupported {
  readonly status: "unsupported";
  readonly reason: UnsupportedReason;
}

export const CONSENT_PURPOSES = ["clinic_review", "self_tracking"] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

export interface ConsentPlanItem {
  readonly type: HealthType;
  readonly purpose: ConsentPurpose;
  readonly messageKey: string;
}

export interface ConsentEntry {
  readonly type: HealthType;
  readonly purpose: ConsentPurpose;
  readonly textVersion: string;
  readonly recordedAt: string;
  withdrawnAt: string | null;
}

export type Awaitable<T> = T | Promise<T>;

export interface ConsentStore {
  record(entry: ConsentEntry): Awaitable<void>;
  markWithdrawn(type: HealthType, atIso: string): Awaitable<void>;
}

export interface HealthCachePort {
  read(): Awaitable<readonly HealthSample[]>;
  write(items: readonly HealthSample[]): Awaitable<void>;
  clear(): Awaitable<void>;
}

export interface RawSample {
  readonly value: number;
  readonly unit: string;
  readonly start: string;
  readonly end: string;
  readonly origin?: string;
}

export interface HealthSample {
  readonly type: HealthType;
  readonly value: number;
  readonly unit: string;
  readonly start: string;
  readonly end: string;
  readonly source: Source;
  readonly origin: "device" | "manual_entry" | "unknown";
  readonly assurance: "consumer_wellness";
  readonly confirmedByHuman: false;
}

export interface HealthPort {
  readonly source: Source;
  availability(): Promise<"available" | "needs_install" | "unavailable">;
  requestRead(types: HealthType[]): Promise<{ granted: HealthType[] }>;
  read(type: HealthType, range: { from: string; to: string }): Promise<RawSample[]>;
}

export type InvalidConsentReason = "unknown_type" | "unknown_purpose" | "empty_types";
export type ConnectResult =
  | { readonly status: "connected"; readonly source: Source; readonly granted: readonly HealthType[] }
  | { readonly status: "partial"; readonly source: Source; readonly granted: readonly HealthType[] }
  | { readonly status: "denied"; readonly source: Source; readonly granted: readonly [] }
  | { readonly status: "invalid"; readonly reason: InvalidConsentReason }
  | { readonly status: "failed"; readonly reason: "consent_store_failed" }
  | Unsupported;

export type ReadResult =
  | { readonly status: "samples"; readonly items: readonly HealthSample[] }
  | { readonly status: "no_data_or_not_permitted" }
  | { readonly status: "limited"; readonly items: readonly HealthSample[] }
  | { readonly status: "invalid"; readonly reason: "unknown_type" | "bad_range" }
  | { readonly status: "failed"; readonly reason: "read_failed" }
  | Unsupported;
