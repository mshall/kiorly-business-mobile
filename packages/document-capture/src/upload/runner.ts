import type { StructuredError } from "../runtime/errors";
import { toStructured } from "../runtime/errors";
import type { TempFileStore } from "../runtime/ports";
import type { ProcessingMetadata } from "../types";
import type { CaptureMode } from "../modes";
import { remainingChunks, type ChunkSpec } from "./chunks";
import type { PreparedPart, PreparedUpload } from "./prepare";

/**
 * The app supplies the storage target (an HTTPS endpoint, an SDK of its cloud). The SDK knows no cloud, so Huawei Cairo, AWS and any later target
 * are interchangeable. The idempotency key identifies the whole upload; `status` lets a restarted upload resume instead of resending.
 */
export interface PartInfo { readonly filename: string; readonly mime: PreparedPart["mime"]; readonly byteSize: number; readonly sha256: string; readonly role: PreparedPart["role"] }
export interface UploadTarget {
  /** Chunk indexes the server already holds for this key and part. May throw when offline; then everything is sent. */
  status(input: { idempotencyKey: string; partIndex: number }): Promise<readonly number[]>;
  putChunk(input: { idempotencyKey: string; partIndex: number; partCount: number; part: PartInfo; chunk: ChunkSpec; chunkCount: number; bytes: Uint8Array }): Promise<void>;
  complete(input: { idempotencyKey: string; mode: CaptureMode; metadata: ProcessingMetadata; parts: readonly PartInfo[] }): Promise<void>;
}

export type UploadResult =
  | { readonly status: "DONE" }
  | { readonly status: "CANCELLED" }
  /** `error.retryable` true: the session stays READY and `runUpload` may be called again; the target resumes from `status`. */
  | { readonly status: "FAILED"; readonly error: StructuredError };

export interface RunOptions {
  readonly signal?: AbortSignal;
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  /** Counts only: no names, no paths. */
  readonly onProgress?: (sentChunks: number, totalChunks: number) => void;
}

const info = (p: PreparedPart): PartInfo => ({ filename: p.filename, mime: p.mime, byteSize: p.byteSize, sha256: p.sha256, role: p.role });
const isAbort = (e: unknown) => typeof e === "object" && e !== null && (e as { name?: unknown }).name === "AbortError";
const nonRetryable = (e: unknown) => typeof e === "object" && e !== null && (e as { retryable?: unknown }).retryable === false;
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function runUpload(prep: PreparedUpload, store: TempFileStore, target: UploadTarget, opts: RunOptions = {}): Promise<UploadResult> {
  const all = [...prep.parts, ...prep.retainedOriginals];
  const attempts = Math.max(1, opts.maxAttempts ?? 3);
  const sleep = opts.sleep ?? defaultSleep;
  const total = all.reduce((n, p) => n + p.chunks.length, 0);
  let sent = 0;
  const key = prep.idempotencyKey;
  try {
    for (let pi = 0; pi < all.length; pi++) {
      const part = all[pi];
      let have: readonly number[] = [];
      try { have = await target.status({ idempotencyKey: key, partIndex: pi }); } catch (e) { if (isAbort(e)) return { status: "CANCELLED" }; }
      sent += part.chunks.length - remainingChunks(part.chunks, have).length;
      opts.onProgress?.(sent, total);
      for (const chunk of remainingChunks(part.chunks, have)) {
        for (let attempt = 1; ; attempt++) {
          if (opts.signal?.aborted) return { status: "CANCELLED" };
          try {
            const bytes = await store.read(part.file, chunk.offset, chunk.length);
            await target.putChunk({ idempotencyKey: key, partIndex: pi, partCount: all.length, part: info(part), chunk, chunkCount: part.chunks.length, bytes });
            break;
          } catch (e) {
            if (isAbort(e)) return { status: "CANCELLED" };
            if (nonRetryable(e) || attempt >= attempts) return { status: "FAILED", error: toStructured(e, "UPLOAD", !nonRetryable(e)) };
            await sleep((opts.baseDelayMs ?? 500) * 2 ** (attempt - 1));
          }
        }
        sent++;
        opts.onProgress?.(sent, total);
      }
    }
    await target.complete({ idempotencyKey: key, mode: prep.mode, metadata: prep.metadata, parts: all.map(info) });
    return { status: "DONE" };
  } catch (e) {
    if (isAbort(e)) return { status: "CANCELLED" };
    return { status: "FAILED", error: toStructured(e, "UPLOAD", !nonRetryable(e)) };
  }
}
