import { execFileSync } from "node:child_process";
import path from "node:path";
import type { ReactElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider } from "@/theme";
import { guideBlockFor, isRtlGuideLocale, safeDeepLink } from "@kiorly/ui-components/guides";
import i18n from "@/i18n";
import { BUSINESS_GUIDES, guideLocaleOf, visibleGuides } from "./kfb-guides";
import GuidesScreen from "./GuidesScreen";

jest.mock("expo-router", () => ({ Stack: { Screen: () => null }, useRouter: () => ({ push: mockPush }) }));
const mockPush = jest.fn();
const metrics = { frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }; // physical: safe-area insets
const wrap = (ui: ReactElement) => render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider>{ui}</ThemeProvider></SafeAreaProvider>);

describe("KFB guide viewer (model + bundled markdown)", () => {
  it("bundles every Business mobile guide (count > 0), all four locales, steps present", () => {
    expect(BUSINESS_GUIDES.length).toBe(6);
    for (const g of BUSINESS_GUIDES) for (const l of ["ar", "en", "fr", "es"] as const) expect(g.locales[l]?.steps.length).toBeGreaterThan(0);
  });
  it("the generated bundle is current with the markdown (npm run gen:guides)", () => {
    const out = execFileSync("node", [path.resolve(__dirname, "../../tools/guides/bundle.mjs"), "--check"], { encoding: "utf8" });
    expect(out).toContain("current");
  });
  it("searches in the chosen locale", () => {
    expect(visibleGuides("", "en")).toHaveLength(6);
    const hits = visibleGuides("sync", "en").map((g) => g.guideId);
    expect(hits).toContain("bm-sync");
    expect(visibleGuides("zzzz-nothing", "en")).toHaveLength(0);
  });
  it("falls back to English for an unsupported language and flags only Arabic as RTL", () => {
    expect(guideLocaleOf("de-DE")).toBe("en");
    expect(guideLocaleOf("ar-EG")).toBe("ar");
    expect(isRtlGuideLocale("ar")).toBe(true);
    expect(isRtlGuideLocale("fr")).toBe(false);
    const g = { ...BUSINESS_GUIDES[0]!, locales: { en: BUSINESS_GUIDES[0]!.locales.en! } };
    expect(guideBlockFor(g, "fr")?.usedLocale).toBe("en");
  });
  it("only in-app links are accepted, and every bundled link is safe", () => {
    expect(safeDeepLink("https://evil.example")).toBeNull();
    expect(safeDeepLink("//evil.example")).toBeNull();
    expect(safeDeepLink("/sync")).toBe("/sync");
    for (const g of BUSINESS_GUIDES) if (g.deepLink) expect(safeDeepLink(g.deepLink)).toBe(g.deepLink);
  });
});

describe("GuidesScreen", () => {
  afterEach(async () => { await i18n.changeLanguage("en"); mockPush.mockClear(); });
  it("lists guides, filters by search, expands numbered steps with bold runs and a draft badge", async () => {
    await i18n.changeLanguage("en");
    await wrap(<GuidesScreen />);
    expect(screen.getByTestId("guide-bm-sync")).toBeTruthy();
    expect(screen.getByTestId("guide-draft-bm-sign-in")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("guides-search"), "devices");
    expect(screen.queryByTestId("guide-bm-sync")).toBeNull();
    expect(screen.getByTestId("guide-bm-devices")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("guide-toggle-bm-devices"));
    expect(screen.getByTestId("guide-steps-bm-devices")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("guide-open-bm-devices"));
    expect(mockPush).toHaveBeenCalledWith("/devices");
    await fireEvent.changeText(screen.getByTestId("guides-search"), "zzzz-nothing");
    expect(screen.queryByTestId("guide-bm-devices")).toBeNull();
  });
  it("renders Arabic guides from the Arabic text (RTL)", async () => {
    await i18n.changeLanguage("ar");
    await wrap(<GuidesScreen />);
    await fireEvent.press(screen.getByTestId("guide-toggle-bm-sync"));
    expect(screen.getByText("اتأكد إيه اللي مستني يتزامن وحل التعارض")).toBeTruthy();
    expect(screen.queryByTestId("guide-fallback-bm-sync")).toBeNull();
  });
});
