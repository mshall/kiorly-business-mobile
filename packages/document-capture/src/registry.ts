import { CaptureError } from "./errors";
import type { AdapterId, AdapterManifest, BuildFlavor, CaptureAdapter, PlatformId, VendorFamily } from "./types";

/**
 * Lazy adapter registry. A loader is a function that imports the native adapter module on first use.
 * Core never imports an adapter statically, so a Huawei build can omit the Google adapter and an App Store build can omit both.
 */
export type AdapterLoader = () => Promise<CaptureAdapter>;
export interface AdapterEntry { readonly manifest: AdapterManifest; readonly load: AdapterLoader; }

/** Which vendor families a build flavour may link. The Huawei flavour never links Google code and the Google flavour never links Huawei code. */
export const FLAVOR_VENDOR_RULES: Readonly<Record<BuildFlavor, readonly VendorFamily[]>> = {
  "app-store": ["apple", "none"],
  "play-gms": ["google", "none"],
  "huawei-appgallery": ["huawei", "none"],
  harmony: ["huawei", "none"],
  web: ["none"],
};

export function assertAdapterAllowedInBuild(m: AdapterManifest, flavor: BuildFlavor): void {
  if (!FLAVOR_VENDOR_RULES[flavor].includes(m.vendor) || !m.allowedFlavors.includes(flavor)) throw new CaptureError("ADAPTER_VENDOR_NOT_ALLOWED_IN_BUILD");
}

export class AdapterRegistry {
  private readonly entries = new Map<AdapterId, AdapterEntry>();
  private readonly loaded = new Map<AdapterId, Promise<CaptureAdapter>>();
  constructor(private readonly flavor: BuildFlavor) {}

  /** Registration validates the manifest only. It never calls the loader. */
  register(e: AdapterEntry): void {
    assertAdapterAllowedInBuild(e.manifest, this.flavor);
    this.entries.set(e.manifest.id, e);
  }
  registeredIds(): AdapterId[] { return [...this.entries.keys()]; }
  loadedIds(): AdapterId[] { return [...this.loaded.keys()]; }

  /** Pure selection by platform. Nothing is loaded here. */
  select(platform: PlatformId): AdapterId {
    for (const e of this.entries.values()) if (e.manifest.platform === platform) return e.manifest.id;
    throw new CaptureError("ADAPTER_NOT_FOUND");
  }
  /** First and only place a native module gets loaded. Concurrent callers share one load. */
  load(id: AdapterId): Promise<CaptureAdapter> {
    const e = this.entries.get(id);
    if (!e) return Promise.reject(new CaptureError("ADAPTER_NOT_FOUND"));
    let p = this.loaded.get(id);
    if (!p) { p = e.load(); this.loaded.set(id, p); p.catch(() => this.loaded.delete(id)); }
    return p;
  }
}
