import type { PrintErrorCode } from "../errors";
import type { NumeralSystem, PrintLocale } from "../locale";
import type { PaperSpec, RenderedDocument } from "../types";

/** Kill switch key in the contracts flag catalogue. OFF: no new print jobs; the business transaction is never blocked by it. */
export const KUXF_PRINTING_FLAG = "kuxf.printing";

export const PRINT_JOB_STATES = ["QUEUED", "RENDERING", "PRINTING", "DONE", "FAILED", "CANCELLED", "SKIPPED"] as const;
export type PrintJobState = (typeof PRINT_JOB_STATES)[number];

/**
 * Job metadata: everything here may reach logs, telemetry and support screens, so it holds ids, codes and counters only. No names, no amounts, no document text.
 * `documentRef` is an OPAQUE id of the business document (a receipt id), validated against a closed character set.
 */
export interface PrintJobMeta {
  id: string;
  state: PrintJobState;
  templateId: string;
  templateVersion: number;
  locale: PrintLocale;
  paper: PaperSpec;
  documentRef: string;
  copies: number;
  attempts: number;
  /** Instant the document was issued; fixed at creation so every retry prints the same time. */
  issuedAt: string;
  offsetMinutes: number;
  numerals: NumeralSystem;
  /** The caller asked for a copy of a document that was printed before (marks the paper "Duplicate copy"). */
  reprintRequested: boolean;
  /** An earlier attempt ended with an ambiguous outcome (timeout): paper may already be out, so the retry is marked as a duplicate. */
  possibleDuplicate: boolean;
  lastError?: { code: PrintErrorCode; retryable: boolean };
  createdAt: number;
  updatedAt: number;
}

/** The document content snapshot. It lives only until the job is DONE or CANCELLED (or purged), apart from the metadata. */
export interface PrintJobPayload { data: unknown }
export interface StoredPrintJob { meta: PrintJobMeta; payload?: PrintJobPayload }

/** Persistence port. The memory store is the default; a device store (AsyncStorage, SQLite) implements the same four methods. */
export interface PrintJobStore {
  get(id: string): Promise<StoredPrintJob | undefined>;
  put(job: StoredPrintJob): Promise<void>;
  delete(id: string): Promise<void>;
  list(): Promise<PrintJobMeta[]>;
}

export interface PrintRequest {
  /** Pass to the device or spooler as a client request id where it supports one: a network printer can then drop a duplicate delivery. */
  jobId: string;
  document: RenderedDocument;
  copies: number;
  attempt: number;
  reprint: boolean;
}
/** Printer or OS access. Throw `PrintError` for known outcomes; anything else is treated as UNKNOWN (retryable, ambiguous). */
export interface PrinterPort { print(request: PrintRequest): Promise<void> }

export interface FlagPort { isEnabled(key: string): boolean | Promise<boolean> }

export type LogValue = string | number | boolean;
/** Only whitelisted keys with plain id-like values reach the logger (see safeFields). */
export interface PrintLogger { event(name: string, fields: Record<string, LogValue>): void }

export interface TransactionResult<D> { documentRef: string; data: D }
/** The business transaction (payment, queue ticket, dispensing record). `commit` must be idempotent by `idempotencyKey` on the backend: the queue calls it at most once per key, and never on a print retry. */
export interface TransactionPort<D> { commit(request: { idempotencyKey: string }): Promise<TransactionResult<D>> }
