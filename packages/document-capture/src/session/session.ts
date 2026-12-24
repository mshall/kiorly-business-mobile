import { CaptureError } from "../errors";
import type { CaptureMode } from "../modes";
import type { StructuredError } from "../runtime/errors";
import type { CapturedPage, TempFileRef } from "../types";
import { cropEdits, NO_EDITS, rotateEdits, type CropQuad, type PageEdits } from "./edits";
import type { QualityAssessment } from "./quality-model";

/**
 * Multi-page capture session as a pure state machine: `reduceSession(state, action)` returns the next state and the side effects to run.
 * It never touches a file, a clock or the network, so every rule is unit tested without a device. The controller runs the effects.
 *
 *   IDLE -> CAPTURING -> REVIEW -> PREPARING -> READY -> UPLOADING -> COMPLETED
 *   any non-terminal phase -> CANCELLED (cancel) or FAILED (fatal); COMPLETED, CANCELLED and FAILED delete every temp file.
 *
 * Invalid operations throw a CaptureError and leave the state untouched.
 */
export type SessionPhase = "IDLE" | "CAPTURING" | "REVIEW" | "PREPARING" | "READY" | "UPLOADING" | "COMPLETED" | "CANCELLED" | "FAILED";
export const TERMINAL_PHASES: readonly SessionPhase[] = ["COMPLETED", "CANCELLED", "FAILED"];
export const isTerminal = (p: SessionPhase): boolean => TERMINAL_PHASES.includes(p);

export interface SessionPage {
  readonly pageId: string;
  readonly file: TempFileRef;
  readonly mime: CapturedPage["mime"];
  readonly byteSize: number;
  readonly widthPx?: number;
  readonly heightPx?: number;
  readonly origin: CapturedPage["origin"];
  readonly edits: PageEdits;
  readonly quality?: QualityAssessment;
  /** The person chose to continue with an UNACCEPTABLE page (only where the owner allows it). */
  readonly qualityOverridden?: boolean;
}

export interface SessionOptions {
  /** Whether a person may continue with an UNACCEPTABLE page. Owners decide per flow; default false. */
  readonly allowQualityOverride: boolean;
}
export const DEFAULT_SESSION_OPTIONS: SessionOptions = { allowQualityOverride: false };

export interface SessionState {
  readonly requestId: string;
  readonly mode: CaptureMode;
  readonly maxPages: number;
  readonly phase: SessionPhase;
  readonly pages: readonly SessionPage[];
  /** Set while a retake is in progress: the page that the next captured page replaces. */
  readonly retakePageId?: string;
  /** Last non-fatal or fatal error, as a structured value. Cleared by the next capture attempt. */
  readonly error?: StructuredError;
  readonly options: SessionOptions;
}

export function initialSession(input: { requestId: string; mode: CaptureMode; maxPages: number; options?: Partial<SessionOptions> }): SessionState {
  return { requestId: input.requestId, mode: input.mode, maxPages: Math.max(1, Math.floor(input.maxPages)), phase: "IDLE", pages: [], options: { ...DEFAULT_SESSION_OPTIONS, ...input.options } };
}

export type SessionAction =
  | { readonly type: "BEGIN_CAPTURE" }
  | { readonly type: "BEGIN_RETAKE"; readonly pageId: string }
  | { readonly type: "PAGES_CAPTURED"; readonly pages: readonly CapturedPage[]; readonly assessments?: readonly QualityAssessment[] }
  | { readonly type: "CAPTURE_CANCELLED" }
  | { readonly type: "CAPTURE_FAILED"; readonly error: StructuredError }
  | { readonly type: "DELETE_PAGE"; readonly pageId: string }
  | { readonly type: "REORDER"; readonly pageId: string; readonly toIndex: number }
  | { readonly type: "ROTATE"; readonly pageId: string; readonly turns: number }
  | { readonly type: "SET_CROP"; readonly pageId: string; readonly crop: CropQuad | null }
  | { readonly type: "SET_QUALITY"; readonly assessment: QualityAssessment }
  | { readonly type: "OVERRIDE_QUALITY"; readonly pageId: string }
  | { readonly type: "CONFIRM" }
  | { readonly type: "PREPARED"; readonly supersededFiles: readonly TempFileRef[] }
  | { readonly type: "PREPARE_FAILED"; readonly error: StructuredError; readonly createdFiles: readonly TempFileRef[] }
  | { readonly type: "UPLOAD_STARTED" }
  | { readonly type: "UPLOAD_FAILED"; readonly error: StructuredError }
  | { readonly type: "UPLOAD_DONE" }
  | { readonly type: "CANCEL" }
  | { readonly type: "FAIL"; readonly error: StructuredError };

export type SessionEffect =
  | { readonly type: "DELETE_FILE"; readonly file: TempFileRef }
  /** Delete every temp file of this request (pages, delivery copies, originals) and release the adapter. */
  | { readonly type: "DELETE_ALL" };

export interface Reduction { readonly state: SessionState; readonly effects: readonly SessionEffect[] }

const ALLOWED: Readonly<Record<SessionPhase, readonly SessionAction["type"][]>> = {
  IDLE: ["BEGIN_CAPTURE", "CANCEL", "FAIL"],
  CAPTURING: ["PAGES_CAPTURED", "CAPTURE_CANCELLED", "CAPTURE_FAILED", "CANCEL", "FAIL"],
  REVIEW: ["BEGIN_CAPTURE", "BEGIN_RETAKE", "DELETE_PAGE", "REORDER", "ROTATE", "SET_CROP", "SET_QUALITY", "OVERRIDE_QUALITY", "CONFIRM", "CANCEL", "FAIL"],
  PREPARING: ["PREPARED", "PREPARE_FAILED", "CANCEL", "FAIL"],
  READY: ["UPLOAD_STARTED", "CANCEL", "FAIL"],
  UPLOADING: ["UPLOAD_DONE", "UPLOAD_FAILED", "CANCEL", "FAIL"],
  COMPLETED: [], CANCELLED: [], FAILED: [],
};
export const allowedActions = (p: SessionPhase): readonly SessionAction["type"][] => ALLOWED[p];

const bad = (code: ConstructorParameters<typeof CaptureError>[0] = "INTERNAL") => new CaptureError(code);
const find = (s: SessionState, id: string): number => { const i = s.pages.findIndex((p) => p.pageId === id); if (i < 0) throw bad(); return i; };
const patchPage = (s: SessionState, id: string, fn: (p: SessionPage) => SessionPage): SessionState => { const i = find(s, id); const pages = s.pages.slice(); pages[i] = fn(pages[i]); return { ...s, pages }; };
const toPage = (c: CapturedPage, assess?: QualityAssessment): SessionPage => ({ pageId: c.pageId, file: c.file, mime: c.mime, byteSize: c.byteSize, widthPx: c.widthPx, heightPx: c.heightPx, origin: c.origin, edits: NO_EDITS, ...(assess ? { quality: assess } : {}) });
const withoutError = (s: SessionState): SessionState => { const { error: _e, ...rest } = s; return rest; };

export function reduceSession(state: SessionState, action: SessionAction): Reduction {
  // Cancelling something already finished is a no-op, so screen close and an explicit cancel can both run.
  if (isTerminal(state.phase) && (action.type === "CANCEL" || action.type === "FAIL")) return { state, effects: [] };
  if (!ALLOWED[state.phase].includes(action.type)) throw bad();
  const none: readonly SessionEffect[] = [];

  switch (action.type) {
    case "BEGIN_CAPTURE": {
      if (state.phase === "REVIEW" && state.pages.length >= state.maxPages) throw bad("PAGE_LIMIT_EXCEEDED");
      return { state: { ...withoutError(state), phase: "CAPTURING", retakePageId: undefined }, effects: none };
    }
    case "BEGIN_RETAKE": {
      find(state, action.pageId);
      return { state: { ...withoutError(state), phase: "CAPTURING", retakePageId: action.pageId }, effects: none };
    }
    case "PAGES_CAPTURED": {
      const incoming = action.pages;
      if (incoming.length === 0) throw bad();
      const assess = (c: CapturedPage) => action.assessments?.find((a) => a.pageId === c.pageId);
      if (state.retakePageId) {
        if (incoming.length !== 1) throw bad("PAGE_LIMIT_EXCEEDED");
        const i = find(state, state.retakePageId);
        const pages = state.pages.slice(); const old = pages[i];
        pages[i] = toPage(incoming[0], assess(incoming[0]));
        // the replaced page's temp file is discarded as soon as its replacement is accepted
        return { state: { ...state, phase: "REVIEW", pages, retakePageId: undefined }, effects: [{ type: "DELETE_FILE", file: old.file }] };
      }
      if (state.pages.length + incoming.length > state.maxPages) throw bad("PAGE_LIMIT_EXCEEDED");
      return { state: { ...state, phase: "REVIEW", pages: [...state.pages, ...incoming.map((c) => toPage(c, assess(c)))] }, effects: none };
    }
    case "CAPTURE_CANCELLED":
      return { state: { ...state, phase: state.pages.length > 0 ? "REVIEW" : "IDLE", retakePageId: undefined }, effects: none };
    case "CAPTURE_FAILED":
      return { state: { ...state, phase: state.pages.length > 0 ? "REVIEW" : "IDLE", retakePageId: undefined, error: action.error }, effects: none };
    case "DELETE_PAGE": {
      const i = find(state, action.pageId);
      const pages = state.pages.slice(); const [gone] = pages.splice(i, 1);
      return { state: { ...state, pages, phase: pages.length > 0 ? "REVIEW" : "IDLE" }, effects: [{ type: "DELETE_FILE", file: gone.file }] };
    }
    case "REORDER": {
      const from = find(state, action.pageId);
      if (!Number.isInteger(action.toIndex) || action.toIndex < 0 || action.toIndex >= state.pages.length) throw bad();
      const pages = state.pages.slice(); const [p] = pages.splice(from, 1); pages.splice(action.toIndex, 0, p);
      return { state: { ...state, pages }, effects: none };
    }
    case "ROTATE": return { state: patchPage(state, action.pageId, (p) => ({ ...p, edits: rotateEdits(state.mode, p.edits, action.turns) })), effects: none };
    case "SET_CROP": return { state: patchPage(state, action.pageId, (p) => ({ ...p, edits: cropEdits(state.mode, p.edits, action.crop) })), effects: none };
    case "SET_QUALITY": return { state: patchPage(state, action.assessment.pageId, (p) => ({ ...p, quality: action.assessment, qualityOverridden: false })), effects: none };
    case "OVERRIDE_QUALITY": {
      if (!state.options.allowQualityOverride) throw bad("QUALITY_UNACCEPTABLE");
      return { state: patchPage(state, action.pageId, (p) => (p.quality?.state === "UNACCEPTABLE" ? { ...p, qualityOverridden: true } : p)), effects: none };
    }
    case "CONFIRM": {
      if (state.pages.length === 0) throw bad();
      if (state.pages.some((p) => p.quality?.state === "UNACCEPTABLE" && !p.qualityOverridden)) throw bad("QUALITY_UNACCEPTABLE");
      return { state: { ...withoutError(state), phase: "PREPARING" }, effects: none };
    }
    case "PREPARED": return { state: { ...state, phase: "READY" }, effects: action.supersededFiles.map((file) => ({ type: "DELETE_FILE" as const, file })) };
    case "PREPARE_FAILED": return { state: { ...state, phase: "REVIEW", error: action.error }, effects: action.createdFiles.map((file) => ({ type: "DELETE_FILE" as const, file })) };
    case "UPLOAD_STARTED": return { state: { ...withoutError(state), phase: "UPLOADING" }, effects: none };
    case "UPLOAD_FAILED": return action.error.retryable
      ? { state: { ...state, phase: "READY", error: action.error }, effects: none }
      : { state: { ...state, phase: "FAILED", error: action.error }, effects: [{ type: "DELETE_ALL" }] };
    case "UPLOAD_DONE": return { state: { ...withoutError(state), phase: "COMPLETED" }, effects: [{ type: "DELETE_ALL" }] };
    case "CANCEL": return { state: { ...state, phase: "CANCELLED", retakePageId: undefined }, effects: [{ type: "DELETE_ALL" }] };
    case "FAIL": return { state: { ...state, phase: "FAILED", retakePageId: undefined, error: action.error }, effects: [{ type: "DELETE_ALL" }] };
  }
}

/** True when a page's quality blocks submit (UNACCEPTABLE and not overridden). */
export const pageBlocksSubmit = (p: SessionPage): boolean => p.quality?.state === "UNACCEPTABLE" && !p.qualityOverridden;
export const canConfirm = (s: SessionState): boolean => s.phase === "REVIEW" && s.pages.length > 0 && !s.pages.some(pageBlocksSubmit);
export const canAddPage = (s: SessionState): boolean => (s.phase === "REVIEW" || s.phase === "IDLE") && s.pages.length < s.maxPages;
