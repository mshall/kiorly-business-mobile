import { CaptureError } from "../errors";
import type { PageMime, TempFileRef } from "../types";
import { MIME_EXTENSION } from "./mime";
import { randomId, systemClock, type Clock, type RandomSource, type TempFileStore } from "./ports";

/**
 * File-system backed `TempFileStore` for native platforms, written against a tiny injected port so the package keeps zero dependencies.
 * The app (or a platform adapter module) binds the port to its file system (for example `expo-file-system`) in a few lines and passes an
 * app-private cache directory. Never a gallery or shared-storage directory.
 *
 * File names are `<createdAtMs>_<requestId>_<handle>.<ext>`: nothing from the person or the document. After an app restart the directory listing alone
 * rebuilds the references, so orphans can be swept without any index file.
 */
export interface FileSystemPort {
  ensureDir(dir: string): Promise<void>;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  /** Reads `length` bytes from `offset`. */
  readBytes(path: string, offset: number, length: number): Promise<Uint8Array>;
  /** Moves a file written by a platform scanner into the store directory (copy then delete is acceptable). */
  move(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Base names of the files in the directory. */
  listDir(dir: string): Promise<readonly string[]>;
}

const SAFE_ID = /^[A-Za-z0-9._-]{1,80}$/;
const NAME = /^(\d{10,16})_([A-Za-z0-9.-]{1,80})_([0-9a-f]{16,64})\.([a-z0-9]{2,5})$/; // "_" never occurs inside a request id, so it is the separator

export class FileSystemTempStore implements TempFileStore {
  private ready?: Promise<void>;
  constructor(private readonly fs: FileSystemPort, private readonly dir: string, private readonly random: RandomSource, private readonly clock: Clock = systemClock) {
    if (!dir || dir.includes("..")) throw new CaptureError("INTERNAL");
  }
  private init(): Promise<void> { return (this.ready ??= this.fs.ensureDir(this.dir)); }
  private nameFor(requestId: string, mime: PageMime): { name: string; handle: string; createdAtMs: number } {
    if (!SAFE_ID.test(requestId) || requestId.includes("_")) throw new CaptureError("INTERNAL");
    const handle = randomId(this.random); const createdAtMs = this.clock.now();
    return { name: `${createdAtMs}_${requestId}_${handle}.${MIME_EXTENSION[mime]}`, handle, createdAtMs };
  }
  private ref(requestId: string, n: { name: string; handle: string; createdAtMs: number }): TempFileRef {
    return { handle: n.handle, uri: `${this.dir}/${n.name}`, createdAtMs: n.createdAtMs, requestId, state: "CREATED" };
  }

  async write(requestId: string, bytes: Uint8Array, mime: PageMime): Promise<TempFileRef> {
    await this.init(); const n = this.nameFor(requestId, mime);
    await this.fs.writeBytes(`${this.dir}/${n.name}`, bytes);
    return this.ref(requestId, n);
  }
  /** Takes over a file a platform scanner produced (its URI is outside the store) so the SDK owns its lifecycle. */
  async adopt(requestId: string, sourcePath: string, mime: PageMime): Promise<TempFileRef> {
    await this.init(); const n = this.nameFor(requestId, mime);
    await this.fs.move(sourcePath, `${this.dir}/${n.name}`);
    return this.ref(requestId, n);
  }
  async read(ref: TempFileRef, offset: number, length: number): Promise<Uint8Array> {
    if (!ref.uri.startsWith(`${this.dir}/`)) throw new CaptureError("TEMP_FILE_MISSING"); // never read outside the store directory
    try { return await this.fs.readBytes(ref.uri, offset, length); } catch { throw new CaptureError("TEMP_FILE_MISSING"); }
  }
  async delete(ref: TempFileRef): Promise<void> {
    if (!ref.uri.startsWith(`${this.dir}/`)) return;
    await this.fs.remove(ref.uri); // adapters implement remove as idempotent
  }
  async list(): Promise<readonly TempFileRef[]> {
    await this.init();
    const out: TempFileRef[] = [];
    for (const f of await this.fs.listDir(this.dir)) {
      const m = NAME.exec(f);
      if (m) out.push({ handle: m[3], uri: `${this.dir}/${f}`, createdAtMs: Number(m[1]), requestId: m[2], state: "CREATED" });
    }
    return out;
  }
}
