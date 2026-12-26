import crypto from "crypto";
import { render, screen, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { ThemeProvider } from "@/theme";
import i18n from "@/i18n";
import { ProviderPayRecoveryContent } from "@/components/provider-pay-recovery";
import { WalletNfcEntryCard } from "@/components/wallet-nfc-entry";
import { SYNTHETIC_PROVIDER_SNAPSHOT } from "@/lib/providerPayFixtures";
import { PROVIDER_PAY_LABELS } from "@/lib/providerPayLabels";
import { space } from "@/theme";
import { walletNfcLabels } from "@/lib/walletNfcLabels";
import { resetKuxfFlagsForTests, setKuxfFlagSnapshot, isKuxfOn, KUXF_ACCESSIBILITY, KUXF_ADAPTIVE_LAYOUT, isAccessibilityOn, isAdaptiveLayoutOn, PAY_PROVIDER_VIEWS, KUXF_WALLET } from "@/lib/kuxfFlags";
import {
  ADOPTION_MIN_CARD_WIDTH, ADOPTION_CARD_GUTTER, a11yLocaleOf, composeA11yLabel, numberOfLinesProps,
  recoveryBalanceGrid, walletActionRowLayout,
} from "@/lib/kuxfScreenAdoption";
import { joinLabelParts, truncationPolicy } from "../../packages/accessibility/src";
import { gridColumns } from "../../packages/adaptive-layout/src";



// Pre-adoption canonical tree sha256 measured on unmodified origin/main 167188bf (verified identical across two runs).
const BASELINE_HASHES: Record<string, string> = {
  "provider-default-en": "bead0337de0b48c9ebfaf9356d452893de3006a8b3b11aa143d29b6021d0dd04",
  "provider-fixture-en": "b7d1a952e3958280ec14f09fbb79be221e57e2bb39542ce4db94baddc1afd87a",
  "provider-fixture-ar": "b0eb9879b31f226e6145b06321ebba0903616cc071c17e9484fd4ca26424a902",
  "provider-pay-flag-off": "cb2afd0c24d75d3df9c677faefe39766572d31de72b7e77626be9c6ffc98f846",
  "wallet-ios-default": "12eeab5ec7ec2814d7a6b1ba4867114751023ff15cd8eb8f0e2c98d4b453dfa4",
  "wallet-web-hidden": "eafb0c5a1ff24f2804450f2400549d9219c5a4e918d3d74fcb4921630df4ee82",
  "wallet-ar": "2cc040297e705c7deb4486c45acdb0c82a69773220312c441450d17e771317c3"
};

const en = PROVIDER_PAY_LABELS.en;

const canonicalize = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(canonicalize);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) out[k] = canonicalize((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
};
const hash = (node: unknown) => crypto.createHash("sha256").update(JSON.stringify(canonicalize(node))).digest("hex");

const wrap = (el: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <ThemeProvider>{el}</ThemeProvider>
  </SafeAreaProvider>
);

const OFF_BOTH: Record<string, boolean> = { "kuxf.accessibility": false, "kuxf.adaptive_layout": false };

const renderProviderOff = async (which: string) => {
  resetKuxfFlagsForTests();
  if (which === "provider-default-en") {
    setKuxfFlagSnapshot([OFF_BOTH]);
    return render(wrap(<ProviderPayRecoveryContent lang="en" />));
  }
  if (which === "provider-fixture-en") {
    setKuxfFlagSnapshot([OFF_BOTH]);
    return render(wrap(<ProviderPayRecoveryContent initialData={SYNTHETIC_PROVIDER_SNAPSHOT} lang="en" />));
  }
  if (which === "provider-fixture-ar") {
    setKuxfFlagSnapshot([OFF_BOTH]);
    return render(wrap(<ProviderPayRecoveryContent initialData={SYNTHETIC_PROVIDER_SNAPSHOT} lang="ar" />));
  }
  setKuxfFlagSnapshot([{ ...OFF_BOTH, [PAY_PROVIDER_VIEWS]: false }]);
  return render(wrap(<ProviderPayRecoveryContent lang="en" />));
};

beforeEach(async () => {
  resetKuxfFlagsForTests();
  await i18n.changeLanguage("en");
});
afterAll(async () => {
  resetKuxfFlagsForTests();
  await i18n.changeLanguage("en");
});

describe("W583-K2 flag OFF byte-identical structural equality against pre-adoption baseline", () => {
  for (const id of ["provider-default-en", "provider-fixture-en", "provider-fixture-ar", "provider-pay-flag-off"]) {
    it(`provider-pay-recovery ${id} matches pre-adoption canonical tree hash with adoption flags OFF`, async () => {
      const r = await renderProviderOff(id);
      expect(hash(r.toJSON())).toBe(BASELINE_HASHES[id]);
      if (id !== "provider-pay-flag-off") {
        const card = screen.queryByTestId("provider-bal-EGP");
        if (card) {
          const lbl = id === "provider-fixture-ar" ? PROVIDER_PAY_LABELS.ar.bucketAvail : en.bucketAvail;
          const lines = within(card).getAllByText(new RegExp("^" + lbl + ":"));
          expect(lines.length).toBeGreaterThanOrEqual(1);
          for (const l of lines) expect(l.props.numberOfLines).toBeUndefined();
        }
      }
      await r.unmount();
    });
  }

  it("wallet-nfc-entry default, web-hidden and Arabic match pre-adoption hashes with adoption flags OFF", async () => {
    resetKuxfFlagsForTests();
    setKuxfFlagSnapshot([OFF_BOTH]);
    await i18n.changeLanguage("en");
    const r1 = await render(wrap(<WalletNfcEntryCard platform="ios" templateId="provider_identification" codeText="D-001" />));
    expect(hash(r1.toJSON())).toBe(BASELINE_HASHES["wallet-ios-default"]);
    const code1 = screen.getByTestId("in-app-code");
    expect(code1.props.accessible).toBeUndefined();
    expect(code1.props.accessibilityLabel).toBeUndefined();
    await r1.unmount();

    const r2 = await render(wrap(<WalletNfcEntryCard platform="web" templateId="provider_identification" codeText="D-001" />));
    expect(hash(r2.toJSON())).toBe(BASELINE_HASHES["wallet-web-hidden"]);
    await r2.unmount();

    await i18n.changeLanguage("ar");
    const r3 = await render(wrap(<WalletNfcEntryCard platform="ios" templateId="provider_identification" codeText="D-001" />));
    expect(hash(r3.toJSON())).toBe(BASELINE_HASHES["wallet-ar"]);
    await r3.unmount();
  });
});

describe("W583-K2 package parity and pure adoption glue", () => {
  it("kuxf.accessibility and kuxf.adaptive_layout kill switches default ON and follow bootstrap snapshot independently", () => {
    expect(KUXF_ACCESSIBILITY).toBe("kuxf.accessibility");
    expect(KUXF_ADAPTIVE_LAYOUT).toBe("kuxf.adaptive_layout");
    resetKuxfFlagsForTests();
    expect(isKuxfOn(KUXF_ACCESSIBILITY)).toBe(true);
    expect(isKuxfOn(KUXF_ADAPTIVE_LAYOUT)).toBe(true);
    expect(isAccessibilityOn()).toBe(true);
    expect(isAdaptiveLayoutOn()).toBe(true);

    setKuxfFlagSnapshot([{ [KUXF_ACCESSIBILITY]: false }]);
    expect(isAccessibilityOn()).toBe(false);
    expect(isAdaptiveLayoutOn()).toBe(true);
    expect(isKuxfOn(KUXF_WALLET)).toBe(true);

    setKuxfFlagSnapshot([{ [KUXF_ADAPTIVE_LAYOUT]: false }]);
    expect(isAccessibilityOn()).toBe(true);
    expect(isAdaptiveLayoutOn()).toBe(false);
    setKuxfFlagSnapshot([{}]);
    expect(isAccessibilityOn()).toBe(true);
    expect(isAdaptiveLayoutOn()).toBe(true);
  });

  it("composeA11yLabel delegates to package joinLabelParts with locale separator and a11yLocaleOf fallback", () => {
    for (const lang of ["en", "ar", "ar-EG", "fr", "es", "xx", undefined]) {
      const locale = a11yLocaleOf(lang);
      expect(locale).toBe(lang === undefined ? "en" : ["ar", "en", "fr", "es"].includes(lang.slice(0, 2).toLowerCase()) ? lang.slice(0, 2).toLowerCase() : "en");
      expect(composeA11yLabel(["First", null, "", "  Second  ", undefined], lang)).toBe(joinLabelParts(["First", null, "", "  Second  ", undefined], locale));
    }
    expect(composeA11yLabel(["أ", "ب"], "ar")).toBe("أ، ب");
    expect(composeA11yLabel(["a", "b"], "en")).toBe("a, b");
  });

  it("numberOfLinesProps follows package truncationPolicy and adds nothing when disabled", () => {
    expect(truncationPolicy("clinical-value")).toBe("never-truncate");
    expect(numberOfLinesProps("clinical-value", true)).toEqual({ numberOfLines: 0 });
    expect(numberOfLinesProps("body", true)).toEqual({ numberOfLines: 0 });
    expect(numberOfLinesProps("chrome", true)).toEqual({ numberOfLines: 1 });
    for (const k of ["clinical-value", "body", "chrome", "label"] as const) {
      expect(numberOfLinesProps(k, false)).toEqual({});
      expect(Object.keys(numberOfLinesProps(k, false))).toHaveLength(0);
    }
  });

  it("recoveryBalanceGrid and walletActionRowLayout match package gridColumns and widthClass rules", () => {
    const off = recoveryBalanceGrid({ width: 1200, lang: "en", enabled: false });
    expect(off).toEqual({ columns: 1, containerStyle: null, cardWidth: null });
    const wide = recoveryBalanceGrid({ width: 1200, lang: "en", enabled: true });
    const g = gridColumns({ width: 1200, minItemWidth: ADOPTION_MIN_CARD_WIDTH, gutter: ADOPTION_CARD_GUTTER, margin: 0, fontScale: 1 });
    expect(wide.columns).toBe(g.columns);
    expect(wide.columns).toBeGreaterThan(1);
    expect(wide.cardWidth).toBeCloseTo(g.itemWidth, 6);
    expect(wide.containerStyle).toEqual({ flexDirection: "row", flexWrap: "wrap" });
    const wideAr = recoveryBalanceGrid({ width: 1200, lang: "ar-EG", enabled: true });
    expect(wideAr.containerStyle?.flexDirection).toBe("row-reverse");
    const compact = recoveryBalanceGrid({ width: 360, lang: "en", enabled: true });
    expect(compact).toEqual({ columns: 1, containerStyle: null, cardWidth: null });

    expect(walletActionRowLayout({ width: 1200, lang: "en", enabled: false })).toEqual({ flexWrap: "wrap" });
    expect(walletActionRowLayout({ width: 360, lang: "en", enabled: true })).toEqual({ flexWrap: "wrap", flexDirection: "column", alignItems: "stretch" });
    expect(walletActionRowLayout({ width: 768, lang: "en", enabled: true })).toEqual({ flexWrap: "wrap", flexDirection: "row", alignItems: "flex-start" });
    expect(walletActionRowLayout({ width: 768, lang: "ar", enabled: true })).toEqual({ flexWrap: "wrap", flexDirection: "row-reverse", alignItems: "flex-start" });
  });
});

describe("W583-K2 flag ON adoption on provider recovery and wallet NFC screens", () => {
  it("accessibility ON gives action labels from joinLabelParts, never-truncates money lines and labels holds safely", async () => {
    resetKuxfFlagsForTests();
    await render(wrap(<ProviderPayRecoveryContent initialData={SYNTHETIC_PROVIDER_SNAPSHOT} lang="en" />));
    expect(screen.getByTestId("submit-dispute").props.accessibilityLabel).toBe(composeA11yLabel([en.submitDispute, en.disputeTitle], "en"));
    expect(screen.getByTestId("submit-appeal").props.accessibilityLabel).toBe(composeA11yLabel([en.submitAppeal, en.appealTitle], "en"));
    expect(screen.getByTestId("download-st-rn-01").props.accessibilityLabel).toBeDefined();

    const card = screen.getByTestId("provider-bal-EGP");
    const moneyLine = within(card).getAllByText(new RegExp("^" + en.bucketAvail + ":"));
    expect(moneyLine.length).toBe(1);
    expect(moneyLine[0]!.props.numberOfLines).toBe(0);

    const vHold = screen.getByTestId("provider-hold-hd-rn-01");
    const uHold = screen.getByTestId("provider-hold-hd-rn-02");
    expect(vHold.props.accessible).toBe(true);
    expect(typeof vHold.props.accessibilityLabel).toBe("string");
    expect(uHold.props.accessibilityLabel).toContain(en.notShown);
    expect(uHold.props.accessibilityLabel).not.toContain(en.classTiming);
    expect(uHold.props.accessibilityLabel).not.toContain(en.reasonWindow);
  });

  it("Arabic accessibility labels use Arabic separator from package joinLabelParts", async () => {
    await i18n.changeLanguage("ar");
    resetKuxfFlagsForTests();
    const ar = PROVIDER_PAY_LABELS.ar;
    await render(wrap(<ProviderPayRecoveryContent initialData={SYNTHETIC_PROVIDER_SNAPSHOT} lang="ar" />));
    const expected = composeA11yLabel([ar.submitDispute, ar.disputeTitle], "ar");
    expect(expected).toContain("،");
    expect(screen.getByTestId("submit-dispute").props.accessibilityLabel).toBe(expected);
  });

  it("adaptive layout ON adapts balance grid on wide window and leaves compact and flag-OFF layouts unchanged", async () => {
    setKuxfFlagSnapshot([{ [KUXF_ADAPTIVE_LAYOUT]: false }]);
    const rOff = await render(wrap(<ProviderPayRecoveryContent initialData={SYNTHETIC_PROVIDER_SNAPSHOT} lang="en" windowWidth={1200} fontScale={1} />));
    expect(StyleSheet.flatten(screen.getByTestId("provider-balance-cards").props.style)).toEqual({ gap: space[2] });
    expect(StyleSheet.flatten(screen.getByTestId("provider-bal-EGP").props.style).width).toBeUndefined();
    await rOff.unmount();

    setKuxfFlagSnapshot([]);
    const rWide = await render(wrap(<ProviderPayRecoveryContent initialData={SYNTHETIC_PROVIDER_SNAPSHOT} lang="en" windowWidth={1200} fontScale={1} />));
    const st = StyleSheet.flatten(screen.getByTestId("provider-balance-cards").props.style);
    expect(st.flexDirection).toBe("row");
    expect(st.flexWrap).toBe("wrap");
    const expectedW = recoveryBalanceGrid({ width: 1200, fontScale: 1, lang: "en", enabled: true }).cardWidth;
    expect(expectedW).not.toBeNull();
    expect(StyleSheet.flatten(screen.getByTestId("provider-bal-EGP").props.style).width).toBeCloseTo(expectedW!, 5);
    await rWide.unmount();

    const rCompact = await render(wrap(<ProviderPayRecoveryContent initialData={SYNTHETIC_PROVIDER_SNAPSHOT} lang="en" windowWidth={360} fontScale={1} />));
    expect(StyleSheet.flatten(screen.getByTestId("provider-balance-cards").props.style)).toEqual({ gap: space[2] });
    await rCompact.unmount();
  });

  it("wallet and NFC entry screen adopts accessible code-group label and adaptive action row only when flags ON", async () => {
    setKuxfFlagSnapshot([]);
    const rOn = await render(wrap(<WalletNfcEntryCard platform="ios" templateId="provider_identification" codeText="D-001" windowWidth={390} />));
    const code = screen.getByTestId("in-app-code");
    const wl = walletNfcLabels("en");
    expect(code.props.accessible).toBe(true);
    expect(code.props.accessibilityLabel).toBe(composeA11yLabel([wl.inAppCodeLabel, "D-001"], "en"));
    const card = screen.getByTestId("wallet-nfc-entry-card");
    type StyledChild = { props: { style?: StyleProp<ViewStyle> } };
    const kids = card.children as ReadonlyArray<unknown>;
    const row = kids.find((c): c is StyledChild => typeof c === "object" && c !== null && "props" in c && StyleSheet.flatten((c as StyledChild).props.style)?.flexWrap === "wrap");
    expect(row).toBeDefined();
    const rowStyle = StyleSheet.flatten(row!.props.style) ?? {};
    expect(rowStyle.flexDirection).toBe("column");
    await rOn.unmount();

    setKuxfFlagSnapshot([{ "kuxf.accessibility": false, "kuxf.adaptive_layout": false }]);
    const rOff = await render(wrap(<WalletNfcEntryCard platform="ios" templateId="provider_identification" codeText="D-001" windowWidth={390} />));
    expect(screen.getByTestId("in-app-code").props.accessibilityLabel).toBeUndefined();
    await rOff.unmount();
  });

  it("package own helper outputs used directly on flag ON (no duplicated logic)", async () => {
    resetKuxfFlagsForTests();
    await render(wrap(<ProviderPayRecoveryContent initialData={SYNTHETIC_PROVIDER_SNAPSHOT} lang="en" />));
    const expected = joinLabelParts([en.submitDispute, en.disputeTitle], "en");
    expect(screen.getByTestId("submit-dispute").props.accessibilityLabel).toBe(expected);
    expect(within(screen.getByTestId("provider-holds-card")).getAllByText(/Not shown/).length).toBeGreaterThanOrEqual(2);
  });
});
