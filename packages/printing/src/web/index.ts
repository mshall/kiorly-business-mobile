import { PrintError } from "../errors";
import type { PrinterPort, PrintRequest } from "../job/types";

/** The few browser APIs the web printer touches, injectable so tests (and server rendering) need no DOM. */
export interface WebPrintEnv {
  createBlob(bytes: Uint8Array, mime: string): unknown;
  createObjectURL(blob: unknown): string;
  revokeObjectURL(url: string): void;
  open(url: string, target: string, features: string): { addEventListener(type: "load", cb: () => void): void; print(): void } | null;
  setTimeout(fn: () => void, ms: number): unknown;
}

export function browserEnv(g: any = globalThis): WebPrintEnv {
  return {
    createBlob: (bytes, mime) => new g.Blob([bytes], { type: mime }),
    createObjectURL: (b) => g.URL.createObjectURL(b),
    revokeObjectURL: (u) => g.URL.revokeObjectURL(u),
    open: (u, t, f) => g.open(u, t, f),
    setTimeout: (fn, ms) => g.setTimeout(fn, ms),
  };
}

/**
 * Web adapter, the consolidated form of the Pharmacy and Lab `print.ts` helpers: the PDF goes to a blob URL, opens in a window and asks for the print
 * dialog when it loads (the user can always print by hand). The browser dialog owns copies and the printer choice, so `copies` is not applied here.
 * Text documents are not printable on this adapter (UNSUPPORTED_DOCUMENT). A blocked pop-up is REJECTED, not retryable: it needs a user gesture.
 */
export function createWebPrinter(env: WebPrintEnv = browserEnv(), opts: { autoPrint?: boolean; revokeAfterMs?: number } = {}): PrinterPort {
  return {
    async print(req: PrintRequest) {
      if (req.document.kind !== "pdf") throw new PrintError("UNSUPPORTED_DOCUMENT");
      const url = env.createObjectURL(env.createBlob(req.document.bytes, "application/pdf"));
      const w = env.open(url, "_blank", "noopener,width=420,height=640");
      env.setTimeout(() => env.revokeObjectURL(url), opts.revokeAfterMs ?? 60_000);
      if (!w) throw new PrintError("REJECTED", false);
      if (opts.autoPrint !== false) w.addEventListener("load", () => { try { w.print(); } catch { /* the user can print manually */ } });
    },
  };
}
