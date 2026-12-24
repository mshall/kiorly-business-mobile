import { CaptureError, type CaptureErrorCode } from "../errors";
import { MODE_POLICIES, TRANSFORM_OPERATIONS, type CaptureMode } from "../modes";
import { assertEntryAllowed, assertOperationAllowed, type EntryPath } from "../policy";
import type { AdapterRegistry } from "../registry";
import type { AdapterId, CaptureAdapter, CaptureCapabilities, CaptureOutcome, CaptureRequest, PlatformId } from "../types";
import { isFallbackable, toCaptureError } from "./errors";
import type { CaptureMetrics } from "./metrics";

/* ---------------------------------------------------------------- adapter selection */

export type AttemptResult = "SELECTED" | "NO_ADAPTER" | "LOAD_FAILED" | "DETECT_FAILED" | "DETECT_TIMEOUT" | "NO_USABLE_ENTRY";
export interface AdapterAttempt { readonly platform: PlatformId; readonly adapterId?: AdapterId; readonly result: AttemptResult; readonly code?: CaptureErrorCode }
export interface AdapterSelection {
  readonly adapter: CaptureAdapter;
  readonly capabilities: CaptureCapabilities;
  readonly plan: EntryPlan;
  readonly attempts: readonly AdapterAttempt[];
}

export interface SelectOptions {
  readonly mode: CaptureMode;
  readonly detectTimeoutMs?: number;
  readonly planOptions?: PlanOptions;
  /** Injected for tests. */
  readonly timers?: { set(fn: () => void, ms: number): unknown; clear(h: unknown): void };
}

const defaultTimers = { set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) };

class DetectTimeout extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number, timers: NonNullable<SelectOptions["timers"]>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const h = timers.set(() => reject(new DetectTimeout()), ms);
    p.then((v) => { timers.clear(h); resolve(v); }, (e) => { timers.clear(h); reject(e); });
  });
}

/**
 * Capability detection flow with fallbacks. `platforms` is an ordered preference, for example `["android", "web"]`.
 * For each platform: pick the registered adapter, load it lazily (first use only), call detect() under a timeout, build the entry plan for the mode.
 * The first adapter with at least one usable entry path wins. A detect() that fails or times out is recorded and skipped, never guessed.
 * Throws ADAPTER_NOT_FOUND when no platform has an adapter, SCANNER_UNAVAILABLE when adapters exist but none can capture this mode.
 */
export async function selectAdapter(registry: AdapterRegistry, platforms: readonly PlatformId[], opts: SelectOptions): Promise<AdapterSelection> {
  const timers = opts.timers ?? defaultTimers;
  const timeout = opts.detectTimeoutMs ?? 5000;
  const attempts: AdapterAttempt[] = [];
  for (const platform of platforms) {
    let id: AdapterId;
    try { id = registry.select(platform); } catch { attempts.push({ platform, result: "NO_ADAPTER", code: "ADAPTER_NOT_FOUND" }); continue; }
    let adapter: CaptureAdapter;
    try { adapter = await registry.load(id); } catch (e) { attempts.push({ platform, adapterId: id, result: "LOAD_FAILED", code: toCaptureError(e).code }); continue; }
    let capabilities: CaptureCapabilities;
    try { capabilities = await withTimeout(adapter.detect(), timeout, timers); } catch (e) {
      attempts.push(e instanceof DetectTimeout ? { platform, adapterId: id, result: "DETECT_TIMEOUT" } : { platform, adapterId: id, result: "DETECT_FAILED", code: toCaptureError(e).code });
      continue;
    }
    const plan = planEntries(opts.mode, capabilities, opts.planOptions);
    if (plan.steps.length === 0) { attempts.push({ platform, adapterId: id, result: "NO_USABLE_ENTRY" }); continue; }
    attempts.push({ platform, adapterId: id, result: "SELECTED" });
    return { adapter, capabilities, plan, attempts };
  }
  const anyAdapter = attempts.some((a) => a.result !== "NO_ADAPTER");
  throw new CaptureError(anyAdapter ? "SCANNER_UNAVAILABLE" : "ADAPTER_NOT_FOUND");
}

/* ---------------------------------------------------------------- entry planning */

export interface EntryStep { readonly path: EntryPath; /** The platform component must be downloaded before first use (ML Kit through Play services). */ readonly requiresComponentDownload?: boolean }
export type SkipReason = "MODE_POLICY" | "DELEGATED_TO_OWNER" | "NOT_AVAILABLE" | "UNVERIFIED" | "OFFLINE_DOWNLOAD_REQUIRED";
export interface EntryPlan { readonly steps: readonly EntryStep[]; readonly skipped: readonly { readonly path: EntryPath; readonly reason: SkipReason }[] }
export interface PlanOptions {
  /** false when the device is offline: a scanner that needs a first-use download is then skipped, not attempted. Default true. */
  readonly online?: boolean;
  /** Attempt a scanner the adapter reports as UNVERIFIED (no device evidence). Default false: platform support is never assumed. */
  readonly tryUnverifiedNative?: boolean;
}

/**
 * Ordered entry paths for a mode on a device: native scanner, then plain camera, then file import.
 * The mode policy decides what is permitted at all; the capabilities decide what is possible. Clinical and delegated modes never get the scanner.
 */
export function planEntries(mode: CaptureMode, caps: CaptureCapabilities, opts: PlanOptions = {}): EntryPlan {
  const policy = MODE_POLICIES[mode];
  const steps: EntryStep[] = [];
  const skipped: { path: EntryPath; reason: SkipReason }[] = [];
  const online = opts.online ?? true;
  const consider = (path: EntryPath, permitted: boolean, possible: boolean, extra?: Partial<EntryStep>, unavailableReason: SkipReason = "NOT_AVAILABLE") => {
    if (policy.captureDelegatedToOwner && path !== "IMPORT") { skipped.push({ path, reason: "DELEGATED_TO_OWNER" }); return; }
    if (!permitted) { skipped.push({ path, reason: "MODE_POLICY" }); return; }
    if (!possible) { skipped.push({ path, reason: unavailableReason }); return; }
    steps.push({ path, ...extra });
  };

  let nativeOk = false; let nativeSkip: SkipReason = "NOT_AVAILABLE"; let needsDownload = false;
  switch (caps.nativeScanner) {
    case "AVAILABLE": nativeOk = true; break;
    case "REQUIRES_COMPONENT_DOWNLOAD": needsDownload = true; if (online) nativeOk = true; else nativeSkip = "OFFLINE_DOWNLOAD_REQUIRED"; break;
    case "UNVERIFIED": if (opts.tryUnverifiedNative) nativeOk = true; else nativeSkip = "UNVERIFIED"; break;
    default: break;
  }
  consider("NATIVE_SCANNER", policy.nativeScannerAllowed, nativeOk, needsDownload ? { requiresComponentDownload: true } : undefined, nativeSkip);
  consider("RAW_CAMERA", policy.rawCameraAllowed, caps.rawCamera);
  consider("IMPORT", policy.importFileAllowed, caps.importFile);
  return { steps, skipped };
}

/** Pages one capture may return: the request limit, capped by what the adapter supports. A single-page adapter always gives 1. */
export function effectiveMaxPages(requested: number, caps: CaptureCapabilities): number {
  const req = Math.max(1, Math.floor(requested));
  if (!caps.multiPage) return 1;
  return caps.maxPages ? Math.min(req, caps.maxPages) : req;
}

/* ---------------------------------------------------------------- running a plan */

export interface PlanRunResult {
  readonly outcome: CaptureOutcome;
  /** The path that produced the outcome (the last one tried). */
  readonly usedPath?: EntryPath;
  /** Paths tried before it that failed in a way that allows falling back. */
  readonly fellBackFrom: readonly EntryPath[];
  /** Steps not tried yet, so a UI can offer them (for example file import after a camera permission refusal). */
  readonly remaining: readonly EntryStep[];
}

/**
 * Defence in depth on what an adapter returns. An adapter that reports a transformation for a mode that forbids them (a clinical original
 * that went through a scanner) is a hard error and its files are released. Also enforces the page limit.
 */
export function validateOutcome(req: CaptureRequest, caps: CaptureCapabilities, outcome: CaptureOutcome): CaptureOutcome {
  if (outcome.status !== "COMPLETED") return outcome;
  try {
    for (const t of outcome.metadata.transforms) {
      if (!(TRANSFORM_OPERATIONS as readonly string[]).includes(t.op)) throw new CaptureError("INTERNAL");
      assertOperationAllowed(req.mode, t.op);
    }
    if (outcome.pages.length > effectiveMaxPages(req.maxPages, caps)) throw new CaptureError("PAGE_LIMIT_EXCEEDED");
    if (outcome.pages.length === 0) throw new CaptureError("INTERNAL");
    return outcome;
  } catch (e) { return { status: "FAILED", error: toCaptureError(e) }; }
}

/**
 * Runs the plan step by step. Each step re-checks `assertEntryAllowed`, so a plan built elsewhere can never push a clinical original through
 * the scanner. A step whose failure is fallbackable moves on; cancellation and permission errors stop and return the remaining steps.
 */
export async function runEntryPlan(adapter: CaptureAdapter, caps: CaptureCapabilities, plan: EntryPlan, req: CaptureRequest, opts: { signal?: AbortSignal; metrics?: CaptureMetrics } = {}): Promise<PlanRunResult> {
  const fellBackFrom: EntryPath[] = [];
  let lastError: CaptureError | undefined;
  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i];
    const remaining = plan.steps.slice(i + 1);
    if (opts.signal?.aborted) return { outcome: { status: "CANCELLED" }, fellBackFrom, remaining: plan.steps.slice(i) };
    let outcome: CaptureOutcome;
    try {
      assertEntryAllowed(req.mode, step.path);
      outcome = step.path === "NATIVE_SCANNER" ? await adapter.scan(req, opts.signal) : step.path === "RAW_CAMERA" ? await adapter.captureRaw(req, opts.signal) : await adapter.importFiles(req, opts.signal);
    } catch (e) { outcome = { status: "FAILED", error: toCaptureError(e) }; }
    outcome = validateOutcome(req, caps, outcome);
    if (outcome.status === "CANCELLED") await adapter.release(req.requestId).catch(() => undefined); // nothing was accepted: drop any partial file
    if (outcome.status === "FAILED") {
      await adapter.release(req.requestId).catch(() => undefined);
      lastError = outcome.error;
      if (isFallbackable(outcome.error.code) && remaining.length > 0) { fellBackFrom.push(step.path); opts.metrics?.emit("fallback_used", { mode: req.mode, adapterId: adapter.manifest.id, errorCode: outcome.error.code }); continue; }
      return { outcome, usedPath: step.path, fellBackFrom, remaining };
    }
    return { outcome, usedPath: step.path, fellBackFrom, remaining };
  }
  return { outcome: { status: "FAILED", error: lastError ?? new CaptureError("SCANNER_UNAVAILABLE") }, fellBackFrom, remaining: [] };
}
