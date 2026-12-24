import { CaptureError } from "../errors";

/**
 * Metadata stripping for DELIVERY copies of paper documents (pure TypeScript, no dependency).
 * Never called for a non-document mode: `prepareUpload` checks `assertOperationAllowed(mode, "METADATA_STRIP")` first, which throws
 * TRANSFORMATION_FORBIDDEN for clinical originals, DICOM, Aesthetics and calibrated inputs.
 *
 * JPEG: keeps pixels, JFIF header (thumbnail removed), ICC colour profile and the EXIF orientation value (rebuilt as a minimal EXIF block holding
 * only the orientation, so a rotated phone photo still displays upright). Removes every other EXIF/XMP/IPTC/maker segment, comments, and data after the end of image.
 * PNG: keeps critical chunks and colour/transparency/density chunks, removes text, EXIF and time chunks.
 * Malformed input throws MIME_NOT_ALLOWED: a file that cannot be parsed is not delivered as an image.
 */
const bad = () => new CaptureError("MIME_NOT_ALLOWED");

function exifOrientation(seg: Uint8Array): number | undefined {
  // seg starts after "Exif\0\0": a TIFF header
  if (seg.length < 14) return undefined;
  const le = seg[0] === 0x49 && seg[1] === 0x49;
  if (!le && !(seg[0] === 0x4d && seg[1] === 0x4d)) return undefined;
  const u16 = (o: number) => (le ? seg[o] | (seg[o + 1] << 8) : (seg[o] << 8) | seg[o + 1]);
  const u32 = (o: number) => (le ? (seg[o] | (seg[o + 1] << 8) | (seg[o + 2] << 16) | (seg[o + 3] << 24)) >>> 0 : ((seg[o] << 24) | (seg[o + 1] << 16) | (seg[o + 2] << 8) | seg[o + 3]) >>> 0);
  if (u16(2) !== 42) return undefined;
  const ifd = u32(4);
  if (ifd + 2 > seg.length) return undefined;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > seg.length) return undefined;
    if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : undefined; }
  }
  return undefined;
}

function orientationSegment(v: number): Uint8Array {
  // marker FFE1, length 0x0022, "Exif\0\0", big-endian TIFF, one IFD entry (tag 0x0112, SHORT, count 1, value), next IFD 0
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, v, 0, 0, 0, 0, 0, 0];
  const len = body.length + 2;
  return Uint8Array.from([0xff, 0xe1, len >> 8, len & 255, ...body]);
}

const ICC = [0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0];
const startsWith = (b: Uint8Array, at: number, sig: readonly number[]) => sig.every((v, i) => b[at + i] === v);

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of parts) { out.set(c, o); o += c.length; }
  return out;
};

export function stripJpegMetadata(input: Uint8Array): Uint8Array {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) throw bad();
  const parts: Uint8Array[] = [Uint8Array.of(0xff, 0xd8)];
  let orientation: number | undefined;
  let i = 2;
  while (i < input.length) {
    if (input[i] !== 0xff) throw bad();
    while (i < input.length && input[i] === 0xff) i++; // fill bytes
    const m = input[i++];
    if (m === undefined) throw bad();
    if (m === 0xd9) { parts.push(Uint8Array.of(0xff, 0xd9)); return withOrientation(parts, orientation); }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { parts.push(Uint8Array.of(0xff, m)); continue; } // standalone markers
    if (i + 2 > input.length) throw bad();
    const len = (input[i] << 8) | input[i + 1];
    if (len < 2 || i + len > input.length) throw bad();
    const seg = input.subarray(i + 2, i + len);
    const whole = input.subarray(i - 2, i + len);
    if (m === 0xe0) {
      // JFIF header kept with the thumbnail dropped; JFXX extension (thumbnail) dropped
      if (startsWith(seg, 0, [0x4a, 0x46, 0x49, 0x46, 0]) && seg.length >= 12) parts.push(Uint8Array.from([0xff, 0xe0, 0, 16, ...seg.subarray(0, 12), 0, 0]));
    } else if (m === 0xe1) {
      if (startsWith(seg, 0, [0x45, 0x78, 0x69, 0x66, 0, 0])) orientation = exifOrientation(seg.subarray(6)) ?? orientation; // read, never copied
    } else if (m === 0xe2) {
      if (startsWith(seg, 0, ICC)) parts.push(whole);
    } else if ((m >= 0xe3 && m <= 0xef) || m === 0xfe) {
      /* dropped: APP3..APP15 (IPTC, XMP extension, maker notes) and comments */
    } else {
      parts.push(whole);
    }
    i += len;
    if (m === 0xda) { // start of scan: entropy-coded data follows until the next real marker
      const start = i;
      while (i < input.length) {
        const n = input[i + 1];
        if (input[i] === 0xff && n !== 0 && !(n >= 0xd0 && n <= 0xd7) && n !== 0xff) break;
        i++;
      }
      parts.push(input.subarray(start, i));
    }
  }
  throw bad(); // no end-of-image marker
}

/** Puts a minimal EXIF block (orientation only) right after SOI/JFIF when the source carried a non-default orientation. */
function withOrientation(parts: Uint8Array[], orientation: number | undefined): Uint8Array {
  if (orientation === undefined || orientation === 1) return concat(parts);
  const at = parts.length > 1 && parts[1][0] === 0xff && parts[1][1] === 0xe0 ? 2 : 1;
  return concat([...parts.slice(0, at), orientationSegment(orientation), ...parts.slice(at)]);
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "pHYs"]);

export function stripPngMetadata(input: Uint8Array): Uint8Array {
  if (input.length < 20 || !startsWith(input, 0, PNG_SIG)) throw bad();
  const chunks: Uint8Array[] = [input.subarray(0, 8)];
  let i = 8; let sawIend = false;
  while (i + 12 <= input.length) {
    const len = ((input[i] << 24) | (input[i + 1] << 16) | (input[i + 2] << 8) | input[i + 3]) >>> 0;
    const type = String.fromCharCode(input[i + 4], input[i + 5], input[i + 6], input[i + 7]);
    const end = i + 12 + len;
    if (end > input.length || !/^[A-Za-z]{4}$/.test(type)) throw bad();
    if (PNG_KEEP.has(type)) chunks.push(input.subarray(i, end));
    i = end;
    if (type === "IEND") { sawIend = true; break; }
  }
  if (!sawIend) throw bad();
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** True when the SDK can strip this type itself. Other types (PDF, HEIC, WebP) are flagged for server-side stripping instead. */
export const canStripInSdk = (mime: string): boolean => mime === "image/jpeg" || mime === "image/png";
export function stripMetadata(mime: "image/jpeg" | "image/png", bytes: Uint8Array): Uint8Array { return mime === "image/jpeg" ? stripJpegMetadata(bytes) : stripPngMetadata(bytes); }
