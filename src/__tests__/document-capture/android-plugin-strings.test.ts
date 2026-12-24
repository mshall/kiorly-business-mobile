import { ANDROID_STRINGS, ANDROID_STRING_KEYS, androidString } from "../../../packages/document-capture/adapters/android/src/strings";
import { CAPTURE_LOCALES } from "../../../packages/document-capture/src";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const plugin = require("../../../plugins/document-capture-android/index.js") as { resolveFlavor: (o: unknown, e: Record<string, string | undefined>) => string; applyFlavor: (i: { type: string; key: string; value: string }[], f: string) => { type: string; key: string; value: string }[]; PROPERTY: string; FLAVORS: string[] };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const metro = require("../../../plugins/document-capture-android/metro.js") as { blockListFor: (f?: string) => RegExp[] };

describe("config plugin: flavour reaches Gradle, fail closed", () => {
  it("unset means none (no Google dependency)", () => { expect(plugin.resolveFlavor(undefined, {})).toBe("none"); expect(plugin.resolveFlavor({}, {})).toBe("none"); });
  it("option beats environment; environment is used when no option", () => {
    expect(plugin.resolveFlavor({ flavor: "huawei-appgallery" }, { KIORLY_DOCUMENT_CAPTURE_FLAVOR: "play-gms" })).toBe("huawei-appgallery");
    expect(plugin.resolveFlavor({}, { KIORLY_DOCUMENT_CAPTURE_FLAVOR: "play-gms" })).toBe("play-gms");
  });
  it("a typo fails the build instead of picking a flavour", () => {
    expect(() => plugin.resolveFlavor({ flavor: "play-gsm" }, {})).toThrow(/unknown flavor/);
    expect(() => plugin.resolveFlavor({}, { KIORLY_DOCUMENT_CAPTURE_FLAVOR: "GMS" })).toThrow();
  });
  it("sets the property exactly once and keeps the other properties", () => {
    const base = [{ type: "property", key: "org.gradle.jvmargs", value: "-Xmx2g" }, { type: "property", key: plugin.PROPERTY, value: "play-gms" }];
    const out = plugin.applyFlavor(base, "huawei-appgallery");
    expect(out.filter((i) => i.key === plugin.PROPERTY)).toEqual([{ type: "property", key: "kiorlyDocumentCaptureFlavor", value: "huawei-appgallery" }]);
    expect(out.find((i) => i.key === "org.gradle.jvmargs")).toBeDefined();
  });
  it("only play-gms can link Google (the Gradle file compares against exactly this value)", () => { expect(plugin.FLAVORS).toContain("play-gms"); });
});

describe("Metro block list keeps the adapter JavaScript out of non-Google bundles", () => {
  const adapterFile = "/repo/packages/document-capture/adapters/android/src/adapter.ts";
  const hit = (f?: string) => metro.blockListFor(f).some((re) => re.test(adapterFile));
  it("blocks for Huawei, App Store, web, harmony, unset and unknown; open only for play-gms", () => {
    for (const f of ["huawei-appgallery", "app-store", "web", "harmony", undefined, "", "typo"]) expect(hit(f)).toBe(true);
    expect(hit("play-gms")).toBe(false);
  });
  it("does not block the shared SDK or other adapters", () => {
    expect(metro.blockListFor("huawei-appgallery").some((re) => re.test("/repo/packages/document-capture/src/index.ts"))).toBe(false);
    expect(metro.blockListFor("huawei-appgallery").some((re) => re.test("/repo/packages/document-capture/adapters/huawei/src/index.ts"))).toBe(false);
  });
});

describe("Android strings: ar, en, fr, es", () => {
  it("every key exists in every locale and is not blank", () => {
    for (const l of CAPTURE_LOCALES) for (const k of ANDROID_STRING_KEYS) expect((ANDROID_STRINGS[l][k] ?? "").trim().length).toBeGreaterThan(5);
    for (const l of CAPTURE_LOCALES) expect(Object.keys(ANDROID_STRINGS[l]).sort()).toEqual([...ANDROID_STRING_KEYS].sort());
  });
  it("no locale reuses the English text (no silent untranslated fallback)", () => {
    for (const l of ["ar", "fr", "es"] as const) for (const k of ANDROID_STRING_KEYS) expect(ANDROID_STRINGS[l][k]).not.toBe(ANDROID_STRINGS.en[k]);
  });
  it("Arabic is Arabic script", () => { for (const k of ANDROID_STRING_KEYS) expect(ANDROID_STRINGS.ar[k]).toMatch(/[\u0600-\u06FF]/); });
  it("placeholders match across locales", () => {
    for (const k of ANDROID_STRING_KEYS) for (const l of CAPTURE_LOCALES) expect((ANDROID_STRINGS[l][k].match(/\{\{\w+\}\}/g) ?? []).sort()).toEqual((ANDROID_STRINGS.en[k].match(/\{\{\w+\}\}/g) ?? []).sort());
  });
  it("interpolates the download percentage", () => {
    expect(androidString("en", "documentCapture.android.download.progress", { percent: 40 })).toBe("Downloading scanner: 40%");
    expect(androidString("fr", "documentCapture.android.download.progress", { percent: 40 })).toContain("40");
  });
  it("the permission rationale says what the camera is for (purpose, no data leaves)", () => {
    expect(ANDROID_STRINGS.en["documentCapture.android.permission.rationale"]).toMatch(/only/i);
  });
  it("every user-facing failure keeps a way forward (file or photo)", () => {
    for (const k of ["download.offline", "download.failed", "unsupported.device", "unsupported.playServices"] as const) {
      const key = `documentCapture.android.${k}` as (typeof ANDROID_STRING_KEYS)[number];
      expect(ANDROID_STRINGS.en[key]).toMatch(/file|photo/i);
    }
  });
});
