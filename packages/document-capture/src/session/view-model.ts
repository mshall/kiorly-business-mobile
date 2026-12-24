import { isRtl } from "../i18n";
import { CAPTURE_STRINGS } from "../strings";
import type { CaptureLocale } from "../types";
import { HINT_STRINGS, PAGE_COUNT_STRINGS } from "./hint-strings";
import { canAddPage, canConfirm, type SessionState } from "./session";
import type { QualityState } from "../quality";

/**
 * Render-agnostic view model for the review screen. A UI (React Native or web) maps it to views; every accessibility rule of the contract is encoded
 * here so it cannot be forgotten per screen: an accessible label on every item, quality as text plus a glyph token (never colour only), the page count
 * announcement, a 44 pt minimum touch target, and the layout direction (the document image itself is never mirrored).
 */
export const MIN_TOUCH_TARGET_PT = 44;
export type QualityGlyph = "check" | "warning" | "error" | "unknown";
const GLYPH: Readonly<Record<QualityState, QualityGlyph>> = { ACCEPTABLE: "check", WARNING: "warning", UNACCEPTABLE: "error", UNSUPPORTED: "unknown" };

export function format(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => (k in vars ? String(vars[k]) : ""));
}

export interface ReviewPageVM {
  readonly pageId: string;
  readonly position: number;
  readonly accessibleLabel: string;
  readonly qualityState?: QualityState;
  readonly qualityGlyph: QualityGlyph;
  readonly qualityLabel: string;
  readonly hints: readonly string[];
  readonly blocksSubmit: boolean;
  readonly rotation: number;
  readonly hasCrop: boolean;
}
export interface ReviewVM {
  readonly direction: "rtl" | "ltr";
  readonly minTouchTargetPt: number;
  readonly pageCountAnnouncement: string;
  readonly pages: readonly ReviewPageVM[];
  readonly canAddPage: boolean;
  readonly canConfirm: boolean;
  readonly labels: { readonly addPage: string; readonly retake: string; readonly removePage: string; readonly done: string; readonly cancel: string };
}

export function buildReviewViewModel(s: SessionState, locale: CaptureLocale, editsAvailable = false): ReviewVM {
  const t = CAPTURE_STRINGS[locale];
  const total = s.pages.length;
  return {
    direction: isRtl(locale) ? "rtl" : "ltr",
    minTouchTargetPt: MIN_TOUCH_TARGET_PT,
    pageCountAnnouncement: format(PAGE_COUNT_STRINGS[locale], { count: total }),
    canAddPage: canAddPage(s),
    canConfirm: canConfirm(s),
    labels: { addPage: t["documentCapture.addPage"], retake: t["documentCapture.retake"], removePage: t["documentCapture.removePage"], done: t["documentCapture.done"], cancel: t["documentCapture.cancel"] },
    pages: s.pages.map((p, i) => {
      const state: QualityState = p.quality?.state ?? "UNSUPPORTED";
      const qualityLabel = t[`documentCapture.quality.${state}`];
      const pageText = format(t["documentCapture.pageOf"], { current: i + 1, total });
      return {
        pageId: p.pageId, position: i + 1,
        accessibleLabel: `${pageText}. ${qualityLabel}`,
        qualityState: p.quality?.state, qualityGlyph: GLYPH[state], qualityLabel,
        hints: (p.quality?.hints ?? []).map((h) => HINT_STRINGS[locale][h]),
        blocksSubmit: p.quality?.state === "UNACCEPTABLE" && !p.qualityOverridden,
        rotation: editsAvailable ? p.edits.rotation * 90 : 0, hasCrop: editsAvailable && p.edits.crop !== undefined,
      };
    }),
  };
}
