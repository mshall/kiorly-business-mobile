/** Quality validation result states. Checks are local and advisory for the person; the server scan stays the authority. */
export const QUALITY_STATES = ["ACCEPTABLE", "WARNING", "UNACCEPTABLE", "UNSUPPORTED"] as const;
export type QualityState = (typeof QUALITY_STATES)[number];

export const QUALITY_CHECK_IDS = ["BLUR", "GLARE", "LOW_LIGHT", "LOW_RESOLUTION", "CROPPED_EDGES", "SKEW", "BLANK_PAGE", "FILE_TOO_LARGE", "MIME_NOT_ALLOWED"] as const;
export type QualityCheckId = (typeof QUALITY_CHECK_IDS)[number];

export interface QualityCheck {
  readonly id: QualityCheckId;
  readonly state: QualityState;
  /** Measured value and the threshold used, for tests and tuning; never an image or text. */
  readonly measured?: number;
  readonly threshold?: number;
}
export interface QualityReport { readonly pageId: string; readonly state: QualityState; readonly checks: readonly QualityCheck[]; }

/**
 * Worst state wins: UNACCEPTABLE > WARNING > ACCEPTABLE. UNSUPPORTED checks never hide a real result and never produce a pass on their own:
 * a page where every check is UNSUPPORTED is UNSUPPORTED (nothing was measured), not ACCEPTABLE.
 */
export function combineQuality(pageId: string, checks: readonly QualityCheck[]): QualityReport {
  const measured = checks.filter((c) => c.state !== "UNSUPPORTED");
  let state: QualityState;
  if (checks.length === 0 || measured.length === 0) state = "UNSUPPORTED";
  else if (measured.some((c) => c.state === "UNACCEPTABLE")) state = "UNACCEPTABLE";
  else if (measured.some((c) => c.state === "WARNING")) state = "WARNING";
  else state = "ACCEPTABLE";
  return { pageId, state, checks };
}

/** UNACCEPTABLE blocks submit until retake or explicit person override (modes decide); WARNING lets the person continue. */
export const blocksSubmit = (r: QualityReport) => r.state === "UNACCEPTABLE";
