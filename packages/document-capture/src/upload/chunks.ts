import { CaptureError } from "../errors";

/** Resumable upload plan: fixed-size byte ranges of one part, plus pure helpers to track which ranges the server already has. */
export interface ChunkSpec { readonly index: number; readonly offset: number; readonly length: number }

export const DEFAULT_CHUNK_BYTES = 1024 * 1024;
export const MIN_CHUNK_BYTES = 64 * 1024;
export const MAX_CHUNKS_PER_PART = 1000;

export function planChunks(byteSize: number, chunkBytes = DEFAULT_CHUNK_BYTES): ChunkSpec[] {
  if (!Number.isInteger(byteSize) || byteSize <= 0) throw new CaptureError("TEMP_FILE_MISSING"); // an empty or unreadable file cannot be uploaded
  if (!Number.isInteger(chunkBytes) || chunkBytes < MIN_CHUNK_BYTES) throw new CaptureError("INTERNAL");
  const size = Math.max(chunkBytes, Math.ceil(byteSize / MAX_CHUNKS_PER_PART)); // never more than MAX_CHUNKS_PER_PART requests for one part
  const out: ChunkSpec[] = [];
  for (let off = 0, i = 0; off < byteSize; off += size, i++) out.push({ index: i, offset: off, length: Math.min(size, byteSize - off) });
  return out;
}

/** Chunks still to send, in order, given the indexes the server reports as received. Unknown indexes from the server are ignored. */
export function remainingChunks(plan: readonly ChunkSpec[], received: readonly number[]): ChunkSpec[] {
  const have = new Set(received);
  return plan.filter((c) => !have.has(c.index));
}
