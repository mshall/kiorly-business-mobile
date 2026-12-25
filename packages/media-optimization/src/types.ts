export type MediaLocale = "ar" | "en" | "fr" | "es";
/** `clinical_original` (and any unknown class name) is never transformed: wound, dermatology, dental and aesthetics photographs, DICOM, calibrated inputs, scans kept as originals. */
export type MediaClass = "avatar" | "attachment" | "preview" | "clinical_original";
/** What the app knows about embedded metadata (EXIF, XMP, GPS). `unknown` is treated as "needs stripping". */
export type MetadataState = "none" | "orientation_only" | "has_location" | "has_other" | "unknown";
export type OutputMime = "image/jpeg" | "image/png";

export interface MediaInput {
  /** A `MediaClass`; any other string is treated as a clinical original (never transformed). */
  mediaClass: MediaClass | string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  /** Only `true` selects a PNG output; the quality loop is then skipped and only the edge shrinks. */
  hasAlpha?: boolean;
  metadata: MetadataState;
  /** EXIF orientation 1..8 when known. */
  orientation?: number;
}

/** Optional lower-only limits, shaped to take values from `@kiorly/network-adaptation` (`imageMaxLongEdgePx`, `imageQuality`, an upload byte limit). Invalid values are ignored; a value above the profile never raises it. */
export interface NetworkCaps { maxLongEdgePx?: number; quality?: number; targetBytes?: number }

export interface EncodeRequest {
  longEdgePx: number;
  /** 0..1; 1 for PNG output. */
  quality: number;
  outputMime: OutputMime;
  /** Always true: the encoder must drop every metadata block (GPS, EXIF, XMP, comments, thumbnails). */
  stripMetadata: true;
  /** Always true: rotate the pixels by the EXIF orientation first, so the stripped file still shows upright. */
  applyOrientation: true;
}
export interface EncodeOutput { ref: string; bytes: number; width: number; height: number }

/** Native ports, injected by the app (web canvas, Expo image manipulator, Huawei image kit...). Absence of `encode` is reported as unsupported. */
export interface MediaPorts {
  /** Decode `sourceRef`, resize so the long edge is at most `longEdgePx` (never upscale), apply orientation, encode, strip metadata. Returns a new temporary reference. */
  encode: (sourceRef: string, request: EncodeRequest) => Promise<EncodeOutput>;
  /** Deletes a temporary output that is no longer needed. Failures are ignored. */
  release?: (ref: string) => void | Promise<void>;
}

export type MediaEvent = { type: "media.optimize"; status: MediaStatus; reason?: string; attempts?: number };

export interface MediaConfig {
  isEnabled: boolean | null | undefined;
  ports?: MediaPorts;
  /** Diagnostics sink. Events carry codes and counts only (never a reference, name, size of a person's file or pixel data); a throwing sink is ignored. */
  onEvent?: (event: MediaEvent) => void;
}

export type MediaStatus = "optimized" | "unchanged" | "best_effort" | "too_large" | "unsupported" | "disabled" | "invalid" | "failed";
export interface MediaResult {
  status: MediaStatus;
  reason?: string;
  /** New temporary output (optimized, best_effort). The caller uploads it and deletes it afterwards. */
  ref?: string;
  bytes?: number;
  width?: number;
  height?: number;
  outputMime?: OutputMime;
  attempts?: number;
}
