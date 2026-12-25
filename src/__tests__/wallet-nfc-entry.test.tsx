import { render, screen, fireEvent } from "@testing-library/react-native";
import i18n from "@/i18n";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider } from "@/theme";
import { WalletNfcEntryCard } from "@/components/wallet-nfc-entry";
import { getWalletCellStatus, getNfcEntryStatus } from "@/lib/walletNfcEntryPolicy";
import { walletNfcLabels, WALLET_NFC_LABELS, WALLET_NFC_LABELS_REVIEW_STATUS } from "@/lib/walletNfcLabels";
import { KUXF_NFC, KUXF_WALLET, resetKuxfFlagsForTests, setKuxfFlagSnapshot } from "@/lib/kuxfFlags";
import { lookupWalletCapability, WALLET_TEMPLATE_IDS } from "../../packages/wallet/src";
import { addPass } from "../../packages/wallet/src";
import { createWalletIosPorts } from "../../packages/native-adapters/src/wallet-ios";

const labels = walletNfcLabels(i18n.language);

const show = (props: Partial<React.ComponentProps<typeof WalletNfcEntryCard>> = {}) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <ThemeProvider>
      <WalletNfcEntryCard platform="ios" templateId="provider_identification" codeText="D-001" {...props} />
    </ThemeProvider>
  </SafeAreaProvider>,
);

beforeEach(() => { resetKuxfFlagsForTests(); });
afterAll(() => resetKuxfFlagsForTests());

describe("WN-10 staff app wallet and NFC entry policy and labels", () => {
  it("wallet cell policy matches lookupWalletCapability from @kiorly/wallet src for all platforms and templates", () => {
    for (const p of ["ios", "android", "huawei", "harmonyos", "web", "unknown", "windows", ""]) {
      for (const t of [...WALLET_TEMPLATE_IDS, "receipt", "unknown_t"]) {
        expect(getWalletCellStatus(p, t)).toBe(lookupWalletCapability(p, t).status);
      }
    }
    expect(getNfcEntryStatus("ios")).not.toBe("UNSUPPORTED");
    expect(getNfcEntryStatus("android")).not.toBe("UNSUPPORTED");
    for (const bad of ["huawei", "harmonyos", "web", "unknown"]) expect(getNfcEntryStatus(bad)).toBe("UNSUPPORTED");
  });

  it("four-language labels complete and review status MACHINE_DRAFT for new strings", () => {
    expect(WALLET_NFC_LABELS_REVIEW_STATUS).toEqual({ ar: "MACHINE_DRAFT", en: "MACHINE_DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" });
    for (const l of ["ar", "en", "fr", "es"] as const) for (const v of Object.values(WALLET_NFC_LABELS[l])) expect(v.trim().length).toBeGreaterThan(3);
    expect(walletNfcLabels("zz").menuTitle).toBe(WALLET_NFC_LABELS.en.menuTitle);
  });
});

describe("WN-10 WalletNfcEntryCard visibility and working in-app code path", () => {
  it("default ON shows buttons on mobile; OFF flag hides only that entry while in-app code stays visible", async () => {
    await show();
    expect(screen.getByTestId("wallet-add-button")).toBeTruthy();
    expect(screen.getByTestId("nfc-scan-button")).toBeTruthy();
    expect(screen.getByText("D-001")).toBeTruthy();

    setKuxfFlagSnapshot([{ [KUXF_WALLET]: false }]);
    await show();
    expect(screen.queryByTestId("wallet-add-button")).toBeNull();
    expect(screen.getByTestId("nfc-scan-button")).toBeTruthy();
    expect(screen.getByText("D-001")).toBeTruthy();

    setKuxfFlagSnapshot([{ [KUXF_NFC]: false }]);
    await show();
    expect(screen.getByTestId("wallet-add-button")).toBeTruthy();
    expect(screen.queryByTestId("nfc-scan-button")).toBeNull();
    expect(screen.getByText("D-001")).toBeTruthy();
  });

  it("matrix UNSUPPORTED (web or huawei NFC or unknown template) hides entry buttons and keeps in-app code", async () => {
    await show({ platform: "web" });
    expect(screen.queryByTestId("wallet-add-button")).toBeNull();
    expect(screen.queryByTestId("nfc-scan-button")).toBeNull();
    expect(screen.getByText("D-001")).toBeTruthy();

    await show({ platform: "huawei" });
    expect(screen.queryByTestId("nfc-scan-button")).toBeNull();
    expect(screen.getByText("D-001")).toBeTruthy();

    await show({ platform: "ios", templateId: "receipt" });
    expect(screen.queryByTestId("wallet-add-button")).toBeNull();
  });

  it("with real wallet addPass and missing native bridge ports: button press shows fallback message and NEVER claims added", async () => {
    const onAddToWallet = jest.fn(() => addPass(
      { isEnabled: true, now: () => 1_900_000_000_000, ports: createWalletIosPorts(null), issuer: { issue: async (_d, p) => ({ provider: p, token: "tok" }) } },
      { kind: "appointment", opaqueRef: "ref_0123456789abcdefghjk", startsAt: 1_900_000_010_000, expiresAt: 1_900_000_100_000 },
    ));
    await show({ onAddToWallet });
    fireEvent.press(screen.getByTestId("wallet-add-button"));
    const st = await screen.findByTestId("wallet-nfc-status");
    expect(st).toHaveTextContent(labels.walletUnavailable);
    expect(screen.queryByText(labels.walletAdded)).toBeNull();
    expect(screen.getByText("D-001")).toBeTruthy();
    expect(onAddToWallet).toHaveBeenCalledTimes(1);
  });

  it("with native OS sheet bridge: status walletAdded ONLY when native bridge resolved added", async () => {
    let nativeCalls = 0;
    const ports = createWalletIosPorts({
      canAddPasses: async () => true,
      containsPass: async () => false,
      presentAddPassSheet: async () => { nativeCalls += 1; return "added"; },
    });
    const onAddToWallet = () => addPass(
      { isEnabled: true, now: () => 1_900_000_000_000, ports, issuer: { issue: async (_d, p) => ({ provider: p, token: "tok" }) } },
      { kind: "appointment", opaqueRef: "ref_0123456789abcdefghjk", startsAt: 1_900_000_010_000, expiresAt: 1_900_000_100_000 },
    );
    await show({ onAddToWallet });
    fireEvent.press(screen.getByTestId("wallet-add-button"));
    expect(await screen.findByText(labels.walletAdded)).toBeTruthy();
    expect(nativeCalls).toBe(1);
  });
});
