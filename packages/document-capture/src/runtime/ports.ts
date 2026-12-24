import type { PageMime, TempFileRef } from "../types";

/**
 * Ports the app injects. The package has no runtime dependency, so every platform-specific capability (file system, clock, randomness,
 * network) is an interface here. Implementations live in the app or in a platform adapter module, never in this package's core.
 */
export interface Clock { now(): number }
export interface RandomSource { bytes(n: number): Uint8Array }

export const systemClock: Clock = { now: () => Date.now() };

/** Store for the SDK's app-private temporary files. Must never write to the photo gallery or shared storage. */
export interface TempFileStore {
  /** Reads a byte range of a temp file. */
  read(ref: TempFileRef, offset: number, length: number): Promise<Uint8Array>;
  /** Deletes the file. Idempotent: a missing file is not an error. */
  delete(ref: TempFileRef): Promise<void>;
  /** Creates a new temp file (used for metadata-sanitised delivery copies). */
  write(requestId: string, bytes: Uint8Array, mime: PageMime): Promise<TempFileRef>;
  /** Every file currently held in the SDK temp area (for startup and orphan sweeps). */
  list(): Promise<readonly TempFileRef[]>;
}

const HEX = "0123456789abcdef";
export function toHex(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += HEX[bytes[i] >> 4] + HEX[bytes[i] & 15];
  return s;
}

/** Random identifier (hex). Never derived from a person, a document or a file name. */
export function randomId(random: RandomSource, byteLength = 16): string {
  const b = random.bytes(byteLength);
  if (b.length !== byteLength) throw new Error("RANDOM_SOURCE_SHORT");
  return toHex(b);
}
