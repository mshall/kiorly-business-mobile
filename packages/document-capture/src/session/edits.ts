import { CaptureError } from "../errors";
import type { CaptureMode } from "../modes";
import { assertOperationAllowed } from "../policy";
import type { PageMime, TempFileRef } from "../types";

/**
 * Non-destructive page edits: a model only. Nothing here touches bytes. The edits are applied at upload preparation by an injected `EditApplier`
 * (a platform image module, not part of this package), and only in document modes. In every other mode `assertOperationAllowed` throws
 * TRANSFORMATION_FORBIDDEN for rotate and crop, so a clinical original can neither be edited nor be queued for editing.
 */
export type QuarterTurns = 0 | 1 | 2 | 3;
export interface Point { readonly x: number; readonly y: number }
/** Four corners in the page's own coordinate space, normalised 0..1, order top-left, top-right, bottom-right, bottom-left. */
export type CropQuad = readonly [Point, Point, Point, Point];
export interface PageEdits { readonly rotation: QuarterTurns; readonly crop?: CropQuad }
export const NO_EDITS: PageEdits = Object.freeze({ rotation: 0 as const });
export const hasEdits = (e: PageEdits): boolean => e.rotation !== 0 || e.crop !== undefined;

const MIN_AREA = 0.04; // a crop smaller than 4 percent of the page is almost certainly an accident

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
function area(q: CropQuad): number { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; s += a.x * b.y - b.x * a.y; } return Math.abs(s) / 2; }

/** A usable crop: four finite points inside the page, convex, consistently ordered, not degenerate. */
export function isValidCrop(q: CropQuad): boolean {
  if (!Array.isArray(q) || q.length !== 4) return false;
  for (const p of q) if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return false;
  const signs = [0, 1, 2, 3].map((i) => Math.sign(cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4])));
  if (signs.some((s) => s === 0) || !signs.every((s) => s === signs[0])) return false;
  return area(q) >= MIN_AREA;
}

export function rotateEdits(mode: CaptureMode, e: PageEdits, turns: number): PageEdits {
  assertOperationAllowed(mode, "ROTATE");
  if (!Number.isInteger(turns)) throw new CaptureError("INTERNAL");
  return { ...e, rotation: ((((e.rotation + turns) % 4) + 4) % 4) as QuarterTurns };
}

/** Passing null clears the crop. A crop implies perspective correction when it is not axis aligned, so both operations are checked. */
export function cropEdits(mode: CaptureMode, e: PageEdits, crop: CropQuad | null): PageEdits {
  assertOperationAllowed(mode, "CROP");
  assertOperationAllowed(mode, "PERSPECTIVE_CORRECT");
  if (crop === null) { const { crop: _drop, ...rest } = e; return rest; }
  if (!isValidCrop(crop)) throw new CaptureError("INTERNAL");
  return { ...e, crop };
}

/** Applies the edits to one stored file and returns the new file. Implemented by a platform image module, never by this package. */
export interface EditApplier {
  apply(input: { readonly requestId: string; readonly file: TempFileRef; readonly mime: PageMime; readonly edits: PageEdits; readonly mode: CaptureMode }): Promise<{ readonly file: TempFileRef; readonly mime: PageMime; readonly byteSize: number }>;
}
