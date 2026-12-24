import { CaptureError } from "../../../packages/document-capture/src";
import { FileSystemTempStore, type FileSystemPort } from "../../../packages/document-capture/src/runtime/fs-store";
import { sweepTempFiles } from "../../../packages/document-capture/src/session/cleanup";
import { CounterRandom, FakeClock, bytes } from "./runtime-fixtures";

class FakeFs implements FileSystemPort {
  files = new Map<string, Uint8Array>(); dirs = new Set<string>();
  async ensureDir(d: string) { this.dirs.add(d); }
  async writeBytes(p: string, b: Uint8Array) { this.files.set(p, b); }
  async readBytes(p: string, o: number, l: number) { const b = this.files.get(p); if (!b) throw new Error("ENOENT /secret"); return b.slice(o, o + l); }
  async move(a: string, b: string) { const d = this.files.get(a); if (!d) throw new Error("ENOENT"); this.files.set(b, d); this.files.delete(a); }
  async remove(p: string) { this.files.delete(p); }
  async listDir(d: string) { return [...this.files.keys()].filter((k) => k.startsWith(`${d}/`)).map((k) => k.slice(d.length + 1)); }
}
const make = () => { const fs = new FakeFs(); const clock = new FakeClock(1_766_000_000_000); return { fs, clock, store: new FileSystemTempStore(fs, "/app/cache/kdc", new CounterRandom(), clock) }; };

describe("FileSystemTempStore (port based, no dependency)", () => {
  it("writes into the private directory with a name that carries no person or document data, and reads ranges back", async () => {
    const { fs, store } = make(); const data = bytes(1000);
    const ref = await store.write("req-abc.1", data, "image/jpeg");
    expect(fs.dirs.has("/app/cache/kdc")).toBe(true);
    expect(ref.uri).toMatch(/^\/app\/cache\/kdc\/1766000000000_req-abc\.1_[0-9a-f]{32}\.jpg$/);
    expect(Array.from(await store.read(ref, 10, 5))).toEqual(Array.from(data.slice(10, 15)));
  });
  it("adopts a scanner's output file by moving it into the store", async () => {
    const { fs, store } = make(); fs.files.set("/cache/mlkit/scan-1.jpg", bytes(10));
    const ref = await store.adopt("req-1", "/cache/mlkit/scan-1.jpg", "image/jpeg");
    expect(fs.files.has("/cache/mlkit/scan-1.jpg")).toBe(false); expect(fs.files.has(ref.uri)).toBe(true);
  });
  it("rebuilds references from the directory after a restart and the startup sweep removes them", async () => {
    const { fs, store, clock } = make();
    const a = await store.write("old-1", bytes(5), "image/png"); await store.write("old-2", bytes(5), "application/pdf");
    fs.files.set("/app/cache/kdc/not-ours.txt", bytes(1)); // foreign files in the folder are ignored
    const after = new FileSystemTempStore(fs, "/app/cache/kdc", new CounterRandom(), clock); // new process
    const listed = await after.list();
    expect(listed.map((r) => r.requestId).sort()).toEqual(["old-1", "old-2"]); expect(listed.find((r) => r.handle === a.handle)?.createdAtMs).toBe(1_766_000_000_000);
    expect(await sweepTempFiles(after, { nowMs: clock.now(), startup: true })).toBe(2);
    expect(await after.list()).toEqual([]); expect(fs.files.has("/app/cache/kdc/not-ours.txt")).toBe(true);
  });
  it("delete is idempotent and never touches a path outside the directory", async () => {
    const { fs, store } = make(); const ref = await store.write("r1", bytes(5), "image/jpeg");
    await store.delete(ref); await store.delete(ref);
    fs.files.set("/elsewhere/x.jpg", bytes(1));
    await store.delete({ ...ref, uri: "/elsewhere/x.jpg" }); expect(fs.files.has("/elsewhere/x.jpg")).toBe(true);
    await expect(store.read({ ...ref, uri: "/elsewhere/x.jpg" }, 0, 1)).rejects.toMatchObject({ code: "TEMP_FILE_MISSING" });
  });
  it("a read error becomes TEMP_FILE_MISSING without the platform's message or path", async () => {
    const { store } = make(); const ref = await store.write("r1", bytes(5), "image/jpeg");
    await store.delete(ref);
    const err = await store.read(ref, 0, 1).catch((e) => e as CaptureError);
    expect(err).toMatchObject({ code: "TEMP_FILE_MISSING" }); expect(String((err as Error).message)).not.toContain("secret");
  });
  it("refuses unsafe request ids and directories", async () => {
    const { store, fs } = make();
    for (const id of ["a/b", "a b", "../x", "", "a_b"]) await expect(store.write(id, bytes(1), "image/jpeg")).rejects.toBeInstanceOf(CaptureError);
    expect(() => new FileSystemTempStore(fs, "/a/../b", new CounterRandom())).toThrow(CaptureError); expect(() => new FileSystemTempStore(fs, "", new CounterRandom())).toThrow(CaptureError);
  });
});
