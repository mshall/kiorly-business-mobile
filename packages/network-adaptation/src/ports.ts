import { sanitizeSignal } from "./sanitize";
import { UNKNOWN_SIGNAL, type NetworkSignalPort, type RawNetworkSignal, type Unsubscribe } from "./types";

/* ---- React Native NetInfo -------------------------------------------------------------------------------------------------------------
 * Structural types only: this package never imports `@react-native-community/netinfo`. The app passes the module's default export in.
 * The state objects carry network names and addresses on some platforms; they are read for the fields below and nothing else.
 */
export interface NetInfoStateLike {
  readonly type?: unknown;
  readonly isConnected?: unknown;
  readonly isInternetReachable?: unknown;
  readonly details?: { readonly isConnectionExpensive?: unknown; readonly cellularGeneration?: unknown } | null;
}
export interface NetInfoLike {
  addEventListener(listener: (state: NetInfoStateLike) => void): () => void;
  fetch?(): Promise<NetInfoStateLike>;
}

const NETINFO_LINK: Readonly<Record<string, RawNetworkSignal["linkType"]>> = { none: "none", wifi: "wifi", cellular: "cellular", ethernet: "ethernet", unknown: "unknown", bluetooth: "other", vpn: "other", wimax: "other", other: "other" };

export function signalFromNetInfo(state: NetInfoStateLike | null | undefined): RawNetworkSignal {
  if (typeof state !== "object" || state === null) return UNKNOWN_SIGNAL;
  const type = typeof state.type === "string" ? state.type : "unknown";
  return sanitizeSignal({
    connected: typeof state.isConnected === "boolean" ? state.isConnected : null,
    internetReachable: state.isInternetReachable,
    linkType: NETINFO_LINK[type] ?? "unknown",
    cellularGeneration: state.details?.cellularGeneration,
    metered: state.details?.isConnectionExpensive,
  });
}

export function createNetInfoPort(netInfo: NetInfoLike | null | undefined): NetworkSignalPort {
  let last: RawNetworkSignal = UNKNOWN_SIGNAL;
  const listeners = new Set<(s: RawNetworkSignal) => void>();
  let unsubscribeNative: Unsubscribe | null = null;
  const push = (state: NetInfoStateLike) => {
    last = signalFromNetInfo(state);
    for (const l of [...listeners]) { try { l(last); } catch { /* a listener must not break the port */ } }
  };
  const start = () => {
    if (unsubscribeNative || !netInfo) return;
    try {
      unsubscribeNative = netInfo.addEventListener(push);
      netInfo.fetch?.().then(push, () => { /* stays UNKNOWN */ });
    } catch { unsubscribeNative = null; /* module unusable: stays UNKNOWN, requests still fail honestly */ }
  };
  return {
    read: () => last,
    subscribe(listener) {
      listeners.add(listener);
      start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && unsubscribeNative) { try { unsubscribeNative(); } catch { /* ignore */ } unsubscribeNative = null; }
      };
    },
  };
}

/* ---- Web: navigator.onLine and the Network Information API --------------------------------------------------------------------------------
 * The Network Information API has limited availability (Chromium-family browsers; not in Safari or Firefox: PLATFORM_FACTS, support UNVERIFIED).
 * Without `navigator.connection` the port reports only online or offline; the class then stays UNKNOWN.
 */
export interface ConnectionLike {
  readonly effectiveType?: unknown;
  readonly downlink?: unknown;
  readonly rtt?: unknown;
  readonly saveData?: unknown;
  readonly type?: unknown;
  addEventListener?(type: "change", listener: () => void): void;
  removeEventListener?(type: "change", listener: () => void): void;
}
export interface WebGlobalLike {
  readonly navigator?: { readonly onLine?: unknown; readonly connection?: ConnectionLike | null } | null;
  addEventListener?(type: "online" | "offline", listener: () => void): void;
  removeEventListener?(type: "online" | "offline", listener: () => void): void;
}

const WEB_LINK: Readonly<Record<string, RawNetworkSignal["linkType"]>> = { none: "none", wifi: "wifi", cellular: "cellular", ethernet: "ethernet", unknown: "unknown", bluetooth: "other", wimax: "other", other: "other" };

export function signalFromWeb(g: WebGlobalLike | null | undefined): RawNetworkSignal {
  const nav = g?.navigator;
  if (!nav) return UNKNOWN_SIGNAL;
  const c = nav.connection;
  return sanitizeSignal({
    connected: typeof nav.onLine === "boolean" ? nav.onLine : null,
    effectiveType: c?.effectiveType,
    downlinkMbps: c?.downlink,
    rttMs: c?.rtt,
    saveData: c?.saveData,
    linkType: typeof c?.type === "string" ? WEB_LINK[c.type] : undefined,
  });
}

/** `globalLike` defaults to `globalThis`. Pass a fake in tests. Never throws when the platform has no navigator or no Network Information API. */
export function createWebNetworkPort(globalLike?: WebGlobalLike | null): NetworkSignalPort {
  const g: WebGlobalLike | null = globalLike === undefined ? (globalThis as unknown as WebGlobalLike) : globalLike;
  return {
    read: () => signalFromWeb(g),
    subscribe(listener) {
      if (!g) return () => undefined;
      const fire = () => { try { listener(signalFromWeb(g)); } catch { /* ignore */ } };
      const conn = g.navigator?.connection ?? null;
      try { g.addEventListener?.("online", fire); g.addEventListener?.("offline", fire); conn?.addEventListener?.("change", fire); } catch { /* ignore */ }
      return () => { try { g.removeEventListener?.("online", fire); g.removeEventListener?.("offline", fire); conn?.removeEventListener?.("change", fire); } catch { /* ignore */ } };
    },
  };
}

/* ---- Manual port for tests and for apps that already own the signal ---------------------------------------------------------------------- */
export interface ManualPort extends NetworkSignalPort { emit(signal: RawNetworkSignal): void; readonly listenerCount: number }
export function createManualPort(initial: RawNetworkSignal = UNKNOWN_SIGNAL): ManualPort {
  let last = sanitizeSignal(initial);
  const listeners = new Set<(s: RawNetworkSignal) => void>();
  return {
    read: () => last,
    subscribe(l) { listeners.add(l); return () => { listeners.delete(l); }; },
    emit(signal) { last = sanitizeSignal(signal); for (const l of [...listeners]) { try { l(last); } catch { /* ignore */ } } },
    get listenerCount() { return listeners.size; },
  };
}
