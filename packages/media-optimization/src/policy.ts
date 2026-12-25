import type { MediaClass, MediaInput, NetworkCaps, OutputMime } from "./types";

export const MEDIA_CLASSES: readonly MediaClass[] = ["avatar", "attachment", "preview", "clinical_original"];
export interface MediaProfile { maxLongEdgePx: number; targetBytes: number; startQuality: number; minQuality: number; qualityStep: number; minEdgePx: number; edgeFactor: number }
/** `null` = never transformed. Numbers are a versioned contract: changing one is a deliberate release. */
export const MEDIA_PROFILES: Readonly<Record<MediaClass, MediaProfile | null>> = Object.freeze({
  avatar: Object.freeze({ maxLongEdgePx: 512, targetBytes: 100_000, startQuality: 0.85, minQuality: 0.6, qualityStep: 0.1, minEdgePx: 256, edgeFactor: 0.8 }),
  attachment: Object.freeze({ maxLongEdgePx: 2048, targetBytes: 1_500_000, startQuality: 0.85, minQuality: 0.6, qualityStep: 0.1, minEdgePx: 1024, edgeFactor: 0.8 }),
  preview: Object.freeze({ maxLongEdgePx: 512, targetBytes: 80_000, startQuality: 0.7, minQuality: 0.5, qualityStep: 0.1, minEdgePx: 256, edgeFactor: 0.8 }),
  clinical_original: null,
});

export const MAX_ATTEMPTS = 12;
export const MAX_SOURCE_BYTES = 64 * 1024 * 1024;
export const MAX_SOURCE_PIXELS = 100_000_000;
/** A result up to this multiple of the target is returned as `best_effort`; above it the file is `too_large`. */
export const HARD_CAP_FACTOR = 2;
const INPUT_MIMES: readonly string[] = ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"];
const METADATA_STATES: readonly string[] = ["none", "orientation_only", "has_location", "has_other", "unknown"];

export type Validation = { ok: true } | { ok: false; status: "unsupported" | "invalid"; code: string };
export function validateInput(input: MediaInput): Validation {
  if (!INPUT_MIMES.includes(input.mime)) return { ok: false, status: "unsupported", code: "MIME_NOT_SUPPORTED" };
  const posInt = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n > 0;
  if (!posInt(input.width) || !posInt(input.height) || !posInt(input.bytes)) return { ok: false, status: "invalid", code: "BAD_DIMENSIONS" };
  if (input.width * input.height > MAX_SOURCE_PIXELS) return { ok: false, status: "invalid", code: "TOO_MANY_PIXELS" };
  if (input.bytes > MAX_SOURCE_BYTES) return { ok: false, status: "invalid", code: "SOURCE_TOO_LARGE" };
  if (!METADATA_STATES.includes(input.metadata)) return { ok: false, status: "invalid", code: "BAD_METADATA_STATE" };
  if (input.orientation !== undefined && !(Number.isInteger(input.orientation) && input.orientation >= 1 && input.orientation <= 8)) return { ok: false, status: "invalid", code: "BAD_ORIENTATION" };
  return { ok: true };
}

export type Plan =
  | { action: "skip"; reason: "CLINICAL_ORIGINAL" }
  | { action: "keep"; reason: "ALREADY_WITHIN_BUDGET" }
  | { action: "transform"; outputMime: OutputMime; longEdgePx: number; quality: number; minQuality: number; qualityStep: number; minEdgePx: number; edgeFactor: number; targetBytes: number; hardCapBytes: number };

const positive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Pure plan. Assumes `validateInput` passed. Unknown class names (including inherited object keys) are treated as clinical originals. */
export function planOptimization(input: MediaInput, caps?: NetworkCaps): Plan {
  const profile = Object.prototype.hasOwnProperty.call(MEDIA_PROFILES, input.mediaClass) ? MEDIA_PROFILES[input.mediaClass as MediaClass] : null;
  if (!profile) return { action: "skip", reason: "CLINICAL_ORIGINAL" };
  const capEdge = caps && positive(caps.maxLongEdgePx) && Number.isInteger(caps.maxLongEdgePx) ? caps.maxLongEdgePx : Infinity;
  const capQuality = caps && positive(caps.quality) ? Math.min(1, caps.quality) : 1;
  const capBytes = caps && positive(caps.targetBytes) && Number.isFinite(caps.targetBytes) ? caps.targetBytes : Infinity;

  const sourceEdge = Math.max(input.width, input.height);
  const longEdgePx = Math.min(profile.maxLongEdgePx, capEdge, sourceEdge);
  const targetBytes = Math.min(profile.targetBytes, capBytes);
  const png = input.mime === "image/png" && input.hasAlpha === true;
  const cleanMetadata = input.metadata === "none" || (input.metadata === "orientation_only" && (input.orientation === undefined || input.orientation === 1));
  const keepableMime = input.mime === "image/jpeg" || input.mime === "image/png";
  if (keepableMime && cleanMetadata && sourceEdge <= longEdgePx && input.bytes <= targetBytes) return { action: "keep", reason: "ALREADY_WITHIN_BUDGET" };

  const quality = png ? 1 : Math.min(profile.startQuality, capQuality);
  return {
    action: "transform",
    outputMime: png ? "image/png" : "image/jpeg",
    longEdgePx,
    quality,
    minQuality: png ? 1 : Math.min(profile.minQuality, quality),
    qualityStep: profile.qualityStep,
    minEdgePx: Math.min(profile.minEdgePx, longEdgePx),
    edgeFactor: profile.edgeFactor,
    targetBytes,
    hardCapBytes: targetBytes * HARD_CAP_FACTOR,
  };
}
