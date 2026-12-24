import type { AdapterEntry } from "../../../src";
import type { IosAdapterOptions } from "./adapter";
import { IOS_MANIFEST } from "./manifest";

/**
 * Registry entry for `AdapterRegistry.register`. Registration validates the manifest only (vendor `apple`, flavour `app-store`); `load` runs on the first
 * capture call, imports the adapter module then and nothing earlier. Importing this file does not touch the native module.
 *
 *   registry.register(iosVisionKitEntry());
 */
export function iosVisionKitEntry(options?: IosAdapterOptions): AdapterEntry {
  return {
    manifest: IOS_MANIFEST,
    load: async () => {
      // `require` inside the function, not a static import: Metro (inline requires) and Jest both evaluate the adapter module on the first call only.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createIosVisionKitAdapter } = require("./adapter") as typeof import("./adapter");
      return createIosVisionKitAdapter(options);
    },
  };
}
