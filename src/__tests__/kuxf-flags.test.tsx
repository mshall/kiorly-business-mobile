import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ApiError } from "@/api/errors";
import i18n from "@/i18n";
import { ThemeProvider } from "@/theme";
import { resolveStaffLink, HOME } from "@/lib/deepLink";
import { KUXF_BARCODE, KUXF_DEEP_LINKS, KUXF_NFC, KUXF_OFFLINE, KUXF_WALLET, isBarcodeOn, isKuxfOn, resetKuxfFlagsForTests, setKuxfFlagSnapshot } from "@/lib/kuxfFlags";
import * as q from "@/offline/queue";
import { cacheKey, clearReadCache, readCache, writeCache } from "@/offline/readCache";
import { __forgetKeyForTests } from "@/offline/vault";
import { mutate } from "@/offline/mutate";
import { ScannerSheet } from "@/components/scanner";

/**
 * W391: the `kuxf.deep_links`, `kuxf.barcode` and `kuxf.offline` kill switches (contracts 2.15.0 flag catalogue). Default ON; only an explicit `false` from a session
 * bootstrap turns a capability off; revocation, withdrawal, sign-in and sign-out paths are never gated.
 */
const mockRequest = jest.fn();
jest.mock("@/api/client", () => ({ request: (...a: unknown[]) => mockRequest(...a), api: { get: jest.fn() } }));
jest.mock("expo-camera", () => ({ CameraView: () => { const { View } = require("react-native"); return <View testID="camera-view" />; }, useCameraPermissions: () => [{ granted: true }, jest.fn()] }));

const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const A = cacheKey("clinic", "/a"); const B = cacheKey("clinic", "/b");
const H = { hosts: ["app.test.kiorly.com"] };
const op = { product: "clinic" as const, owner: "a@x.test", method: "PATCH" as const, path: "/encounters/e1", body: { plan: "rest" }, label: "Visit note" };
beforeEach(async () => { resetKuxfFlagsForTests(); mockRequest.mockReset(); await AsyncStorage.clear(); store.clear(); __forgetKeyForTests(); q.__resetForTests(); });
afterAll(() => resetKuxfFlagsForTests());

describe("snapshot", () => {
  it("is ON with no session, with absent keys and with true", () => {
    for (const k of [KUXF_DEEP_LINKS, KUXF_BARCODE, KUXF_OFFLINE] as const) expect(isKuxfOn(k)).toBe(true);
    setKuxfFlagSnapshot([undefined, null, {}, { "kuxf.offline": true, "dental.staff_app": false }]);
    for (const k of [KUXF_DEEP_LINKS, KUXF_BARCODE, KUXF_OFFLINE] as const) expect(isKuxfOn(k)).toBe(true);
  });
  it("one explicit false from any session switches only that key off; a later snapshot without it switches it back on", () => {
    setKuxfFlagSnapshot([{ "kuxf.offline": true }, { "kuxf.offline": false, "kuxf.barcode": undefined }]);
    expect(isKuxfOn(KUXF_OFFLINE)).toBe(false); expect(isKuxfOn(KUXF_BARCODE)).toBe(true); expect(isBarcodeOn()).toBe(true);
    setKuxfFlagSnapshot([{ "kuxf.barcode": false }]);
    expect(isKuxfOn(KUXF_OFFLINE)).toBe(true); expect(isBarcodeOn()).toBe(false);
  });
  it("the three keys exist in the pinned contracts flag catalogue as ordinary Module kill switches (no launch lock, no gate)", () => {
    const cat = require("@kiorly/contracts/flags/catalogue.json") as { flags: Array<{ key: string; class: string; launchLocked: boolean; gate: unknown }> };
    for (const k of [KUXF_DEEP_LINKS, KUXF_BARCODE, KUXF_OFFLINE]) expect(cat.flags.find((f) => f.key === k)).toMatchObject({ class: "Module", launchLocked: false, gate: null });
  });
});

describe("kuxf.deep_links", () => {
  const open = "https://app.test.kiorly.com/open/visit:apt_123";
  it("ON: unchanged", () => { expect(resolveStaffLink(open, H)).toMatchObject({ kind: "open", route: "/clinic/visit/apt_123" }); });
  it("OFF: an open link opens Home; the sign-in redirect and the Passport callback keep their own handling", () => {
    setKuxfFlagSnapshot([{ "kuxf.deep_links": false }]);
    expect(resolveStaffLink(open, H)).toEqual(HOME);
    expect(resolveStaffLink("kiorly://open/rx:rx_9", H)).toEqual(HOME);
    expect(resolveStaffLink("https://app.test.kiorly.com/signin", H)).toMatchObject({ kind: "signin", route: "/sign-in" });
    expect(resolveStaffLink("kiorly://auth?code=abc&state=xyz", H).kind).not.toBe("open");
  });
});

describe("kuxf.offline", () => {
  const down = () => new ApiError(0, "NETWORK", "offline");
  it("ON: a queueable write that hits a network error is queued", async () => {
    mockRequest.mockRejectedValue(down());
    expect(await mutate("clinic", "PATCH", "/encounters/e1", {}, { label: "n", owner: "a@x.test", queueable: true })).toMatchObject({ queued: true });
  });
  it("OFF: no new write is queued (the caller sees the network error, as for an online-only write); what is already stored still flushes and clears", async () => {
    await q.enqueue(op); // stored while ON
    setKuxfFlagSnapshot([{ "kuxf.offline": false }]);
    await expect(q.enqueue(op)).rejects.toMatchObject({ code: "OFFLINE_DISABLED" });
    mockRequest.mockRejectedValue(down());
    await expect(mutate("clinic", "PATCH", "/encounters/e1", {}, { label: "n", owner: "a@x.test", queueable: true })).rejects.toBeInstanceOf(ApiError);
    expect(q.getQueue()).toHaveLength(1);
    const sent: string[] = [];
    const r = await q.flush({ owner: op.owner, send: async (o) => { sent.push(o.label); return {}; } });
    expect(r.sent).toBe(1); expect(sent).toEqual(["Visit note"]); expect(q.getQueue()).toHaveLength(0);
  });
  it("OFF: the sign-out purge (clearOwner) still works", async () => {
    await q.enqueue(op);
    setKuxfFlagSnapshot([{ "kuxf.offline": false }]);
    await q.clearOwner(op.owner);
    expect(q.getQueue()).toHaveLength(0);
  });
  it("OFF: the read cache stores no new copy, still reads an existing one, and the sign-out wipe still works", async () => {
    await writeCache(A, { v: 1 });
    expect(await readCache<{ v: number }>(A)).toMatchObject({ data: { v: 1 } });
    setKuxfFlagSnapshot([{ "kuxf.offline": false }]);
    await writeCache(B, { v: 2 });
    expect(await readCache(B)).toBeNull();
    expect(await readCache<{ v: number }>(A)).toMatchObject({ data: { v: 1 } });
    await clearReadCache("clinic");
    expect(await readCache(A)).toBeNull();
  });
});

describe("kuxf.barcode", () => {
  const show = () => render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><ThemeProvider><ScannerSheet visible onClose={() => {}} onCode={() => true} /></ThemeProvider></SafeAreaProvider>);
  it("ON: the camera shows", async () => { await show(); expect(screen.getByTestId("camera-view")).toBeTruthy(); });
  it("OFF: no camera, the manual entry field stays", async () => {
    setKuxfFlagSnapshot([{ "kuxf.barcode": false }]);
    await show();
    expect(screen.queryByTestId("camera-view")).toBeNull();
    expect(screen.getByTestId("scanner-manual")).toBeTruthy();
    expect(screen.getByText(i18n.t("scan.unsupported"))).toBeTruthy();
  });
});

describe("kuxf.wallet and kuxf.nfc flags (WN-10, default ON, explicit false OFF)", () => {
  it("default ON with absent or undefined and independent OFF per key", () => {
    expect(isKuxfOn(KUXF_WALLET)).toBe(true);
    expect(isKuxfOn(KUXF_NFC)).toBe(true);
    setKuxfFlagSnapshot([{ "kuxf.wallet": true, "kuxf.nfc": undefined }]);
    expect(isKuxfOn(KUXF_WALLET)).toBe(true);
    expect(isKuxfOn(KUXF_NFC)).toBe(true);
    setKuxfFlagSnapshot([{ "kuxf.wallet": false }, { "kuxf.nfc": true }]);
    expect(isKuxfOn(KUXF_WALLET)).toBe(false);
    expect(isKuxfOn(KUXF_NFC)).toBe(true);
    expect(isBarcodeOn()).toBe(true);
    setKuxfFlagSnapshot([{ "kuxf.nfc": false }]);
    expect(isKuxfOn(KUXF_WALLET)).toBe(true);
    expect(isKuxfOn(KUXF_NFC)).toBe(false);
    setKuxfFlagSnapshot([{}]);
    expect(isKuxfOn(KUXF_WALLET)).toBe(true);
    expect(isKuxfOn(KUXF_NFC)).toBe(true);
  });
});
