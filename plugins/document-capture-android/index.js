/**
 * Expo config plugin: Kiorly Document Capture, Android adapter (DC-03).
 *
 * It does exactly one thing: writes the Gradle property `kiorlyDocumentCaptureFlavor` that packages/document-capture/adapters/android/android/build.gradle reads.
 * Only the value `play-gms` links Google Play services (ML Kit Document Scanner). Any other value, an unset option or a typo links NOTHING from Google
 * (fail closed). A Huawei build therefore sets `huawei-appgallery` (or leaves it unset) and gets the stub backend with no GMS dependency.
 *
 * Usage in app config (done by DC-05/DC-09, hot spot file): ["./plugins/document-capture-android", { "flavor": "play-gms" }]
 * or the environment variable KIORLY_DOCUMENT_CAPTURE_FLAVOR per EAS profile. The option wins over the environment.
 */
const { withGradleProperties } = require("expo/config-plugins");

const PROPERTY = "kiorlyDocumentCaptureFlavor";
const FLAVORS = ["play-gms", "huawei-appgallery", "app-store", "harmony", "web", "none"];

/** Throws on an unknown value: a typo in a build profile must fail the build, not silently pick a flavour. */
function resolveFlavor(options, env) {
  const raw = (options && options.flavor) || (env && env.KIORLY_DOCUMENT_CAPTURE_FLAVOR) || "none";
  if (!FLAVORS.includes(raw)) throw new Error(`document-capture-android: unknown flavor "${raw}". Allowed: ${FLAVORS.join(", ")}.`);
  return raw;
}

/** Pure: returns a new gradle.properties item list with the property set exactly once. */
function applyFlavor(items, flavor) {
  const rest = (items || []).filter((i) => !(i.type === "property" && i.key === PROPERTY));
  return [...rest, { type: "property", key: PROPERTY, value: flavor }];
}

const withDocumentCaptureAndroid = (config, options) =>
  withGradleProperties(config, (c) => {
    c.modResults = applyFlavor(c.modResults, resolveFlavor(options, process.env));
    return c;
  });

module.exports = withDocumentCaptureAndroid;
module.exports.resolveFlavor = resolveFlavor;
module.exports.applyFlavor = applyFlavor;
module.exports.PROPERTY = PROPERTY;
module.exports.FLAVORS = FLAVORS;
