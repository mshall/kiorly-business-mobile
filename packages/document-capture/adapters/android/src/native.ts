/** Bridge types of the Expo native module `KiorlyDocumentCaptureAndroid` (Kotlin: android/src/main/kotlin/.../KiorlyDocumentCaptureModule.kt). Contains no document content. */
export const NATIVE_MODULE_NAME = "KiorlyDocumentCaptureAndroid";
export const COMPONENT_PROGRESS_EVENT = "onComponentProgress";

export type PlayServicesStatus = "AVAILABLE" | "MISSING" | "UPDATING" | "UPDATE_REQUIRED" | "DISABLED" | "INVALID" | "UNKNOWN";
export type ComponentAvailability = "YES" | "NO" | "UNKNOWN";

export interface NativeProbe {
  /** true only when the native module was compiled in the `play-gms` flavour. */
  readonly gmsBuild: boolean;
  readonly apiLevel: number;
  readonly totalRamBytes: number;
  readonly lowRamDevice: boolean;
  readonly playServices: PlayServicesStatus;
  readonly componentAvailable: ComponentAvailability;
  readonly moduleInstallSupported: boolean;
  readonly hasCamera: boolean;
}

export type ScannerMode = "BASE" | "BASE_WITH_FILTER" | "FULL";
export type ResultFormat = "JPEG" | "PDF";

export type NativeErrorCode =
  | "UNSUPPORTED" | "PLAY_SERVICES_UNAVAILABLE" | "COMPONENT_UNAVAILABLE" | "NETWORK" | "NO_ACTIVITY" | "NO_CAMERA_APP"
  | "STORAGE_FULL" | "PERMISSION_DENIED" | "PAGE_LIMIT_EXCEEDED" | "MIME_NOT_ALLOWED" | "INTERNAL";

export interface NativeFile {
  /** file:// URI inside the app-private cache (cache/kiorly-document-capture/<requestId>/). */
  readonly uri: string;
  readonly mime: string;
  readonly byteSize: number;
  readonly widthPx?: number | null;
  readonly heightPx?: number | null;
}
export interface NativeCaptureResult {
  readonly status: "COMPLETED" | "CANCELLED" | "FAILED";
  readonly pages: readonly NativeFile[];
  readonly pdf?: NativeFile | null;
  readonly errorCode?: NativeErrorCode;
}

export type InstallState = "PENDING" | "DOWNLOADING" | "INSTALLING" | "COMPLETED" | "FAILED" | "CANCELED" | "UNKNOWN";
export interface NativeInstallResult { readonly state: "ALREADY_INSTALLED" | "COMPLETED" | "FAILED" | "CANCELED" }
export interface NativeInstallProgress { readonly requestId: string; readonly state: InstallState; readonly bytesDownloaded?: number; readonly totalBytes?: number }

/** Shape of Expo's PermissionResponse (only the fields used). */
export interface NativePermission { readonly granted: boolean; readonly canAskAgain: boolean; readonly status?: string }

export interface KiorlyDocumentCaptureNative {
  probe(): Promise<NativeProbe>;
  installComponent(requestId: string): Promise<NativeInstallResult>;
  deferComponentInstall(): Promise<boolean>;
  scan(requestId: string, pageLimit: number, galleryImport: boolean, scannerMode: ScannerMode, formats: readonly ResultFormat[]): Promise<NativeCaptureResult>;
  captureRaw(requestId: string): Promise<NativeCaptureResult>;
  importFiles(requestId: string, maxFiles: number, mimeTypes: readonly string[]): Promise<NativeCaptureResult>;
  cameraPermission(): Promise<NativePermission>;
  requestCameraPermission(): Promise<NativePermission>;
  release(requestId: string): Promise<boolean>;
  sweep(maxAgeMs: number): Promise<number>;
  addListener(event: typeof COMPONENT_PROGRESS_EVENT, listener: (e: NativeInstallProgress) => void): { remove(): void };
}

export type NativeLoader = () => KiorlyDocumentCaptureNative;

/**
 * Default loader. The require happens INSIDE the function so importing this file (or the adapter) never touches the native module:
 * the module is looked up on the first detect()/scan(), which is the lazy-initialisation guarantee.
 */
export const defaultNativeLoader: NativeLoader = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { requireNativeModule } = require("expo-modules-core") as { requireNativeModule: <T>(name: string) => T };
  return requireNativeModule<KiorlyDocumentCaptureNative>(NATIVE_MODULE_NAME);
};
