import type { PickRequest, WebFileLike, WebHost } from "./web-adapter";

/** Minimal structural types of the browser objects used here. They let the module compile without a DOM library and be tested with a fake document. */
export interface InputLike {
  type: string; accept: string; multiple: boolean;
  setAttribute(name: string, value: string): void;
  addEventListener(type: "change" | "cancel", fn: () => void, opts?: { once?: boolean }): void;
  click(): void;
  readonly files: ArrayLike<WebFileLike> | null;
  value: string;
}
export interface DocumentLike { createElement(tag: "input"): InputLike }
export interface UrlLike { createObjectURL(f: WebFileLike): string; revokeObjectURL(u: string): void }
export interface BlobCtorLike { new (parts: unknown[], opts?: { type?: string }): WebFileLike }

export interface DomEnv {
  readonly document: DocumentLike;
  readonly URL: UrlLike;
  readonly Blob: BlobCtorLike;
  /** true on mobile browsers that honour the capture attribute. The integrator decides (for example from a touch and user-agent check); never assumed here. */
  readonly cameraCapture: boolean;
}

/**
 * Real-browser host. A detached `<input type="file">` is clicked and listens for `change` and `cancel`. Browsers that do not fire `cancel` leave the promise
 * pending until the next pick: a known limit of the platform, so callers must not block the UI on it. File names are never read.
 */
export function createDomWebHost(env: DomEnv): WebHost {
  return {
    cameraCapture: env.cameraCapture,
    pickFiles(req: PickRequest, signal?: AbortSignal): Promise<readonly WebFileLike[] | null> {
      return new Promise((resolve) => {
        const input = env.document.createElement("input");
        input.type = "file"; input.multiple = req.multiple;
        if (req.accept) input.accept = req.accept;
        if (req.capture) input.setAttribute("capture", req.capture);
        let done = false;
        const finish = (v: readonly WebFileLike[] | null) => { if (done) return; done = true; resolve(v); };
        input.addEventListener("change", () => { const list = input.files ? Array.from(input.files) : []; input.value = ""; finish(list.length ? list : null); }, { once: true });
        input.addEventListener("cancel", () => finish(null), { once: true });
        signal?.addEventListener("abort", () => finish(null), { once: true });
        input.click();
      });
    },
    createObjectUrl: (f) => env.URL.createObjectURL(f),
    revokeObjectUrl: (u) => env.URL.revokeObjectURL(u),
    makeFile: (bytes, mime) => new env.Blob([bytes], { type: mime }),
  };
}
