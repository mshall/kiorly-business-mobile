import { PrintError, type PrintErrorCode } from "../errors";
import type { LogValue, PrintLogger, PrinterPort, PrintRequest, TransactionPort } from "../job/types";
import type { QrMatrixPort } from "../pdf/builder";
export { createSyntheticArabicFont } from "./synthetic-font";

/** What the fake printer does on its Nth call: "ok", a failing code, or "lost-ack" (paper comes out, but the caller sees TIMEOUT). The last step repeats. */
export type FakePrinterStep = "ok" | PrintErrorCode | "lost-ack";

export interface FakePrinter extends PrinterPort {
  /** Every call, including failed ones. */
  readonly calls: PrintRequest[];
  /** Calls that put paper out (ok and lost-ack). */
  readonly paper: PrintRequest[];
}

export function createFakePrinter(script: FakePrinterStep[] = ["ok"]): FakePrinter {
  const calls: PrintRequest[] = [];
  const paper: PrintRequest[] = [];
  return {
    calls, paper,
    async print(req) {
      calls.push(req);
      const step = script[Math.min(calls.length - 1, script.length - 1)]!;
      if (step === "ok") { paper.push(req); return; }
      if (step === "lost-ack") { paper.push(req); throw new PrintError("TIMEOUT"); }
      throw new PrintError(step);
    },
  };
}

export interface CountingTransaction<D> extends TransactionPort<D> { readonly calls: { idempotencyKey: string }[] }
/** A business transaction that counts how many times it is committed and returns the same result for the same key (like a real idempotent backend). */
export function createCountingTransaction<D>(documentRef: string, data: D): CountingTransaction<D> {
  const calls: { idempotencyKey: string }[] = [];
  return { calls, async commit(req) { calls.push({ idempotencyKey: req.idempotencyKey }); return { documentRef, data }; } };
}

export function createMemoryLogger(): PrintLogger & { readonly events: { name: string; fields: Record<string, LogValue> }[] } {
  const events: { name: string; fields: Record<string, LogValue> }[] = [];
  return { events, event(name, fields) { events.push({ name, fields: { ...fields } }); } };
}

/** A deterministic 25x25 pseudo-QR from the text (not scannable, not an encoder): enough to draw a stable square pattern in tests. Real code supplies a real encoder. */
export const fakeQr: QrMatrixPort = (text) => {
  let h = 0x811c9dc5;
  for (const ch of text) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193) >>> 0; }
  const size = 25;
  return { size, get: (r, c) => ((Math.imul(h ^ (r * 31 + c), 0x9e3779b1) >>> 7) & 1) === 1 || ((r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7)) };
};
