import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CaptureSessionController } from "../session/controller";
import type { SessionState } from "../session/session";
import { buildReviewViewModel, type ReviewVM } from "../session/view-model";
import type { CaptureLocale } from "../types";

/**
 * React hooks for the capture session. A separate entry point (`@kiorly/document-capture/react`): the contract package has no dependency on React, and
 * `react` is an optional peer dependency used only when an app imports this entry. No react-native import: rendering stays in the app (or in the planned
 * UI components), driven by the view model, so the hooks work for React Native and for the web alike.
 */

/** Subscribes to the controller. Re-renders only when the session state object changes. */
export function useCaptureSession(controller: CaptureSessionController): SessionState {
  return useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
}

/** Review screen model for the current state and locale (accessible labels, quality text plus glyph, direction, 44 pt target, page count text). */
export function useReviewViewModel(controller: CaptureSessionController, locale: CaptureLocale): ReviewVM {
  const state = useCaptureSession(controller);
  return useMemo(() => buildReviewViewModel(state, locale, controller.editsAvailable), [state, locale, controller]);
}

/**
 * Creates a controller for the lifetime of a screen and disposes it on unmount, which deletes every temp file of the session (the screen-close rule).
 * `create` must not call native modules (the adapter loads lazily on the first capture). If React runs the cleanup on a screen that stays mounted
 * (StrictMode in development), the disposed controller is replaced by a fresh one instead of leaving the screen dead.
 */
export function useCaptureController(create: () => CaptureSessionController): CaptureSessionController {
  const [controller, setController] = useState(create);
  useEffect(() => {
    if (controller.isDisposed) setController(create()); // each effect run owns only the controller it was keyed to
    return () => { void controller.dispose(); };
    // `create` is deliberately not a dependency: it only seeds a new controller after a disposed one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller]);
  return controller;
}
