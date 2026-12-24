import { MODE_POLICIES, type CaptureMode } from "../modes";
import { combineQuality, type QualityCheck, type QualityCheckId, type QualityReport, type QualityState } from "../quality";
import { isMimeAllowed } from "../runtime/mime";
import type { PageMime } from "../types";

/**
 * Quality-validation result model.
 *
 * What this is: a LOCAL, ADVISORY hint to the person ("retake: too blurry"). What it is NOT: it never says a document is authentic, valid,
 * complete, legible to a person or a system, or clinically correct. The scope field is the literal LOCAL_HINT_ONLY and the server scan stays the authority.
 * No threshold is invented here: numeric thresholds come from the DC-06 benchmark and are injected. Without a threshold or a measurement the check is
 * UNSUPPORTED (not measured), never silently ACCEPTABLE.
 */
export const QUALITY_HINT_CODES = [
  "STEADY_CAMERA", "REDUCE_GLARE", "MORE_LIGHT", "MOVE_CLOSER", "SHOW_ALL_EDGES", "ALIGN_STRAIGHT", "PAGE_LOOKS_BLANK", "FILE_TOO_LARGE", "USE_SUPPORTED_FILE_TYPE", "QUALITY_NOT_MEASURED",
] as const;
export type QualityHintCode = (typeof QUALITY_HINT_CODES)[number];

const HINT_FOR_CHECK: Readonly<Record<QualityCheckId, QualityHintCode>> = {
  BLUR: "STEADY_CAMERA", GLARE: "REDUCE_GLARE", LOW_LIGHT: "MORE_LIGHT", LOW_RESOLUTION: "MOVE_CLOSER", CROPPED_EDGES: "SHOW_ALL_EDGES", SKEW: "ALIGN_STRAIGHT",
  BLANK_PAGE: "PAGE_LOOKS_BLANK", FILE_TOO_LARGE: "FILE_TOO_LARGE", MIME_NOT_ALLOWED: "USE_SUPPORTED_FILE_TYPE",
};

/** Raw numbers an adapter or a measuring module supplies. All optional: whatever is absent is reported as not measured. */
export interface QualityMeasurements {
  /** 0..1, higher is sharper */ readonly blurScore?: number;
  /** 0..1, share of saturated pixels */ readonly glareRatio?: number;
  /** 0..255 */ readonly meanLuma?: number;
  readonly shortSidePx?: number;
  /** 0..1, share of the document boundary visible inside the frame */ readonly edgeClearance?: number;
  /** degrees, sign ignored */ readonly skewDegrees?: number;
  /** 0..1, share of dark pixels */ readonly inkRatio?: number;
}
export interface MetricThreshold { readonly warn: number; readonly fail: number; readonly direction: "LOWER_IS_WORSE" | "HIGHER_IS_WORSE" }
export type MeasuredCheckId = "BLUR" | "GLARE" | "LOW_LIGHT" | "LOW_RESOLUTION" | "CROPPED_EDGES" | "SKEW" | "BLANK_PAGE";
export type QualityThresholds = Partial<Record<MeasuredCheckId, MetricThreshold>>;
export interface QualityLimits { readonly maxBytes: number; /** share of maxBytes above which a warning shows. Default 0.8 */ readonly warnRatio?: number }

const MEASUREMENT_FOR: Readonly<Record<MeasuredCheckId, (m: QualityMeasurements) => number | undefined>> = {
  BLUR: (m) => m.blurScore, GLARE: (m) => m.glareRatio, LOW_LIGHT: (m) => m.meanLuma, LOW_RESOLUTION: (m) => m.shortSidePx,
  CROPPED_EDGES: (m) => m.edgeClearance, SKEW: (m) => (m.skewDegrees === undefined ? undefined : Math.abs(m.skewDegrees)), BLANK_PAGE: (m) => m.inkRatio,
};

function judge(id: MeasuredCheckId, value: number | undefined, t: MetricThreshold | undefined): QualityCheck {
  if (value === undefined || !Number.isFinite(value) || !t) return { id, state: "UNSUPPORTED" };
  const worse = (limit: number) => (t.direction === "LOWER_IS_WORSE" ? value < limit : value > limit);
  const state: QualityState = worse(t.fail) ? "UNACCEPTABLE" : worse(t.warn) ? "WARNING" : "ACCEPTABLE";
  return { id, state, measured: value, threshold: state === "UNACCEPTABLE" ? t.fail : t.warn };
}

export interface QualityAssessment extends QualityReport {
  readonly scope: "LOCAL_HINT_ONLY";
  /** Ordered most severe first, without duplicates. Each maps to the string key `documentCapture.hint.<CODE>`. */
  readonly hints: readonly QualityHintCode[];
}

export interface AssessInput {
  readonly pageId: string;
  readonly mode: CaptureMode;
  readonly mime: PageMime;
  readonly byteSize: number;
  readonly measurements?: QualityMeasurements;
  readonly thresholds?: QualityThresholds;
  readonly limits?: QualityLimits;
}

export function assessPageQuality(i: AssessInput): QualityAssessment {
  const policy = MODE_POLICIES[i.mode];
  const m = i.measurements ?? {};
  const checks: QualityCheck[] = (Object.keys(MEASUREMENT_FOR) as MeasuredCheckId[]).map((id) => {
    const c = judge(id, MEASUREMENT_FOR[id](m), i.thresholds?.[id]);
    // non-document modes: the score may warn but never block
    return !policy.transformsAllowed && c.state === "UNACCEPTABLE" ? { ...c, state: "WARNING" as const } : c;
  });
  checks.push(
    i.limits && i.byteSize > 0
      ? { id: "FILE_TOO_LARGE", state: i.byteSize > i.limits.maxBytes ? "UNACCEPTABLE" : i.byteSize > i.limits.maxBytes * (i.limits.warnRatio ?? 0.8) ? "WARNING" : "ACCEPTABLE", measured: i.byteSize, threshold: i.limits.maxBytes }
      : { id: "FILE_TOO_LARGE", state: "UNSUPPORTED" },
    { id: "MIME_NOT_ALLOWED", state: isMimeAllowed(i.mode, i.mime) ? "ACCEPTABLE" : "UNACCEPTABLE" },
  );
  const report = combineQuality(i.pageId, checks);
  const severity = (s: QualityState) => (s === "UNACCEPTABLE" ? 0 : s === "WARNING" ? 1 : 2);
  const hints: QualityHintCode[] = [];
  for (const c of [...checks].sort((a, b) => severity(a.state) - severity(b.state))) {
    if (c.state !== "UNACCEPTABLE" && c.state !== "WARNING") continue;
    const h = HINT_FOR_CHECK[c.id];
    if (!hints.includes(h)) hints.push(h);
  }
  if (report.state === "UNSUPPORTED") hints.push("QUALITY_NOT_MEASURED");
  return { ...report, scope: "LOCAL_HINT_ONLY", hints };
}

export const hintStringKey = (c: QualityHintCode) => `documentCapture.hint.${c}` as const;
