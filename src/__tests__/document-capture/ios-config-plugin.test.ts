import * as fs from "fs";
import * as path from "path";
import { CAPTURE_LOCALES } from "../../../packages/document-capture/src";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const plugin = require("../../../plugins/document-capture-ios") as ((config: Record<string, unknown>) => Record<string, unknown>) & { STRINGS: Record<string, string>; LANGUAGES: string[] };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withPlugins, compileModsAsync } = require("expo/config-plugins") as typeof import("expo/config-plugins");

const ROOT = path.join(__dirname, "../../..");
const infoplistDir = path.join(ROOT, "src/i18n/infoplist");

describe("camera usage strings (system camera prompt)", () => {
  it("exist for exactly the four SDK locales, non-empty, and mention documents", () => {
    expect(Object.keys(plugin.STRINGS).sort()).toEqual([...CAPTURE_LOCALES].sort());
    for (const l of CAPTURE_LOCALES) {
      expect(plugin.STRINGS[l].trim().length).toBeGreaterThan(20);
      expect(plugin.STRINGS[l].length).toBeLessThan(160); // a prompt, not a paragraph
    }
    expect(plugin.STRINGS.en).toMatch(/document/i);
    expect(plugin.STRINGS.fr).toMatch(/document/i);
    expect(plugin.STRINGS.es).toMatch(/documento/i);
    expect(plugin.STRINGS.ar).toMatch(/المستندات/);
  });
  it("still mention barcodes and QR (the same camera permission serves expo-camera scanning)", () => {
    expect(plugin.STRINGS.en).toMatch(/barcode/i);
    expect(plugin.STRINGS.ar).toMatch(/QR/);
  });
  it("make no processing, storage or security claim that no device run has shown", () => {
    for (const l of CAPTURE_LOCALES) expect(plugin.STRINGS[l]).not.toMatch(/on[- ]device|sur l’appareil|en el dispositivo|على الجهاز|never|jamás|jamais|أبدا|secure|safe/i);
  });
  it("the app's existing localised Info.plist files have the same locales, so the override has an entry to replace", () => {
    for (const l of CAPTURE_LOCALES) expect(JSON.parse(fs.readFileSync(path.join(infoplistDir, `${l}.json`), "utf8")).NSCameraUsageDescription).toBeTruthy();
  });
});

describe("plugin behaviour on a config", () => {
  const base = () => ({ name: "t", slug: "t", ios: { bundleIdentifier: "com.kiorly.test" }, _internal: { projectRoot: ROOT } });

  it("overrides the camera string in every localised entry present and keeps every other key", async () => {
    const locales = Object.fromEntries(CAPTURE_LOCALES.map((l) => [l, { ...JSON.parse(fs.readFileSync(path.join(infoplistDir, `${l}.json`), "utf8")) }]));
    const out = plugin({ ...base(), locales }) as { locales: Record<string, Record<string, string>> };
    for (const l of CAPTURE_LOCALES) {
      expect(out.locales[l].NSCameraUsageDescription).toBe(plugin.STRINGS[l]);
      expect(out.locales[l].NSFaceIDUsageDescription).toBe(locales[l].NSFaceIDUsageDescription); // untouched
      expect(out.locales[l].CFBundleDisplayName).toBe(locales[l].CFBundleDisplayName);
    }
    expect(locales.en.NSCameraUsageDescription).not.toBe(plugin.STRINGS.en); // input not mutated
  });

  it("does not create a locale the app did not register (fr and es stay behind their rollout flags)", () => {
    const out = plugin({ ...base(), locales: { ar: { CFBundleDisplayName: "x" }, en: { CFBundleDisplayName: "y" } } }) as { locales: Record<string, unknown> };
    expect(Object.keys(out.locales).sort()).toEqual(["ar", "en"]);
  });

  it("reads a locale given as a JSON file path", () => {
    const out = plugin({ ...base(), locales: { en: "./src/i18n/infoplist/en.json" } }) as { locales: Record<string, Record<string, string>> };
    expect(out.locales.en.NSCameraUsageDescription).toBe(plugin.STRINGS.en);
    expect(out.locales.en.CFBundleDisplayName).toBe("Kiorly for Business");
  });

  it("works with no locales at all", () => {
    expect(() => plugin(base())).not.toThrow();
  });

  async function plist(order: "ours-first" | "ours-last") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const camera = require("expo-camera/plugin/build/withCamera").default as (c: unknown, p?: unknown) => unknown;
    const cam = [camera, { cameraPermission: "Kiorly uses the camera to scan barcodes and QR labels.", recordAudioAndroid: false }] as const;
    const config = withPlugins(base() as never, (order === "ours-first" ? [plugin, cam] : [cam, plugin]) as never);
    const out = await compileModsAsync(config, { projectRoot: ROOT, platforms: ["ios"], introspect: true, assertMissingModProviders: false });
    return (out.ios as { infoPlist: Record<string, string> }).infoPlist.NSCameraUsageDescription;
  }
  it("MEASURED: listed before expo-camera the base Info.plist string is ours; listed after, the old one wins (so the order matters)", async () => {
    expect(await plist("ours-first")).toBe(plugin.STRINGS.en);
    expect(await plist("ours-last")).toBe("Kiorly uses the camera to scan barcodes and QR labels.");
  });

  it("adds no other permission, entitlement or Info.plist key compared with the same config without the plugin", async () => {
    const compile = async (plugins: unknown[]) => {
      const config = withPlugins(base() as never, plugins as never);
      return (await compileModsAsync(config, { projectRoot: ROOT, platforms: ["ios"], introspect: true, assertMissingModProviders: false })).ios as { infoPlist: Record<string, unknown>; entitlements?: Record<string, unknown> };
    };
    const without = await compile([]);
    const withOurs = await compile([plugin]);
    const added = Object.keys(withOurs.infoPlist).filter((k) => !(k in without.infoPlist));
    expect(added).toEqual(["NSCameraUsageDescription"]);
    expect(withOurs.entitlements ?? {}).toEqual(without.entitlements ?? {});
  });
});

describe("integration guard: if the app lists the plugin, it must be listed before expo-camera", () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8")) as { expo: { plugins: (string | [string, unknown])[] } };
  const names = appJson.expo.plugins.map((p) => (Array.isArray(p) ? p[0] : p));
  const ours = names.indexOf("./plugins/document-capture-ios");
  it(ours === -1 ? "plugin is not wired into app.json yet (DC-05 owns that hot spot): nothing to check" : "plugin order in app.json", () => {
    if (ours === -1) return;
    const cam = names.indexOf("expo-camera");
    expect(cam).toBeGreaterThan(-1);
    expect(ours).toBeLessThan(cam);
  });
});
