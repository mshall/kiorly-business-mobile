import type { CaptureError } from "./errors";
import type { CaptureMode, TransformOperation } from "./modes";
import type { QualityReport } from "./quality";

export type PlatformId = "ios" | "android" | "huawei" | "harmony" | "web";
export type AdapterId = "ios-visionkit" | "android-mlkit" | "huawei-hms" | "harmony-docscan" | "web";
/** Vendor family of the native dependency an adapter pulls in. Used by the build-independence rule. */
export type VendorFamily = "apple" | "google" | "huawei" | "none";
export type BuildFlavor = "app-store" | "play-gms" | "huawei-appgallery" | "harmony" | "web";
export type CaptureLocale = "ar" | "en" | "fr" | "es";

/** Platform support is only ever claimed with device evidence; UNVERIFIED is the default until a device run says otherwise. */
export type ScannerAvailability = "AVAILABLE" | "REQUIRES_COMPONENT_DOWNLOAD" | "UNAVAILABLE" | "UNVERIFIED";

export interface AdapterManifest {
  readonly id: AdapterId;
  readonly platform: PlatformId;
  readonly vendor: VendorFamily;
  /** Flavours this adapter may be bundled into. A flavour not listed here never links the adapter. */
  readonly allowedFlavors: readonly BuildFlavor[];
  readonly minOsVersion?: string;
}

export interface CaptureCapabilities {
  readonly adapterId: AdapterId;
  readonly nativeScanner: ScannerAvailability;
  readonly multiPage: boolean;
  readonly maxPages?: number;
  readonly galleryImport: boolean;
  readonly rawCamera: boolean;
  readonly importFile: boolean;
  readonly pdfOutput: boolean;
  /** Must be true for every adapter: no document leaves the device for scanning or enhancement. */
  readonly onDeviceProcessing: true;
  readonly needsNetworkForFirstUse: boolean;
  readonly unavailableReason?: "NO_CAMERA" | "SIMULATOR" | "LOW_MEMORY" | "COMPONENT_MISSING" | "OS_TOO_OLD" | "NOT_IMPLEMENTED";
}

export interface CaptureRequest {
  readonly requestId: string; // random, not derived from a person or a document
  readonly mode: CaptureMode;
  readonly maxPages: number;
  readonly allowGalleryImport: boolean;
  readonly locale: CaptureLocale;
}

/** Opaque handle to a file in app-private temporary storage. Never a gallery or shared-storage location. */
export interface TempFileRef {
  readonly handle: string;
  readonly uri: string;
  readonly createdAtMs: number;
  readonly requestId: string;
  readonly state: TempFileState;
}
export type TempFileState = "CREATED" | "IN_USE" | "UPLOADED" | "DISCARDED" | "DELETED";

export type PageOrigin = "NATIVE_SCANNER" | "RAW_CAMERA" | "IMPORT";
export type PageMime = "image/jpeg" | "image/png" | "image/heic" | "image/webp" | "application/pdf" | "application/dicom" | "application/octet-stream";

export interface CapturedPage {
  readonly pageId: string;
  readonly file: TempFileRef;
  readonly mime: PageMime;
  readonly byteSize: number;
  readonly widthPx?: number;
  readonly heightPx?: number;
  readonly origin: PageOrigin;
}

export interface TransformRecord { readonly op: TransformOperation; readonly by: "NATIVE_SCANNER" | "SDK_OPTIMISER" | "SDK_PDF"; }

/** What the SDK did. Contains no document content, no file name, no free text, no location. */
export interface ProcessingMetadata {
  readonly sdkVersion: string;
  readonly adapterId: AdapterId;
  readonly mode: CaptureMode;
  readonly pageCount: number;
  readonly transforms: readonly TransformRecord[];
  /** true when the untouched original is kept next to the derived copy */
  readonly originalRetained: boolean;
  readonly byteSizeBefore: number;
  readonly byteSizeAfter: number;
  readonly compressionProfile: "NONE" | "DOCUMENT_STANDARD" | "DOCUMENT_SMALL";
  readonly durationMs: number;
  readonly onDevice: true;
  readonly contentSha256?: string;
}

export type CaptureOutcome =
  | { readonly status: "COMPLETED"; readonly pages: readonly CapturedPage[]; readonly quality: readonly QualityReport[]; readonly metadata: ProcessingMetadata }
  | { readonly status: "CANCELLED" }
  | { readonly status: "FAILED"; readonly error: CaptureError };

export interface UploadPart {
  readonly pageId: string;
  /** generated, never taken from the user's file name */
  readonly filename: string;
  readonly mime: PageMime;
  readonly byteSize: number;
  readonly sha256: string;
  readonly file: TempFileRef;
}
export interface UploadPreparation {
  readonly idempotencyKey: string;
  readonly mode: CaptureMode;
  readonly parts: readonly UploadPart[];
  readonly metadata: ProcessingMetadata;
  /** Server-side scan (malware, MIME sniff, checksum) is the authority; client values are hints. */
  readonly clientChecksAreHintsOnly: true;
}

/** Implemented once per platform. Loaded lazily through the registry; never imported by core. */
export interface CaptureAdapter {
  readonly manifest: AdapterManifest;
  detect(): Promise<CaptureCapabilities>;
  /** Native document scanner. Core calls assertEntryAllowed(mode,"NATIVE_SCANNER") first. */
  scan(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome>;
  /** Plain camera, no scanner processing. Used by clinical-original modes. */
  captureRaw(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome>;
  importFiles(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome>;
  /** Delete every temp file this adapter created for the request. Idempotent. */
  release(requestId: string): Promise<void>;
}
