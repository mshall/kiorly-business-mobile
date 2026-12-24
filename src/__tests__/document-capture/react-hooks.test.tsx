import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { planEntries } from "../../../packages/document-capture/src/runtime/capability";
import { useCaptureController, useCaptureSession, useReviewViewModel } from "../../../packages/document-capture/src/react";
import { CaptureSessionController } from "../../../packages/document-capture/src/session/controller";
import type { ReviewVM } from "../../../packages/document-capture/src/session/view-model";
import type { SessionState } from "../../../packages/document-capture/src/session/session";
import { MemoryStore, caps, fakeAdapter, okPages, request, syntheticJpeg } from "./runtime-fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function build() {
  const store = new MemoryStore(); const fa = fakeAdapter(store); const c = caps();
  const make = () => new CaptureSessionController({ request: request(), selection: { adapter: fa.adapter, capabilities: c, plan: planEntries("DOCUMENT_SCAN", c) }, store });
  return { store, fa, make };
}

describe("React hooks (separate entry point, no react-native import)", () => {
  it("re-renders on session changes and exposes the review view model in the requested locale", async () => {
    const { store, fa, make } = build();
    let ctl!: CaptureSessionController; const seen: { s: SessionState; vm: ReviewVM }[] = [];
    function Probe() { ctl = useCaptureController(make); const s = useCaptureSession(ctl); const vm = useReviewViewModel(ctl, "ar"); seen.push({ s, vm }); return null; }
    let r!: ReactTestRenderer;
    act(() => { r = create(<Probe />); });
    expect(seen.at(-1)?.s.phase).toBe("IDLE");
    fa.queue.scan.push(okPages(store, [syntheticJpeg(), syntheticJpeg()]));
    await act(async () => { await ctl.capture(); });
    const last = seen.at(-1)!;
    expect(last.s.pages).toHaveLength(2); expect(last.vm.direction).toBe("rtl"); expect(last.vm.pages).toHaveLength(2); expect(last.vm.canConfirm).toBe(true);
    expect(last.vm.pageCountAnnouncement).toContain("2");
    act(() => r.unmount());
  });
  it("creates the controller once per mounted screen and deletes every temp file on unmount (screen close)", async () => {
    const { store, fa, make } = build(); const made = jest.fn(make);
    let ctl!: CaptureSessionController;
    function Probe() { ctl = useCaptureController(made); useCaptureSession(ctl); return null; }
    let r!: ReactTestRenderer;
    act(() => { r = create(<Probe />); });
    act(() => { r.update(<Probe />); });
    expect(made).toHaveBeenCalledTimes(1);
    fa.queue.scan.push(okPages(store, [syntheticJpeg()]));
    await act(async () => { await ctl.capture(); });
    expect(store.count).toBe(1);
    await act(async () => { r.unmount(); await new Promise((res) => setTimeout(res, 0)); });
    expect(store.count).toBe(0); expect(ctl.getState().phase).toBe("CANCELLED");
  });
  it("survives React StrictMode (cleanup on a live screen): the screen gets a fresh working controller and nothing leaks", async () => {
    const { store, fa, make } = build();
    let ctl!: CaptureSessionController; const all: CaptureSessionController[] = [];
    function Probe() { ctl = useCaptureController(make); if (!all.includes(ctl)) all.push(ctl); useCaptureSession(ctl); return null; }
    let r!: ReactTestRenderer;
    await act(async () => { r = create(<React.StrictMode><Probe /></React.StrictMode>); });
    expect(ctl.isDisposed).toBe(false);
    fa.queue.scan.push(okPages(store, [syntheticJpeg()]));
    await act(async () => { await ctl.capture(); });
    expect(ctl.getState().phase).toBe("REVIEW");
    await act(async () => { r.unmount(); await new Promise((res) => setTimeout(res, 0)); });
    expect(all.every((c) => c.isDisposed)).toBe(true); expect(store.count).toBe(0);
  });
  it("does not capture, load or touch a native module just by mounting", () => {
    const { fa, make } = build();
    function Probe() { const c = useCaptureController(make); useCaptureSession(c); return null; }
    let r!: ReactTestRenderer;
    act(() => { r = create(<Probe />); });
    expect(fa.calls).toEqual([]); act(() => r.unmount());
  });
});
