import { createNfcIosPorts, NFC_IOS_USAGE_DESCRIPTION, NFC_IOS_INFO_PLIST_USAGE_KEY } from "../../../packages/native-adapters/src/nfc-ios";
import type { NfcIosNativeBridge } from "../../../packages/native-adapters/src/nfc-ios";
import { createNfcReader, probeNfc, NFC_CAPABILITIES } from "../../../packages/nfc/src";
import type { NfcPorts } from "../../../packages/nfc/src";
import { probeCapability } from "../../../packages/device-capabilities/src";
import { createNfcCapabilityProbePorts } from "../../../packages/native-adapters/src/nfc-probe";

const HANDLE = "ref_0123456789abcdefghjk";
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const mimeRecord = () => ({ tnf: 2, type: "application/vnd.kiorly.handle", payload: enc(HANDLE) });

function iosBridge(over: Partial<NfcIosNativeBridge> = {}) {
  const sessions: { timeoutMs: number }[] = [];
  let cancels = 0;
  const bridge: NfcIosNativeBridge = {
    getReaderAvailability: async () => "ready",
    startNdefReadSession: async (opts) => { sessions.push(opts); return { kind: "tag", records: [mimeRecord()] }; },
    cancelSession: () => { cancels += 1; },
    ...over,
  };
  return { bridge, sessions, get cancels() { return cancels; } };
}

const readerOf = (ports: NfcPorts, isEnabled: boolean | null | undefined = true) => createNfcReader({ isEnabled, ports });

describe("WN-06 iOS NFC read-only adapter ports (entitlement-gated not_entitled default)", () => {
  it("NFC capability constants unchanged and Info.plist usage strings en + ar present with NFCReaderUsageDescription key", () => {
    expect(NFC_CAPABILITIES).toEqual({ read: true, write: false, cardEmulation: false });
    expect(NFC_IOS_INFO_PLIST_USAGE_KEY).toBe("NFCReaderUsageDescription");
    expect(NFC_IOS_USAGE_DESCRIPTION.en.length).toBeGreaterThan(20);
    expect(NFC_IOS_USAGE_DESCRIPTION.ar.length).toBeGreaterThan(20);
    expect(NFC_IOS_USAGE_DESCRIPTION.ar).toMatch(/[\u0600-\u06FF]/);
    expect(NFC_IOS_USAGE_DESCRIPTION.en.toLowerCase()).not.toContain("payment method");
  });

  it("ports expose ONLY platform, availability, scan, cancel — no write, emulate or UID methods", () => {
    const ports = createNfcIosPorts(iosBridge().bridge, { isEntitled: false });
    for (const k of Object.keys(ports)) expect(["platform", "availability", "scan", "cancel"]).toContain(k);
    expect(JSON.stringify(Object.keys(ports))).not.toMatch(/write|emulat|uid|serial/i);
  });

  it("default entitlement false: availability not_entitled, reader returns unsupported NOT_ENTITLED with manual_entry, native session never called", async () => {
    const { bridge, sessions } = iosBridge();
    const ports: NfcPorts = createNfcIosPorts(bridge); // default isEntitled false!
    expect(ports.platform()).toBe("ios");
    expect(await ports.availability!()).toBe("not_entitled");
    const probe = await probeNfc({ isEnabled: true, ports });
    expect(probe).toEqual({ status: "unsupported", reason: "NOT_ENTITLED" });
    const r = await readerOf(ports).read({ purpose: "link" });
    expect(r).toMatchObject({ status: "unsupported", reason: "NOT_ENTITLED", fallback: "manual_entry" });
    expect(sessions).toHaveLength(0);
    // direct scan also refuses before native session starts
    await expect(ports.scan!({ timeoutMs: 5000 })).rejects.toThrow();
    expect(sessions).toHaveLength(0);
  });

  it("null bridge -> NO_NATIVE_PORT unsupported, never read", async () => {
    const ports = createNfcIosPorts(null, { isEntitled: true });
    expect(await probeNfc({ isEnabled: true, ports })).toEqual({ status: "unsupported", reason: "NO_NATIVE_PORT" });
    const r = await readerOf(ports).read({ purpose: "link" });
    expect(r.status).toBe("unsupported");
    expect(r.status).not.toBe("read");
  });

  it("entitled true + native ready: reads valid MIME handle and converts payload to Uint8Array; scan passes timeout through", async () => {
    const { bridge, sessions } = iosBridge();
    const ports = createNfcIosPorts(bridge, { isEntitled: true });
    const r = await readerOf(ports).read({ purpose: "link", timeoutMs: 12_000 });
    expect(r.status).toBe("read");
    if (r.status === "read") expect(r.handle).toBeDefined();
    expect(sessions).toEqual([{ timeoutMs: 12_000 }]);
  });

  it("drops native record extra fields (uid/serial) while converting byte-like payloads; foreign tags classify invalid_tag via nfc core", async () => {
    const recWithUid = { ...mimeRecord(), uid: "DEADBEEF", serial: "SN123" };
    const { bridge } = iosBridge({ startNdefReadSession: async () => ({ kind: "tag", records: [recWithUid] as never }) });
    const ports = createNfcIosPorts(bridge, { isEntitled: true });
    const out = await ports.scan!({ timeoutMs: 5000 }) as unknown as { kind: string; records: Record<string, unknown>[] };
    expect(Object.keys(out.records[0]!).sort()).toEqual(["payload", "tnf", "type"]);
    expect(out.records[0]!.payload).toBeInstanceOf(Uint8Array);
    expect(JSON.stringify(out)).not.toContain("DEADBEEF");

    const bad = iosBridge({ startNdefReadSession: async () => ({ kind: "tag", records: [{ tnf: "bad", type: 42, payload: "not-bytes" }] as never }) });
    const rBad = await readerOf(createNfcIosPorts(bad.bridge, { isEntitled: true })).read({ purpose: "link" });
    expect(rBad.status).toBe("invalid_tag");

    const foreign = iosBridge({ startNdefReadSession: async () => ({ kind: "tag", records: [{ tnf: 1, type: "T", payload: enc("text") }] }) });
    const rFor = await readerOf(createNfcIosPorts(foreign.bridge, { isEntitled: true })).read({ purpose: "link" });
    expect(rFor.status).toBe("invalid_tag");
  });

  it("off and no_hardware states map honestly; cancelled and timeout pass through; native throw -> failed PORT_FAILED without leak; kill switch OFF -> disabled", async () => {
    for (const [st, exp] of [["off", "unavailable"], ["no_hardware", "unsupported"]] as const) {
      const { bridge } = iosBridge({ getReaderAvailability: async () => st });
      const r = await readerOf(createNfcIosPorts(bridge, { isEntitled: true })).read({ purpose: "link" });
      expect(r.status).toBe(exp);
    }
    const canc = iosBridge({ startNdefReadSession: async () => ({ kind: "cancelled" }) });
    expect((await readerOf(createNfcIosPorts(canc.bridge, { isEntitled: true })).read({ purpose: "link" })).status).toBe("cancelled");
    const tout = iosBridge({ startNdefReadSession: async () => ({ kind: "timeout" }) });
    expect((await readerOf(createNfcIosPorts(tout.bridge, { isEntitled: true })).read({ purpose: "link" })).status).toBe("timeout");
    const boom = iosBridge({ startNdefReadSession: async () => { throw new Error("secret native detail"); } });
    const rBoom = await readerOf(createNfcIosPorts(boom.bridge, { isEntitled: true })).read({ purpose: "link" });
    expect(rBoom).toMatchObject({ status: "failed", reason: "PORT_FAILED", fallback: "manual_entry" });
    expect(JSON.stringify(rBoom)).not.toContain("secret native detail");

    const off = createNfcIosPorts(iosBridge().bridge, { isEntitled: true });
    expect((await readerOf(off, false).read({ purpose: "link" })).status).toBe("disabled");
  });

  it("single active session enforced inside adapter: concurrent direct scan rejects before second native session; cancel forwards to bridge", async () => {
    let release!: (v: { kind: "cancelled" }) => void;
    const gate = new Promise<{ kind: "cancelled" }>((r) => { release = r; });
    const { bridge, sessions } = iosBridge({ startNdefReadSession: (opts) => { sessions.push(opts); return gate; } });
    const ports = createNfcIosPorts(bridge, { isEntitled: true });
    const first = ports.scan!({ timeoutMs: 5000 });
    await new Promise((r) => setImmediate(r));
    await expect(ports.scan!({ timeoutMs: 5000 })).rejects.toThrow();
    expect(sessions).toHaveLength(1);
    ports.cancel!();
    release({ kind: "cancelled" });
    expect((await first).kind).toBe("cancelled");
  });

  it("nfc_reader probe port: available only when entitled AND native ready; missing bridge or not entitled never available", async () => {
    const { bridge } = iosBridge();
    const pYes = createNfcCapabilityProbePorts("ios", bridge, { isEntitled: true });
    expect(await probeCapability("nfc_reader", pYes)).toMatchObject({ status: "available" });
    expect((await probeCapability("nfc_reader", createNfcCapabilityProbePorts("ios", bridge, { isEntitled: false }))).available).toBe(false);
    expect((await probeCapability("nfc_reader", createNfcCapabilityProbePorts("ios", null, { isEntitled: true }))).available).toBe(false);
    expect(Object.keys(pYes)).toEqual(["nfc_reader"]);
  });
});
