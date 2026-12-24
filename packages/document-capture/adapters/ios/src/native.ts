/**
 * Bridge types of the iOS native module `KiorlyDocumentScanner` (Swift: `ios/KiorlyDocumentScannerModule.swift`).
 * The adapter talks to this interface only, so tests inject a mock and no test needs a device. Values are plain data: no image bytes cross the bridge,
 * only the app-private file URI of each page.
 */
export type NativeCameraPermission = "AUTHORIZED" | "DENIED" | "RESTRICTED" | "NOT_DETERMINED";

export interface NativeCapability {
  /** `VNDocumentCameraViewController.isSupported` and the iOS version gate, read on the device itself. */
  readonly supported: boolean;
  readonly reason?: "SIMULATOR" | "OS_TOO_OLD" | "NO_CAMERA";
  readonly osMajor: number;
  /** Read without prompting. */
  readonly cameraPermission: NativeCameraPermission;
}

export interface NativeScanPage {
  /** 32 lower-case hex characters generated natively. Never derived from a person, a document or a file name. */
  readonly handle: string;
  /** `file://` URI inside the app-private temporary directory. */
  readonly uri: string;
  readonly mime: "image/jpeg" | "image/png";
  readonly byteSize: number;
  readonly widthPx: number;
  readonly heightPx: number;
  /** EXIF orientation number 1 to 8 of the saved file. */
  readonly exifOrientation: number;
}

export type NativeScanResult =
  | { readonly status: "COMPLETED"; readonly pages: readonly NativeScanPage[]; readonly durationMs: number }
  | { readonly status: "CANCELLED" }
  | { readonly status: "FAILED"; /** a CaptureErrorCode name, never a message */ readonly code: string };

export type NativePageFormat = "jpeg" | "png";

export interface KiorlyDocumentScannerNative {
  getCapability(): Promise<NativeCapability>;
  scan(requestId: string, mode: string, maxPages: number, format: NativePageFormat): Promise<NativeScanResult>;
  cancel(requestId: string): Promise<void>;
  release(requestId: string): Promise<void>;
  discardPage(requestId: string, handle: string): Promise<void>;
  purgeStale(maxAgeMs: number): Promise<number>;
}

/** Returns the native module. May throw when the binary does not contain it (Android, web, Expo Go, a dev client built before the adapter). */
export type NativeLoader = () => KiorlyDocumentScannerNative;

export const EXPO_MODULE_NAME = "KiorlyDocumentScanner";

/**
 * Default loader. `expo-modules-core` is required inside the function, so importing this file (or the adapter) never touches native code:
 * the module is looked up on the first adapter call only.
 */
export const loadExpoNativeModule: NativeLoader = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const core = require("expo-modules-core") as { requireNativeModule<T>(name: string): T };
  return core.requireNativeModule<KiorlyDocumentScannerNative>(EXPO_MODULE_NAME);
};
