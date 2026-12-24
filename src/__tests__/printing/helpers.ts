import { createPdfRenderer, type PdfPorts, type QrMatrixPort } from "../../../packages/printing/src";
import { createSyntheticArabicFont } from "../../../packages/printing/src/testing";
import { nodeDeflate } from "../../../packages/printing/src/node";

// `qrcode` is already a dependency of the app (pay QR); the package itself never imports it, the encoder arrives through the QR port.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const QRCode = require("qrcode") as { create(text: string, o: { errorCorrectionLevel: string }): { modules: { size: number; get(r: number, c: number): number } } };
export const realQr: QrMatrixPort = (text) => QRCode.create(text, { errorCorrectionLevel: "M" }).modules;

export const syntheticFont = createSyntheticArabicFont();
export const fullPorts = (): PdfPorts => ({ arabicFont: syntheticFont, deflate: nodeDeflate, qr: realQr });
export const fullRenderer = () => createPdfRenderer(fullPorts());

export const sha256Node = (b: Uint8Array): string => require("crypto").createHash("sha256").update(b).digest("hex");
export const latin1 = (b: Uint8Array): string => Buffer.from(b).toString("latin1");
