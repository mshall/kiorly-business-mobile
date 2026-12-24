import type { AdapterManifest } from "../../../src";

/** iOS and iPadOS adapter over Apple VisionKit. Vendor `apple`: only the `app-store` flavour may link it (registry rule). Kept in its own file so the registry entry can use it without loading the adapter. */
export const IOS_MANIFEST: AdapterManifest = { id: "ios-visionkit", platform: "ios", vendor: "apple", allowedFlavors: ["app-store"], minOsVersion: "13.0" };
