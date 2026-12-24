import type { AdapterEntry, AdapterRegistry } from "./contract";
import type { AndroidMlkitConfig } from "./adapter";

/**
 * Registry entry for the Google adapter. Importing this file loads NOTHING native and not even adapter.ts: `load` requires the adapter on the first
 * detect()/scan() of an Android Google build. The manifest allows ONLY the `play-gms` flavour, so `registry.register` throws
 * ADAPTER_VENDOR_NOT_ALLOWED_IN_BUILD in a Huawei, App Store or web registry, before any loader exists.
 */
export const androidMlkitEntry = (config: AndroidMlkitConfig = {}): AdapterEntry => ({
  manifest: { id: "android-mlkit", platform: "android", vendor: "google", allowedFlavors: ["play-gms"], minOsVersion: "21" },
  // `require` inside the function: Metro and Jest both resolve it on the first call, never at import time.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  load: async () => (require("./adapter") as typeof import("./adapter")).createAndroidMlkitAdapter(config),
});

/** The only call an app makes, and only from a play-gms flavour wiring file (see README: flavour wiring and the Metro block list). */
export function registerAndroidMlkit(registry: AdapterRegistry, config: AndroidMlkitConfig = {}): void {
  registry.register(androidMlkitEntry(config));
}
