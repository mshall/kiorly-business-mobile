/** Connection quality classes. UNKNOWN is a first-class answer: any missing or unreadable signal lands here and never on FAST. */
export const CONNECTION_CLASSES = ["OFFLINE", "SLOW", "MODERATE", "FAST", "UNKNOWN"] as const;
export type ConnectionClass = (typeof CONNECTION_CLASSES)[number];

export type LinkType = "wifi" | "cellular" | "ethernet" | "other" | "none" | "unknown";
export type CellularGeneration = "2g" | "3g" | "4g" | "5g";
export type EffectiveType = "slow-2g" | "2g" | "3g" | "4g";

/**
 * What a platform port may report. Every field is optional or nullable because no platform reports all of them.
 * Deliberately has no network name, address, carrier or any identifier: the adapters copy only these fields.
 */
export interface RawNetworkSignal {
  /** false: the OS says there is no connection. null: not known. */
  readonly connected: boolean | null;
  /** false: connected to a network without internet. null or absent: not known. */
  readonly internetReachable?: boolean | null;
  readonly linkType?: LinkType;
  readonly cellularGeneration?: CellularGeneration | null;
  readonly effectiveType?: EffectiveType | null;
  readonly downlinkMbps?: number | null;
  readonly rttMs?: number | null;
  /** The user or OS asked for reduced data use (web `saveData`). */
  readonly saveData?: boolean | null;
  /** The connection is billed or limited (React Native NetInfo `isConnectionExpensive`). */
  readonly metered?: boolean | null;
}

export const UNKNOWN_SIGNAL: RawNetworkSignal = Object.freeze({ connected: null });

export type Unsubscribe = () => void;

/** The only thing the policy needs from a platform. Implemented by the adapters in `ports` and by fakes in tests. */
export interface NetworkSignalPort {
  /** Latest known signal, synchronously. UNKNOWN_SIGNAL when nothing is known yet. */
  read(): RawNetworkSignal;
  /** Called with every change. Returns an unsubscribe function. Must not throw. */
  subscribe(listener: (signal: RawNetworkSignal) => void): Unsubscribe;
}

export type Random = () => number;
