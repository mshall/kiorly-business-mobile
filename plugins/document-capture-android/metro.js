/**
 * Metro helper: keeps the Google adapter's JavaScript out of every bundle that is not a play-gms build.
 * In metro.config.js (DC-05 hot spot):
 *   const { blockListFor } = require("./plugins/document-capture-android/metro");
 *   config.resolver.blockList = [].concat(config.resolver.blockList ?? [], blockListFor(process.env.KIORLY_DOCUMENT_CAPTURE_FLAVOR));
 * The native isolation is Gradle (build.gradle); this is the JavaScript half, so a Huawei bundle cannot even resolve the adapter.
 */
const ADAPTER_DIR = /packages[\\/]document-capture[\\/]adapters[\\/]android[\\/].*/;

/** Empty only for the play-gms flavour. Unset or unknown flavours block the adapter (fail closed). */
function blockListFor(flavor) {
  return flavor === "play-gms" ? [] : [ADAPTER_DIR];
}

module.exports = { blockListFor, ADAPTER_DIR };
