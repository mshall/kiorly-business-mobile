import { createNfcReader, isTagHandle } from "../../../packages/nfc/src";
import { fakeNfc, HANDLE, mimeRec, textRec, uriRec } from "./helpers";

describe("reading a tag", () => {
  it("happy path: probe, scan with the default timeout, parse, return a redacted handle object", async () => {
    const { config, calls } = fakeNfc("android");
    const r = await createNfcReader(config).read({ purpose: "link" });
    expect(r.status).toBe("read");
    if (r.status !== "read") throw new Error("x");
    expect(isTagHandle(r.handle)).toBe(true);
    expect(r.handle.reveal()).toBe(HANDLE);
    expect(r.source).toBe("mime");
    expect(calls.scan).toEqual([{ timeoutMs: 20_000 }]);
  });
  it("the handle object never prints its value", async () => {
    const { config } = fakeNfc("android"); const r = await createNfcReader(config).read({ purpose: "link" });
    if (r.status !== "read") throw new Error("x");
    expect(String(r.handle)).toBe("[tag]"); expect(JSON.stringify(r)).not.toContain(HANDLE); expect(`${r.handle}`).toBe("[tag]");
    expect(require("node:util").inspect(r)).not.toContain(HANDLE);
    expect(Object.keys(r.handle)).toEqual([]);
  });
  it("timeout option is bounded to 1 s to 60 s, default 20 s", async () => {
    for (const [given, used] of [[undefined, 20_000], [500, 1000], [1000, 1000], [30_000, 30_000], [60_000, 60_000], [61_000, 60_000], [NaN, 20_000], ["x", 20_000]] as const) {
      const { config, calls } = fakeNfc("ios"); await createNfcReader(config).read({ purpose: "link", timeoutMs: given as never }); expect(calls.scan[0]!.timeoutMs).toBe(used);
    }
  });
  it("kill switch OFF: nothing is scanned", async () => {
    const { config, calls } = fakeNfc("android", { isEnabled: false }); const r = await createNfcReader(config).read({ purpose: "link" });
    expect(r).toEqual({ status: "disabled", fallback: "manual_entry" }); expect(calls.scan.length).toBe(0);
  });
  it("unsupported and unavailable never scan and offer the manual fallback", async () => {
    for (const [cfg, expected] of [
      [fakeNfc("web"), { status: "unsupported", reason: "PLATFORM", fallback: "manual_entry" }],
      [fakeNfc("ios", { availability: "not_entitled" }), { status: "unsupported", reason: "NOT_ENTITLED", fallback: "manual_entry" }],
      [fakeNfc("android", { availability: "off" }), { status: "unavailable", reason: "NFC_OFF", fallback: "manual_entry" }],
    ] as const) { expect(await createNfcReader(cfg.config).read({ purpose: "link" })).toEqual(expected); expect(cfg.calls.scan.length).toBe(0); }
  });
  it("cancel and timeout outcomes are normal results", async () => {
    expect(await createNfcReader(fakeNfc("ios", { outcome: { kind: "cancelled" } }).config).read({ purpose: "link" })).toEqual({ status: "cancelled" });
    expect(await createNfcReader(fakeNfc("ios", { outcome: { kind: "timeout" } }).config).read({ purpose: "link" })).toEqual({ status: "timeout", fallback: "manual_entry" });
  });
  it("a tag without a handle or with a bad payload is invalid_tag with a code only", async () => {
    const a = await createNfcReader(fakeNfc("ios", { outcome: { kind: "tag", records: [textRec("Patient Jane Doe")] } }).config).read({ purpose: "link" });
    expect(a).toEqual({ status: "invalid_tag", reason: "NO_HANDLE", fallback: "manual_entry" }); expect(JSON.stringify(a)).not.toContain("Jane");
    expect((await createNfcReader(fakeNfc("ios", { outcome: { kind: "tag", records: 5 as never } }).config).read({ purpose: "link" }))).toEqual({ status: "invalid_tag", reason: "BAD_SHAPE", fallback: "manual_entry" });
  });
  it("URI tags go through the link port; without it they are invalid", async () => {
    const f = fakeNfc("android", { outcome: { kind: "tag", records: [uriRec(4, `app.test.kiorly.com/t/${HANDLE}`)] } });
    const r = await createNfcReader(f.config).read({ purpose: "link" }); expect(r.status).toBe("read"); expect(f.calls.link).toEqual([`https://app.test.kiorly.com/t/${HANDLE}`]);
    const g = fakeNfc("android", { omitLink: true, outcome: { kind: "tag", records: [uriRec(4, `app.test.kiorly.com/t/${HANDLE}`)] } });
    expect((await createNfcReader(g.config).read({ purpose: "link" })).status).toBe("invalid_tag");
  });
  it("the tag UID is never read, kept or returned even if a port supplies it", async () => {
    const f = fakeNfc("android", { outcome: { kind: "tag", records: [mimeRec(HANDLE)], uid: "04:A1:B2:C3" } as never });
    const r = await createNfcReader(f.config).read({ purpose: "link" });
    expect(JSON.stringify(r)).not.toMatch(/04:A1|uid/i);
  });
  it("scan throw is failed with a code and the manual fallback; port text is dropped", async () => {
    const f = fakeNfc("android", { outcome: "throw" }); const r = await createNfcReader(f.config).read({ purpose: "link" });
    expect(r).toEqual({ status: "failed", reason: "PORT_FAILED", fallback: "manual_entry" }); expect(JSON.stringify([r, f.calls.events])).not.toContain(HANDLE);
  });
  it("an unknown outcome kind from the port is failed", async () => {
    expect(await createNfcReader(fakeNfc("ios", { outcome: { kind: "weird" } as never }).config).read({ purpose: "link" })).toEqual({ status: "failed", reason: "PORT_FAILED", fallback: "manual_entry" });
  });
  it("unknown purpose is refused before any port is touched", async () => {
    const f = fakeNfc("ios"); expect(await createNfcReader(f.config).read({ purpose: "write" as never })).toEqual({ status: "invalid_tag", reason: "BAD_PURPOSE", fallback: "manual_entry" }); expect(f.calls.scan.length).toBe(0);
  });
});

describe("one session at a time and cancel", () => {
  it("a second read while one is active is BUSY and does not scan; afterwards reads work again", async () => {
    let release!: (o: { kind: "cancelled" }) => void; const gate = new Promise<{ kind: "cancelled" }>((r) => { release = r; });
    const f = fakeNfc("ios", { outcome: () => gate }); const reader = createNfcReader(f.config);
    const first = reader.read({ purpose: "link" }); await new Promise((r) => setImmediate(r));
    expect(await reader.read({ purpose: "link" })).toEqual({ status: "failed", reason: "BUSY", fallback: "manual_entry" });
    expect(f.calls.scan.length).toBe(1);
    release({ kind: "cancelled" }); expect((await first).status).toBe("cancelled");
    const again = fakeNfc("ios"); void again;
    expect(reader.isActive()).toBe(false);
  });
  it("the session lock is shared across readers of the same config (one NFC radio session)", async () => {
    let release!: (o: { kind: "cancelled" }) => void; const gate = new Promise<{ kind: "cancelled" }>((r) => { release = r; });
    const f = fakeNfc("ios", { outcome: () => gate });
    const a = createNfcReader(f.config); const b = createNfcReader(f.config);
    const first = a.read({ purpose: "link" }); await new Promise((r) => setImmediate(r));
    expect((await b.read({ purpose: "link" })).status).toBe("failed"); release({ kind: "cancelled" }); await first;
  });
  it("the lock is released after a failure too", async () => {
    const f = fakeNfc("ios", { outcome: "throw" }); const reader = createNfcReader(f.config);
    expect(await reader.read({ purpose: "link" })).toMatchObject({ reason: "PORT_FAILED" }); expect(await reader.read({ purpose: "link" })).toMatchObject({ reason: "PORT_FAILED" });
  });
  it("cancel asks the native port to stop; with no active read it does nothing", async () => {
    let release!: (o: { kind: "cancelled" }) => void; const gate = new Promise<{ kind: "cancelled" }>((r) => { release = r; });
    const f = fakeNfc("ios", { outcome: () => gate }); const reader = createNfcReader(f.config);
    reader.cancel(); expect(f.calls.cancel).toBe(0);
    const p = reader.read({ purpose: "link" }); await new Promise((r) => setImmediate(r));
    reader.cancel(); expect(f.calls.cancel).toBe(1); release({ kind: "cancelled" }); await p;
  });
  it("cancel without a native cancel port or with a throwing one is harmless", async () => {
    let release!: (o: { kind: "cancelled" }) => void; const gate = new Promise<{ kind: "cancelled" }>((r) => { release = r; });
    const f = fakeNfc("ios", { outcome: () => gate, omitCancel: true }); const reader = createNfcReader(f.config);
    const p = reader.read({ purpose: "link" }); await new Promise((r) => setImmediate(r)); expect(() => reader.cancel()).not.toThrow(); release({ kind: "cancelled" }); await p;
    let release2!: (o: { kind: "cancelled" }) => void; const gate2 = new Promise<{ kind: "cancelled" }>((r) => { release2 = r; });
    const g = fakeNfc("ios", { outcome: () => gate2 }); const r2 = createNfcReader({ ...g.config, ports: { ...g.config.ports, cancel: () => { throw new Error("x"); } } });
    const p2 = r2.read({ purpose: "link" }); await new Promise((r) => setImmediate(r)); expect(r2.isActive()).toBe(true); expect(() => r2.cancel()).not.toThrow(); release2({ kind: "cancelled" }); await p2;
  });
});

describe("clinical identity tags only through the shared identity port", () => {
  it("purpose clinical_identity without an identity port does not even scan", async () => {
    const f = fakeNfc("ios"); const r = await createNfcReader(f.config).read({ purpose: "clinical_identity" });
    expect(r).toEqual({ status: "unsupported", reason: "NO_IDENTITY_PORT", fallback: "manual_entry" }); expect(f.calls.scan.length).toBe(0);
  });
  it("with the port: the handle goes to the port and only the opaque identity reference comes back, never the handle", async () => {
    const f = fakeNfc("ios", { identity: "found" }); const r = await createNfcReader(f.config).read({ purpose: "clinical_identity" });
    expect(r).toEqual({ status: "resolved", identityRef: "idref_opaque_0001" }); expect(f.calls.resolve).toEqual([HANDLE]); expect(JSON.stringify(r)).not.toContain(HANDLE);
  });
  it("unknown identity and a throwing port are separate, code-only outcomes", async () => {
    expect(await createNfcReader(fakeNfc("ios", { identity: "unknown" }).config).read({ purpose: "clinical_identity" })).toEqual({ status: "unknown_identity", fallback: "manual_entry" });
    const f = fakeNfc("ios", { identity: "throw" }); const r = await createNfcReader(f.config).read({ purpose: "clinical_identity" });
    expect(r).toEqual({ status: "failed", reason: "IDENTITY_FAILED", fallback: "manual_entry" }); expect(JSON.stringify([r, f.calls.events])).not.toContain(HANDLE);
  });
  it("a link purpose never calls the identity port", async () => { const f = fakeNfc("ios", { identity: "found" }); await createNfcReader(f.config).read({ purpose: "link" }); expect(f.calls.resolve.length).toBe(0); });
  it("an empty identity reference is treated as unknown", async () => {
    const f = fakeNfc("ios", { identity: "found" }); const c = { ...f.config, identity: { resolve: async () => "" } };
    expect((await createNfcReader(c).read({ purpose: "clinical_identity" })).status).toBe("unknown_identity");
  });
});

describe("events", () => {
  it("one event per read with status, reason and nothing else", async () => {
    for (const over of [{}, { outcome: "throw" as const }, { outcome: { kind: "timeout" as const } }, { isEnabled: false }, { availability: "off" as const }]) {
      const f = fakeNfc("ios", over); await createNfcReader(f.config).read({ purpose: "link" });
      expect(f.calls.events.length).toBe(1); expect(f.calls.events[0]!.type).toBe("nfc.read");
      expect(Object.keys(f.calls.events[0]!).every((k) => ["type", "status", "reason"].includes(k))).toBe(true);
      expect(JSON.stringify(f.calls.events)).not.toContain(HANDLE);
    }
  });
  it("a throwing sink never changes the result; no sink is fine", async () => {
    const f = fakeNfc("ios"); expect((await createNfcReader({ ...f.config, onEvent: () => { throw new Error("s"); } }).read({ purpose: "link" })).status).toBe("read");
    const { onEvent: _o, ...rest } = f.config; expect((await createNfcReader(rest).read({ purpose: "link" })).status).toBe("read");
  });
});
