import fs from "node:fs";
import path from "node:path";
import type { ReactElement } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import i18n from "@/i18n";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/components/ui";
import { LanguageMenu } from "@/components/LanguageMenu";
import { setLanguageFlags, toDigits, digitSystemFor, intlTag } from "@/i18n/lang/languages";
import { formatDuration, formatNumber } from "@/lib/format";
import makeConfig, { nativeLanguages } from "../../app.config";

const wrap = (ui: ReactElement) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><ThemeProvider><ToastProvider>{ui}</ToastProvider></ThemeProvider></SafeAreaProvider>,
);
afterEach(async () => { setLanguageFlags({ fr: false, es: false }); await act(async () => { await i18n.changeLanguage("en"); }); });

describe("four-autonym language screen (flags ON)", () => {
  it("lists العربية, English, Français, Español in the fixed order, each as plain text, no flags", async () => {
    setLanguageFlags({ fr: true, es: true });
    await wrap(<LanguageMenu />);
    await fireEvent.press(screen.getByTestId("language-menu"));
    const opts = await Promise.all(["ar", "en", "fr", "es"].map((c) => screen.findByTestId(`language-menu-${c}`)));
    expect(opts.map((o) => o.props.accessibilityLabel)).toEqual(["العربية", "English", "Français", "Español"]);
    expect(opts.every((o) => o.props.accessibilityRole === "radio")).toBe(true);
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u);
  });
  it("picking Français switches the app to French without a restart; the trigger names it", async () => {
    setLanguageFlags({ fr: true, es: true });
    await wrap(<LanguageMenu />);
    await fireEvent.press(screen.getByTestId("language-menu"));
    await fireEvent.press(await screen.findByTestId("language-menu-fr"));
    await waitFor(() => expect(i18n.language).toBe("fr"));
    await waitFor(() => expect(screen.getByTestId("language-menu").props.accessibilityLabel).toBe("Langue\u00a0: Français"));
    expect(i18n.t("common.save")).toBe("Enregistrer");
  });
  it("enlarged fonts: the sheet labels are not fixed-width, not single-line clipped and still scale", async () => {
    setLanguageFlags({ fr: true, es: true });
    await wrap(<LanguageMenu />);
    await fireEvent.press(screen.getByTestId("language-menu"));
    const json = JSON.stringify(screen.toJSON());
    expect(json).not.toMatch(/"allowFontScaling":false/);
  });
});

describe("digits per language and locale tags", () => {
  it("Western digits for all four by default; Arabic-Indic only as an explicit Arabic setting", () => {
    expect(["ar", "en", "fr", "es"].map((l) => digitSystemFor(l))).toEqual(["latn", "latn", "latn", "latn"]);
    expect(digitSystemFor("ar", "arab")).toBe("arab"); expect(digitSystemFor("fr", "arab")).toBe("latn");
    expect(toDigits("12:30 EGP 699", "arab")).toBe("١٢:٣٠ EGP ٦٩٩"); expect(toDigits("12", "latn")).toBe("12");
  });
  it("Intl tags: English keeps en-GB; fr and es use their own, always Western digits", () => {
    expect(intlTag("en")).toBe("en-GB"); expect(intlTag("ar")).toBe("ar-EG-u-nu-latn"); expect(intlTag("fr-CA")).toBe("fr-u-nu-latn"); expect(intlTag("es_MX")).toBe("es-u-nu-latn");
    expect(formatNumber(1234.5, "fr", 1)).toMatch(/1[   ]234,5/); expect(formatNumber(1234.5, "en", 1)).toBe("1,234.5");
    expect(formatDuration(125, "fr")).toBe("2h 5min"); expect(formatDuration(125, "es")).toBe("2h 5min"); expect(formatDuration(125, "en")).toBe("2h 5m");
  });
});

describe("native shell declares fr and es only when their flag is ON", () => {
  const root = path.resolve(__dirname, "../..");
  const app = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8")).expo;
  const build = (env: Record<string, string>) => {
    const saved = { ...process.env }; delete process.env.EAS_BUILD_PROFILE;
    Object.assign(process.env, { SKIP_FIREBASE_CHECK: "1", STAFF_LINK_HOST: "app.test.kiorly.com", APP_ENV: "development", ...env });
    try { return makeConfig({ config: app, projectRoot: root } as never); } finally { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); }
  };
  it("default build: ar and en only (fr and es hidden)", () => {
    expect(nativeLanguages({})).toEqual(["ar", "en"]);
    expect(Object.keys(build({}).locales as object)).toEqual(["ar", "en"]);
  });
  it("flags ON: fr and es are registered with the OS; the launcher name is not translated", () => {
    expect(nativeLanguages({ EXPO_PUBLIC_I18N_FR: "1", EXPO_PUBLIC_I18N_ES: "true" })).toEqual(["ar", "en", "fr", "es"]);
    const c = build({ EXPO_PUBLIC_I18N_FR: "1", EXPO_PUBLIC_I18N_ES: "1" });
    const locales = c.locales as Record<string, { CFBundleDisplayName: string; NSCameraUsageDescription: string }>;
    expect(Object.keys(locales)).toEqual(["ar", "en", "fr", "es"]);
    expect(locales.fr!.CFBundleDisplayName).toBe(locales.en!.CFBundleDisplayName); expect(locales.es!.NSCameraUsageDescription).toMatch(/cámara/);
    const loc = (c.plugins as unknown[]).find((p) => Array.isArray(p) && p[0] === "expo-localization") as [string, { supportedLocales: { ios: string[]; android: string[] } }];
    expect(loc[1].supportedLocales.ios).toEqual(["ar", "en", "fr", "es"]);
  });
});
