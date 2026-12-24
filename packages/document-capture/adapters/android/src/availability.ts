import type { CaptureCapabilities, ScannerAvailability } from "./contract";
import type { NativeProbe } from "./native";

/** ML Kit Document Scanner needs at least 1.7 GB RAM (official page). Decimal GB, see below for why the pre-check is looser than the vendor number. */
export const MIN_RAM_BYTES = 1_700_000_000;
/**
 * totalMem is the kernel-visible total, below the marketed RAM, and Google does not say which number it applies. Below this floor the pre-check refuses;
 * between the floor and MIN_RAM_BYTES the scanner is still attempted and the native `UNSUPPORTED` is the authority.
 */
export const HARD_FLOOR_RAM_BYTES = 1_500_000_000;
export const MIN_API_LEVEL = 21;
export const MAX_PAGES = 20;

export type UnavailableReason = NonNullable<CaptureCapabilities["unavailableReason"]>;

/** Internal readiness. Distinct from the public `ScannerAvailability`, which also folds in device evidence. */
export type Readiness =
  | { readonly kind: "READY" }
  | { readonly kind: "NEEDS_DOWNLOAD" }
  /** Component state cannot be determined (API < 23, or the scanner object is not an optional module). The scanner is attempted; Play services handles the download. */
  | { readonly kind: "COMPONENT_UNKNOWN" }
  | { readonly kind: "BORDERLINE_RAM" }
  | { readonly kind: "UNAVAILABLE"; readonly reason: UnavailableReason };

export function readinessOf(p: NativeProbe): Readiness {
  if (!p.gmsBuild) return { kind: "UNAVAILABLE", reason: "NOT_IMPLEMENTED" };
  if (p.apiLevel < MIN_API_LEVEL) return { kind: "UNAVAILABLE", reason: "OS_TOO_OLD" };
  if (p.totalRamBytes > 0 && p.totalRamBytes < HARD_FLOOR_RAM_BYTES) return { kind: "UNAVAILABLE", reason: "LOW_MEMORY" };
  if (p.playServices !== "AVAILABLE") return { kind: "UNAVAILABLE", reason: "COMPONENT_MISSING" };
  if (!p.hasCamera) return { kind: "UNAVAILABLE", reason: "NO_CAMERA" };
  if (p.componentAvailable === "NO") return { kind: "NEEDS_DOWNLOAD" };
  if (p.totalRamBytes > 0 && p.totalRamBytes < MIN_RAM_BYTES) return { kind: "BORDERLINE_RAM" };
  if (p.componentAvailable === "UNKNOWN") return { kind: "COMPONENT_UNKNOWN" };
  return { kind: "READY" };
}

export interface CapabilityOptions {
  /** true only after a physical-device run recorded in the tracker (DC-14). Default false: platform support is never assumed. */
  readonly deviceVerified: boolean;
  readonly galleryImport: boolean;
}

/**
 * Public capabilities. A positive scanner answer is reported as UNVERIFIED until `deviceVerified` is set, so the shared runtime (which skips
 * UNVERIFIED natives unless the app opts in) never relies on an unproven platform. Negative answers are facts and are reported as they are.
 */
export function capabilitiesOf(p: NativeProbe | null, o: CapabilityOptions): CaptureCapabilities {
  const base = { adapterId: "android-mlkit" as const, multiPage: true, maxPages: MAX_PAGES, galleryImport: o.galleryImport, importFile: true, onDeviceProcessing: true as const, needsNetworkForFirstUse: true };
  if (!p) return { ...base, nativeScanner: "UNAVAILABLE", rawCamera: false, pdfOutput: false, unavailableReason: "NOT_IMPLEMENTED" };
  const r = readinessOf(p);
  const rawCamera = p.hasCamera;
  if (r.kind === "UNAVAILABLE") return { ...base, nativeScanner: "UNAVAILABLE", rawCamera, pdfOutput: false, unavailableReason: r.reason };
  let scanner: ScannerAvailability;
  if (!o.deviceVerified) scanner = "UNVERIFIED";
  else scanner = r.kind === "NEEDS_DOWNLOAD" ? "REQUIRES_COMPONENT_DOWNLOAD" : r.kind === "COMPONENT_UNKNOWN" || r.kind === "BORDERLINE_RAM" ? "UNVERIFIED" : "AVAILABLE";
  return { ...base, nativeScanner: scanner, rawCamera, pdfOutput: true };
}

export function percentOf(bytesDownloaded?: number, totalBytes?: number): number | undefined {
  if (!totalBytes || totalBytes <= 0 || bytesDownloaded === undefined || bytesDownloaded < 0) return undefined;
  return Math.max(0, Math.min(100, Math.floor((bytesDownloaded * 100) / totalBytes)));
}
