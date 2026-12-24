import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import type { PdfPorts, QrMatrixPort } from "../pdf/builder";

/** Node ports for server-side rendering (API, workers). Not for React Native: import `@kiorly/printing` only there. */
export const nodeDeflate = (data: Uint8Array): Uint8Array => new Uint8Array(deflateSync(data));

export function createNodePdfPorts(opts: { arabicFontPath?: string; qr?: QrMatrixPort } = {}): PdfPorts {
  return {
    arabicFont: opts.arabicFontPath ? new Uint8Array(readFileSync(opts.arabicFontPath)) : null,
    deflate: nodeDeflate,
    ...(opts.qr ? { qr: opts.qr } : {}),
  };
}
