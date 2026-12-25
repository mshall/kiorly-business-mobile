import { createNfcAndroidPorts, NFC_ANDROID_MANIFEST_PERMISSION, NFC_ANDROID_PLATFORM_FACTS } from "../../../packages/native-adapters/src/nfc-android";
import type { NfcAndroidNativeBridge } from "../../../packages/native-adapters/src/nfc-android";
import { createNfcReader } from "../../../packages/nfc/src";
import type { NfcPorts } from "../../../packages/nfc/src";
import { probeCapability } from "../../../packages/device-capabilities/src";
import { createNfcCapabilityProbePorts } from "../../../packages/native-adapters/src/nfc-probe";

const HANDLE = "ref_0123456789abcdefghjk";
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

function androidBridge(over: Partial<NfcAndroidNativeBridge> = {}) {
  const calls: { timeoutMs: number; discovery: string }[] = [];
  const bridge: NfcAndroidNativeBridge = {
    getNfcState: async () => "ready",
    startNdefSession: async (opts) => { calls.push(opts); return { kind: "tag", records: [{ tnf: 1, type: "U", payload: Array.from(enc("\x04example.test/open/" + HANDLE)) }] }; },
    cancelSession: () => {},
    ...over,
  };
  return { bridge, calls };
}

describe("WN-06 Android NFC read-only adapter ports (NDEF discovery, no payment/write/emulation)", () => {
  it("exports manifest permission constant and UNVERIFIED Android 16 first-intent fact note", () => {
    expect(NFC_ANDROID_MANIFEST_PERMISSION).toBe("android.permission.NFC");
    expect(NFC_ANDROID_PLATFORM_FACTS.discoveryFilter).toBe("NDEF");
    expect(NFC_ANDROID_PLATFORM_FACTS.firstIntentNoticeAndroid16).toBe("UNVERIFIED");
  });

  it("scan calls native startNdefSession with NDEF discovery filter and passes through reader outcomes", async () => {
    const { bridge, calls } = androidBridge();
    const ports: NfcPorts = createNfcAndroidPorts(bridge);
    expect(ports.platform()).toBe("android");
    const r = await createNfcReader({ isEnabled: true, ports, linkToHandle: () => HANDLE }).read({ purpose: "link", timeoutMs: 8000 });
    expect(r.status).toBe("read");
    expect(calls).toEqual([{ timeoutMs: 8000, discovery: "NDEF" }]);
  });

  it("NDEF MIME record from number[] payload converts to Uint8Array and reads handle without linkToHandle", async () => {
    const bytes = Array.from(enc(HANDLE));
    const { bridge } = androidBridge({ startNdefSession: async () => ({ kind: "tag", records: [{ tnf: 2, type: "application/vnd.kiorly.handle", payload: bytes }] }) });
    const r = await createNfcReader({ isEnabled: true, ports: createNfcAndroidPorts(bridge) }).read({ purpose: "link" });
    expect(r.status).toBe("read");
  });

  it("off / no_hardware / not_entitled and null bridge never yield read; cancel calls bridge cancelSession", async () => {
    expect((await createNfcReader({ isEnabled: true, ports: createNfcAndroidPorts(null) }).read({ purpose: "link" })).status).toBe("unsupported");
    for (const [st, exp] of [["off", "unavailable"], ["no_hardware", "unsupported"], ["not_entitled", "unsupported"]] as const) {
      const { bridge } = androidBridge({ getNfcState: async () => st });
      expect((await createNfcReader({ isEnabled: true, ports: createNfcAndroidPorts(bridge) }).read({ purpose: "link" })).status).toBe(exp);
    }
    let cancels = 0;
    let release!: (v: { kind: "cancelled" }) => void;
    const gate = new Promise<{ kind: "cancelled" }>((r) => { release = r; });
    const c = androidBridge({ startNdefSession: () => gate, cancelSession: () => { cancels += 1; } });
    const ports = createNfcAndroidPorts(c.bridge);
    const reader = createNfcReader({ isEnabled: true, ports });
    const reading = reader.read({ purpose: "link", timeoutMs: 5000 });
    await new Promise((r) => setImmediate(r));
    reader.cancel();
    release({ kind: "cancelled" });
    expect((await reading).status).toBe("cancelled");
    expect(cancels).toBe(1);
  });

  it("nfc_reader probe port on Android: available only on native ready; off/missing never available", async () => {
    const p = createNfcCapabilityProbePorts("android", androidBridge().bridge);
    expect(await probeCapability("nfc_reader", p)).toMatchObject({ status: "available" });
    const offP = createNfcCapabilityProbePorts("android", androidBridge({ getNfcState: async () => "off" }).bridge);
    expect((await probeCapability("nfc_reader", offP)).available).toBe(false);
  });
});
