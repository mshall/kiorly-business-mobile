import { BarcodeError, type BarcodeErrorCode } from "../errors";
import { classifyCode, type ClassifiedCode } from "../classify";

/** Pure debounce rule (the Business scanner's `shouldAccept`): cameras report the same code many times a second. */
export const shouldAccept = (code: string, last: { code: string; at: number } | null, now: number, windowMs = 1500): boolean =>
  !last || last.code !== code || now - last.at > windowMs;

export interface ScanDebouncer {
  /** True when the code should be handled now; records it. Same code inside the window is dropped, a different code is always accepted. */
  accept(code: string): boolean;
  reset(): void;
}

export function createScanDebouncer(opts: { windowMs?: number; now?: () => number } = {}): ScanDebouncer {
  const windowMs = opts.windowMs ?? 1500;
  if (!Number.isFinite(windowMs) || windowMs < 0) throw new BarcodeError("INVALID_OPTION");
  const now = opts.now ?? Date.now;
  let last: { code: string; at: number } | null = null;
  return {
    accept(raw) {
      const code = raw.trim();
      if (!code) return false;
      const t = now();
      if (!shouldAccept(code, last, t, windowMs)) return false;
      last = { code, at: t };
      return true;
    },
    reset() { last = null; },
  };
}

/** One decoded frame as reported by a native or web scanner. `symbology` is informational (e.g. "qr", "ean13"). */
export interface RawScan { readonly data: string; readonly symbology?: string }

/**
 * Native scanning stays behind this port: an Expo camera adapter, a web BarcodeDetector adapter or a Huawei Scan Kit adapter implements it.
 * No such adapter ships in this package (0.1.0 is pure TypeScript); tests use fake ports.
 */
export interface ScannerPort {
  start(onScan: (scan: RawScan) => void): Promise<void>;
  stop(): Promise<void>;
}
/** Lazy native init: the factory runs on the first `start()`, never at import or session creation. */
export type ScannerPortFactory = () => Promise<ScannerPort>;

export interface ScanSessionOptions {
  factory: ScannerPortFactory;
  /** Called for each accepted (non-empty, debounced) scan. A throw or rejection is reported through `onError` as PORT_FAILED, without the payload. */
  onScan: (scan: ClassifiedCode, symbology?: string) => void | Promise<void>;
  debouncer?: ScanDebouncer;
  /** Kill switch read at every start (flag `kuxf.barcode`). Defaults to enabled. */
  enabled?: () => boolean;
  onError?: (code: BarcodeErrorCode) => void;
}

export interface ScanSession {
  readonly active: boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createScanSession(o: ScanSessionOptions): ScanSession {
  const debouncer = o.debouncer ?? createScanDebouncer();
  let port: ScannerPort | null = null;
  let active = false;
  let starting = false;
  const report = (c: BarcodeErrorCode) => { try { o.onError?.(c); } catch { /* an error sink must never break scanning */ } };
  const handle = (scan: RawScan) => {
    if (!active) return;
    const c = classifyCode(scan.data);
    if (c.kind === "EMPTY" || !debouncer.accept(c.code)) return;
    try {
      const r = o.onScan(c, scan.symbology);
      if (r && typeof (r as Promise<void>).catch === "function") (r as Promise<void>).catch(() => report("PORT_FAILED"));
    } catch { report("PORT_FAILED"); }
  };
  return {
    get active() { return active; },
    async start() {
      if (active || starting) throw new BarcodeError("ALREADY_ACTIVE");
      if (o.enabled && !o.enabled()) throw new BarcodeError("DISABLED");
      starting = true;
      try {
        port ??= await o.factory();
        debouncer.reset();
        active = true;
        await port.start(handle);
      } catch (e) {
        active = false;
        if (e instanceof BarcodeError) throw e;
        throw new BarcodeError("UNAVAILABLE");
      } finally { starting = false; }
    },
    async stop() {
      if (!active) throw new BarcodeError("NOT_ACTIVE");
      active = false;
      debouncer.reset();
      await port?.stop();
    },
  };
}
