/**
 * Expo config plugin of the Document Capture iOS adapter (`ios-visionkit`).
 *
 * VisionKit's document camera shows the system camera prompt, which reads `NSCameraUsageDescription`. The app already declares that key for barcode and QR
 * scanning ("... to scan barcodes and QR labels"), which no longer describes the use once documents are scanned. This plugin:
 *   1. writes the base Info.plist value (English, the development language), and
 *   2. overrides `NSCameraUsageDescription` in every localised InfoPlist entry the config already has (ar, en, fr, es), so the prompt follows the
 *      device language. Entries it does not find are not created: the app config decides which languages are registered (fr and es sit behind rollout flags).
 *
 * It adds no permission other than the camera one, no entitlement and no signing change.
 * ORDER: list it BEFORE `expo-camera`. Expo runs the Info.plist mods in reverse registration order, so the plugin listed first writes last and wins;
 * listed after `expo-camera` the old barcode-only sentence stays in the base Info.plist (MEASURED with compileModsAsync, see the plugin test).
 * The native module itself is autolinked (see packages/document-capture/adapters/ios/README.md); this plugin does not link anything.
 */
const fs = require("node:fs");
const path = require("node:path");
const { withInfoPlist } = require("expo/config-plugins");

const STRINGS = require("./camera-usage-strings.json");
const LANGUAGES = ["ar", "en", "fr", "es"];

/** `locales` entries in an Expo config are either an object (as app.config.ts builds them) or a path to a JSON file. */
function readLocaleEntry(entry, projectRoot) {
  if (entry && typeof entry === "object") return { ...entry };
  if (typeof entry === "string") {
    const file = path.resolve(projectRoot || process.cwd(), entry);
    return JSON.parse(fs.readFileSync(file, "utf8"));
  }
  return undefined;
}

function withDocumentCaptureIos(config) {
  const projectRoot = config._internal && config._internal.projectRoot;
  if (config.locales && typeof config.locales === "object") {
    const next = { ...config.locales };
    for (const lang of LANGUAGES) {
      if (!(lang in next)) continue;
      const entry = readLocaleEntry(next[lang], projectRoot);
      if (entry) next[lang] = { ...entry, NSCameraUsageDescription: STRINGS[lang] };
    }
    config = { ...config, locales: next };
  }
  return withInfoPlist(config, (c) => {
    c.modResults.NSCameraUsageDescription = STRINGS.en;
    return c;
  });
}

module.exports = withDocumentCaptureIos;
module.exports.STRINGS = STRINGS;
module.exports.LANGUAGES = LANGUAGES;
