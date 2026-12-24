import type { BackoffPolicy } from "./backoff";
import type { ConnectionClass } from "./types";

const KiB = 1024;
const MiB = 1024 * KiB;

/** Same floor as the Document Capture chunk plan (`MIN_CHUNK_BYTES`). Pass `budget.chunkBytes` to its `planChunks`. */
export const MIN_CHUNK_BYTES = 64 * KiB;

/** Limits other capabilities (media, sync, document upload) read before they transfer. Sizes are bytes, times are milliseconds. */
export interface TransferBudget {
  /** false when there is no connection: queue, do not try. */
  readonly transfersAllowed: boolean;
  readonly chunkBytes: number;
  readonly maxConcurrentTransfers: number;
  /** Largest single request body. */
  readonly maxRequestBytes: number;
  readonly requestTimeoutMs: number;
  readonly retry: BackoffPolicy;
  /** Delivery and preview copies only. Never applies to clinical originals (see `imageTreatment`). */
  readonly imageMaxLongEdgePx: number;
  /** 0.1 to 1. */
  readonly imageQuality: number;
  /** Largest download started without the user asking for it. */
  readonly implicitDownloadMaxBytes: number;
  readonly allowPrefetch: boolean;
  readonly allowAutoplay: boolean;
  /** Uploads at or above this size wait for a better connection unless urgent. null: never deferred. */
  readonly deferUploadsAboveBytes: number | null;
}

const retry = (baseMs: number, maxMs: number, maxAttempts: number): BackoffPolicy => ({ baseMs, maxMs, factor: 2, jitter: "FULL", maxAttempts });

const FAST: TransferBudget = {
  transfersAllowed: true, chunkBytes: 2 * MiB, maxConcurrentTransfers: 4, maxRequestBytes: 8 * MiB, requestTimeoutMs: 30_000, retry: retry(500, 30_000, 4),
  imageMaxLongEdgePx: 2048, imageQuality: 0.85, implicitDownloadMaxBytes: 25 * MiB, allowPrefetch: true, allowAutoplay: true, deferUploadsAboveBytes: null,
};
const MODERATE: TransferBudget = {
  transfersAllowed: true, chunkBytes: 1 * MiB, maxConcurrentTransfers: 2, maxRequestBytes: 4 * MiB, requestTimeoutMs: 45_000, retry: retry(750, 45_000, 4),
  imageMaxLongEdgePx: 1600, imageQuality: 0.75, implicitDownloadMaxBytes: 5 * MiB, allowPrefetch: false, allowAutoplay: false, deferUploadsAboveBytes: null,
};
/** UNKNOWN is never more generous than MODERATE (checked by test). */
const UNKNOWN: TransferBudget = {
  transfersAllowed: true, chunkBytes: 512 * KiB, maxConcurrentTransfers: 2, maxRequestBytes: 2 * MiB, requestTimeoutMs: 45_000, retry: retry(750, 45_000, 4),
  imageMaxLongEdgePx: 1280, imageQuality: 0.7, implicitDownloadMaxBytes: 2 * MiB, allowPrefetch: false, allowAutoplay: false, deferUploadsAboveBytes: null,
};
const SLOW: TransferBudget = {
  transfersAllowed: true, chunkBytes: 128 * KiB, maxConcurrentTransfers: 1, maxRequestBytes: 512 * KiB, requestTimeoutMs: 90_000, retry: retry(2000, 60_000, 6),
  imageMaxLongEdgePx: 1024, imageQuality: 0.6, implicitDownloadMaxBytes: 512 * KiB, allowPrefetch: false, allowAutoplay: false, deferUploadsAboveBytes: 10 * MiB,
};
const OFFLINE: TransferBudget = { ...SLOW, transfersAllowed: false, chunkBytes: MIN_CHUNK_BYTES, maxConcurrentTransfers: 0 };

/** Used when the kill switch is off: the behaviour the apps had before this package (Document Capture runner defaults), nothing adaptive. */
export const STATIC_BUDGET: TransferBudget = Object.freeze({
  transfersAllowed: true, chunkBytes: 1 * MiB, maxConcurrentTransfers: 2, maxRequestBytes: 4 * MiB, requestTimeoutMs: 45_000, retry: retry(500, 30_000, 3),
  imageMaxLongEdgePx: 2048, imageQuality: 0.8, implicitDownloadMaxBytes: 5 * MiB, allowPrefetch: false, allowAutoplay: false, deferUploadsAboveBytes: null,
});

export const BASE_BUDGETS: Readonly<Record<ConnectionClass, TransferBudget>> = Object.freeze({ FAST, MODERATE, UNKNOWN, SLOW, OFFLINE });

export type DataPreference = "AUTO" | "DATA_SAVER" | "FULL";

export interface BudgetInput {
  readonly connection: ConnectionClass;
  /** Platform data-saver request (web `saveData`). */
  readonly saveData?: boolean | null;
  /** Platform says the connection is billed or limited. */
  readonly metered?: boolean | null;
  /** The user's own choice. FULL overrides platform hints; it never makes a slow or unknown connection faster. Default AUTO. */
  readonly preference?: DataPreference;
}

/** Data saver is on when the user asks for it, or when preference is AUTO and the platform asks for it or reports a metered link. */
export function isDataSaver(input: Pick<BudgetInput, "saveData" | "metered" | "preference">): boolean {
  const pref = input.preference ?? "AUTO";
  if (pref === "DATA_SAVER") return true;
  if (pref === "FULL") return false;
  return input.saveData === true || input.metered === true;
}

const MIN_QUALITY = 0.5;
const round64 = (n: number) => Math.max(256, Math.floor(n / 64) * 64);

export function applyDataSaver(b: TransferBudget): TransferBudget {
  return {
    ...b,
    chunkBytes: Math.max(MIN_CHUNK_BYTES, Math.floor(b.chunkBytes / 2)),
    maxConcurrentTransfers: b.transfersAllowed ? Math.min(b.maxConcurrentTransfers, 2) : 0,
    maxRequestBytes: Math.max(MIN_CHUNK_BYTES, Math.floor(b.maxRequestBytes / 2)),
    imageMaxLongEdgePx: round64(b.imageMaxLongEdgePx * 0.75),
    imageQuality: Math.max(MIN_QUALITY, Math.round((b.imageQuality - 0.1) * 100) / 100),
    implicitDownloadMaxBytes: Math.floor(b.implicitDownloadMaxBytes / 4),
    allowPrefetch: false,
    allowAutoplay: false,
    deferUploadsAboveBytes: Math.min(b.deferUploadsAboveBytes ?? Infinity, 5 * MiB),
  };
}

export function budgetFor(input: BudgetInput): TransferBudget {
  const base = BASE_BUDGETS[input.connection] ?? BASE_BUDGETS.UNKNOWN;
  return isDataSaver(input) ? applyDataSaver(base) : base;
}

/** True when this upload should wait for a better connection. Urgent items and anything under the threshold go now. */
export function shouldDeferUpload(budget: TransferBudget, upload: { readonly bytes: number; readonly urgent?: boolean }): boolean {
  if (!budget.transfersAllowed) return true;
  if (upload.urgent === true || budget.deferUploadsAboveBytes === null) return false;
  return upload.bytes >= budget.deferUploadsAboveBytes;
}

export type ImageKind = "PREVIEW" | "DELIVERY" | "CLINICAL_ORIGINAL";
export type ImageTreatment =
  | { readonly transform: false }
  | { readonly transform: true; readonly maxLongEdgePx: number; readonly quality: number };

/**
 * Clinical originals (wound, dermatology, dental, aesthetics photographs, DICOM, calibrated inputs, scans kept as originals) are never resized or
 * recompressed because of the network: they transfer unchanged, slower or later. Previews use the budget and a smaller edge.
 */
export function imageTreatment(kind: ImageKind, budget: TransferBudget): ImageTreatment {
  if (kind === "CLINICAL_ORIGINAL") return { transform: false };
  if (kind === "PREVIEW") return { transform: true, maxLongEdgePx: Math.min(512, budget.imageMaxLongEdgePx), quality: Math.min(budget.imageQuality, 0.7) };
  return { transform: true, maxLongEdgePx: budget.imageMaxLongEdgePx, quality: budget.imageQuality };
}
