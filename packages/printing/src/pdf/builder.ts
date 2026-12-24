import { PrintError } from "../errors";
import { bytesToLatin1, concatBytes, latin1 } from "../bytes";
import { helveticaAdvance, isInvisibleFormatControl, winAnsiPdfLiteral } from "../text/latin";
import { isArabicScript, toVisualOrder } from "../text/bidi";
import { glyphAdvance1000, parseTrueType, type ArabicFont } from "../text/truetype";

// Consolidated from Clinic apps/api/src/billing-platform/bilingual-pdf.ts (copied unchanged in backend-components). Layout, shaping and PDF structure are the same;
// what changed: bytes are Uint8Array (no Buffer), the Arabic font, the deflate function and the QR encoder are PORTS (no fs, zlib or qrcode import),
// page formats are data (A4, 80 mm, 58 mm, label sizes), and an Arabic string with no font now throws FONT_MISSING instead of printing blank.

const ARABIC_FONT_NAME = "NotoNaskhArabic-Regular";

export type PdfDirection = "ltr" | "rtl";

export type PdfRow =
  | { kind: "text"; text: string; size?: number; bold?: boolean }
  | { kind: "pair"; label: string; value: string; size?: number; bold?: boolean }
  | { kind: "columns"; cells: string[]; widths: number[]; size?: number; bold?: boolean }
  | { kind: "rule" }
  | { kind: "gap"; height?: number }
  | { kind: "qr"; text: string; size?: number };

export type PdfSection = { direction: PdfDirection; rows: PdfRow[] };

/** QR matrix port: the shape of `qrcode`'s `QRCode.create(text).modules` (size plus get(row, col)). The encoder itself stays outside this package. */
export type QrMatrixPort = (text: string) => { size: number; get(row: number, col: number): number | boolean };

export type PdfPorts = {
  /** Bytes of an Arabic TrueType font (Noto Naskh Arabic in the Clinic). Never bundled here. */
  arabicFont?: Uint8Array | null;
  /** Zlib deflate for the embedded font. Omitted: the font stream is stored uncompressed (valid, larger). `@kiorly/printing/node` supplies one. */
  deflate?: (data: Uint8Array) => Uint8Array;
  qr?: QrMatrixPort;
};

type PageGeometry = { width: number; height: number; margin: number };
/** height null = grow to fit the content on one strip (thermal rolls and labels). */
export type PdfPageSpec = { widthPt: number; heightPt: number | null; marginPt: number };

const A4: PdfPageSpec = { widthPt: 595.28, heightPt: 841.89, marginPt: 48 };
export const PDF_PAGE_SPECS = {
  A4,
  THERMAL_80: { widthPt: 226.77, heightPt: null, marginPt: 10 },
  /** 58 mm roll, 48 mm printable: 164.41 pt wide with 5 mm side margins. */
  THERMAL_58: { widthPt: 164.41, heightPt: null, marginPt: 14.17 },
} as const satisfies Record<string, PdfPageSpec>;
export type PdfPageFormat = keyof typeof PDF_PAGE_SPECS;

export const mmToPt = (mm: number): number => Math.round(((mm * 72) / 25.4) * 100) / 100;

export type BuildPdfOptions = { format?: PdfPageFormat | PdfPageSpec; allowMissingArabicFont?: boolean };

// --- Text measurement + encoding ------------------------------------------------------------

function helveticaWidth(cp: number, bold: boolean): number {
  const w = helveticaAdvance(cp);
  return bold ? Math.round(w * 1.06) : w;
}

/** Width in points of Latin text drawn in Helvetica (exported for width and overflow checks). */
export function measureLatinText(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (!isInvisibleFormatControl(cp)) w += helveticaWidth(cp, bold);
  }
  return (w * size) / 1000;
}

type Segment = { font: "latin" | "arabic"; cps: number[]; width: number };

class TextShaper {
  readonly usedGlyphs = new Set<number>();

  constructor(private readonly font: ArabicFont | null) {}

  private usesArabicFont(cp: number): boolean {
    return this.font != null && isArabicScript(cp) && this.font.cmap.has(cp);
  }

  /** Visual-order segments for one line. */
  segments(text: string, direction: PdfDirection, size: number, bold: boolean): Segment[] {
    const visual = Array.from(toVisualOrder(text, direction), (c) => c.codePointAt(0)!);
    const segs: Segment[] = [];
    for (const cp of visual) {
      if (isInvisibleFormatControl(cp)) continue;
      const kind: Segment["font"] = this.usesArabicFont(cp) ? "arabic" : "latin";
      if (kind === "latin" && isArabicScript(cp)) continue;
      const w =
        kind === "arabic" ? glyphAdvance1000(this.font!, this.font!.cmap.get(cp)!) : helveticaWidth(cp, bold);
      const last = segs[segs.length - 1];
      const width = (w * size) / 1000;
      if (last && last.font === kind) {
        last.cps.push(cp);
        last.width += width;
      } else {
        segs.push({ font: kind, cps: [cp], width });
      }
    }
    return segs;
  }

  measure(text: string, size: number, bold: boolean): number {
    return this.segments(text, "ltr", size, bold).reduce((s, seg) => s + seg.width, 0);
  }

  draw(segs: Segment[], x: number, y: number, size: number, bold: boolean): string {
    const ops: string[] = [];
    let cursor = x;
    for (const seg of segs) {
      if (seg.font === "arabic") {
        const hex = seg.cps
          .map((cp) => {
            const glyph = this.font!.cmap.get(cp)!;
            this.usedGlyphs.add(glyph);
            return glyph.toString(16).padStart(4, "0");
          })
          .join("");
        ops.push(`BT /F2 ${size} Tf ${cursor.toFixed(2)} ${y.toFixed(2)} Td <${hex}> Tj ET`);
      } else {
        ops.push(`BT /${bold ? "F3" : "F1"} ${size} Tf ${cursor.toFixed(2)} ${y.toFixed(2)} Td ${winAnsiPdfLiteral(seg.cps)} Tj ET`);
      }
      cursor += seg.width;
    }
    return ops.join("\n");
  }

  wrap(text: string, maxWidth: number, size: number, bold: boolean): string[] {
    // Break only at ordinary spaces: NBSP and the French narrow NBSP (U+202F) keep "word :" and "« x »" together.
    const words = text.split(/[ \t\r\n\f\v]+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    const push = (word: string) => {
      const candidate = current ? `${current} ${word}` : word;
      if (current && this.measure(candidate, size, bold) > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    };
    for (const word of words) {
      if (this.measure(word, size, bold) <= maxWidth) {
        push(word);
        continue;
      }
      // A single token wider than the line (long identifier, long compound word): hard-split it.
      if (current) lines.push(current);
      current = "";
      for (const ch of Array.from(word)) {
        if (current && this.measure(current + ch, size, bold) > maxWidth) {
          lines.push(current);
          current = ch;
        } else {
          current += ch;
        }
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  }
}


/** QR code as filled squares (bottom-left at x,y). */
function qrOps(qr: QrMatrixPort, text: string, x: number, y: number, side: number): string {
  const modules = qr(text);
  const n = modules.size;
  const cell = side / n;
  const rects: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!modules.get(r, c)) continue;
      rects.push(`${(x + c * cell).toFixed(2)} ${(y + (n - 1 - r) * cell).toFixed(2)} ${cell.toFixed(2)} ${cell.toFixed(2)} re`);
    }
  }
  return `q 0 g ${rects.join(" ")} f Q`;
}

type PageStream = { stream: string; width: number; height: number };

function hasArabic(sections: readonly PdfSection[]): boolean {
  for (const s of sections) for (const r of s.rows) {
    const texts = r.kind === "text" ? [r.text] : r.kind === "pair" ? [r.label, r.value] : r.kind === "columns" ? r.cells : [];
    for (const t of texts) for (const ch of t) if (isArabicScript(ch.codePointAt(0)!)) return true;
  }
  return false;
}

export interface PdfRenderer {
  build(sections: PdfSection[], options?: BuildPdfOptions): Uint8Array;
}

/** Create a renderer bound to its ports. The font is parsed once. */
export function createPdfRenderer(ports: PdfPorts = {}): PdfRenderer {
  const font: ArabicFont | null = ports.arabicFont ? parseTrueType(ports.arabicFont) : null;
  return {
    build(sections, options = {}) {
      if (!font && !options.allowMissingArabicFont && hasArabic(sections)) throw new PrintError("FONT_MISSING");
      const spec: PdfPageSpec = typeof options.format === "object" ? options.format : PDF_PAGE_SPECS[options.format ?? "A4"];
      const shaper = new TextShaper(font);
      const pages: PageStream[] = [];
      for (const section of sections) {
        if (spec.heightPt === null) {
          const probe = layoutSection(section, { width: spec.widthPt, height: 1_000_000, margin: spec.marginPt }, shaper, ports.qr);
          const height = Math.max(120, Math.ceil(1_000_000 - probe.lowestY + spec.marginPt));
          pages.push(...layoutSection(section, { width: spec.widthPt, height, margin: spec.marginPt }, shaper, ports.qr).pages);
        } else {
          pages.push(...layoutSection(section, { width: spec.widthPt, height: spec.heightPt, margin: spec.marginPt }, shaper, ports.qr).pages);
        }
      }
      return assemblePdf(pages, font, shaper.usedGlyphs, ports.deflate);
    },
  };
}

function layoutSection(section: PdfSection, g: PageGeometry & { height: number }, shaper: TextShaper, qr: QrMatrixPort | undefined): { pages: PageStream[]; lowestY: number } {
  const PAGE_W = g.width;
  const PAGE_H = g.height;
  const MARGIN = g.margin;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const pages: PageStream[] = [];
  const rtl = section.direction === "rtl";
  let ops: string[] = [];
  let y = PAGE_H - MARGIN;
  let lowestY = y;
  const newPage = () => {
    pages.push({ stream: ops.join("\n"), width: PAGE_W, height: PAGE_H });
    ops = [];
    y = PAGE_H - MARGIN;
  };
  const ensure = (h: number) => {
    if (y - h < MARGIN) newPage();
  };
  const drawAt = (text: string, xStart: number, width: number, align: "start" | "end", size: number, bold: boolean, dy = 0) => {
    const segs = shaper.segments(text, section.direction, size, bold);
    const w = segs.reduce((s, seg) => s + seg.width, 0);
    const alignRight = rtl ? align === "start" : align === "end";
    const x = alignRight ? xStart + width - w : xStart;
    ops.push(shaper.draw(segs, x, y - dy, size, bold));
  };

  for (const row of section.rows) {
    if (row.kind === "gap") {
      y -= row.height ?? 8;
    } else if (row.kind === "rule") {
      ensure(10);
      ops.push(`0.6 w ${MARGIN} ${(y + 4).toFixed(2)} m ${PAGE_W - MARGIN} ${(y + 4).toFixed(2)} l S`);
      y -= 8;
    } else if (row.kind === "qr") {
      const side = Math.min(row.size ?? 100, CONTENT_W);
      ensure(side + 6);
      const x0 = rtl ? PAGE_W - MARGIN - side : MARGIN;
      if (!qr) throw new PrintError("QR_PORT_MISSING");
      ops.push(qrOps(qr, row.text, x0, y - side, side));
      y -= side + 6;
    } else {
      const size = row.size ?? 10;
      const bold = row.bold ?? false;
      const lineH = size * 1.55;
      if (row.kind === "text") {
        for (const line of shaper.wrap(row.text, CONTENT_W, size, bold)) {
          ensure(lineH);
          drawAt(line, MARGIN, CONTENT_W, "start", size, bold);
          y -= lineH;
        }
      } else if (row.kind === "pair") {
        const valueW = shaper.measure(row.value, size, bold);
        const labelW = shaper.measure(row.label, size, bold);
        if (labelW + valueW + 6 <= CONTENT_W) {
          ensure(lineH);
          drawAt(row.label, MARGIN, CONTENT_W, "start", size, bold);
          drawAt(row.value, MARGIN, CONTENT_W, "end", size, bold);
          y -= lineH;
        } else {
          // Long FR/ES labels on a narrow strip: wrap the label beside the value instead of overprinting it.
          const labelMax = Math.max(CONTENT_W * 0.35, CONTENT_W - valueW - 6);
          const labelLines = shaper.wrap(row.label, labelMax, size, bold);
          labelLines.forEach((line, idx) => {
            ensure(lineH);
            drawAt(line, MARGIN, labelMax, "start", size, bold);
            if (idx === 0) drawAt(row.value, MARGIN, CONTENT_W, "end", size, bold);
            y -= lineH;
          });
        }
      } else {
        const total = row.widths.reduce((s, w) => s + w, 0);
        const cellW = (idx: number) => (row.widths[idx]! / total) * CONTENT_W;
        const cellLines = row.cells.map((cell, idx) =>
          shaper.measure(cell, size, bold) > cellW(idx) - 4 ? shaper.wrap(cell, cellW(idx) - 4, size, bold) : [cell],
        );
        const rowLines = Math.max(1, ...cellLines.map((l) => l.length));
        ensure(lineH * rowLines);
        let offset = 0;
        row.cells.forEach((_cell, idx) => {
          const w = cellW(idx);
          const colStart = rtl ? PAGE_W - MARGIN - offset - w : MARGIN + offset;
          cellLines[idx]!.forEach((line, k) => {
            drawAt(line, colStart, w - 4, idx === row.cells.length - 1 ? "end" : "start", size, bold, k * lineH);
          });
          offset += w;
        });
        y -= lineH * rowLines;
      }
    }
    lowestY = Math.min(lowestY, y);
  }
  pages.push({ stream: ops.join("\n"), width: PAGE_W, height: PAGE_H });
  return { pages, lowestY };
}

function assemblePdf(pageStreams: PageStream[], font: ArabicFont | null, usedGlyphs: Set<number>, deflate: PdfPorts["deflate"]): Uint8Array {
  const objects: Uint8Array[] = [];
  const add = (body: Uint8Array | string): number => {
    objects.push(typeof body === "string" ? latin1(body) : body);
    return objects.length;
  };
  const reserve = (): number => add("");
  const set = (id: number, body: Uint8Array | string) => {
    objects[id - 1] = typeof body === "string" ? latin1(body) : body;
  };

  const catalogId = reserve();
  const pagesId = reserve();
  const helveticaId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const helveticaBoldId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

  let arabicFontRef = "";
  if (font && usedGlyphs.size > 0) {
    const stored = deflate ? deflate(font.data) : font.data;
    const filter = deflate ? " /Filter /FlateDecode" : "";
    const fileId = add(concatBytes([latin1(`<< /Length ${stored.length} /Length1 ${font.data.length}${filter} >>\nstream\n`), stored, latin1("\nendstream")]));
    const scale = (v: number) => Math.round((v * 1000) / font.unitsPerEm);
    const descriptorId = add(
      `<< /Type /FontDescriptor /FontName /${ARABIC_FONT_NAME} /Flags 4 /FontBBox [${font.bbox.map(scale).join(" ")}] ` +
        `/ItalicAngle 0 /Ascent ${scale(font.ascent)} /Descent ${scale(font.descent)} /CapHeight ${scale(font.ascent)} ` +
        `/StemV 80 /FontFile2 ${fileId} 0 R >>`,
    );
    const widths = [...usedGlyphs]
      .sort((a, b) => a - b)
      .map((g) => `${g} [${glyphAdvance1000(font, g)}]`)
      .join(" ");
    const cidId = add(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${ARABIC_FONT_NAME} ` +
        `/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
        `/FontDescriptor ${descriptorId} 0 R /CIDToGIDMap /Identity /DW 500 /W [${widths}] >>`,
    );
    const type0Id = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${ARABIC_FONT_NAME} /Encoding /Identity-H /DescendantFonts [${cidId} 0 R] >>`);
    arabicFontRef = ` /F2 ${type0Id} 0 R`;
  }

  const resources = `<< /Font << /F1 ${helveticaId} 0 R /F3 ${helveticaBoldId} 0 R${arabicFontRef} >> >>`;
  const pageIds: number[] = [];
  for (const page of pageStreams) {
    const content = latin1(page.stream);
    const contentId = add(concatBytes([latin1(`<< /Length ${content.length} >>\nstream\n`), content, latin1("\nendstream")]));
    pageIds.push(
      add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Contents ${contentId} 0 R /Resources ${resources} >>`),
    );
  }
  set(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  set(pagesId, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);

  const chunks: Uint8Array[] = [latin1("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
  let length = chunks[0]!.length;
  const offsets: number[] = [];
  objects.forEach((body, idx) => {
    offsets.push(length);
    const chunk = concatBytes([latin1(`${idx + 1} 0 obj\n`), body, latin1("\nendobj\n")]);
    chunks.push(chunk);
    length += chunk.length;
  });
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, "0")} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${length}\n%%EOF`;
  chunks.push(latin1(xref));
  return concatBytes(chunks);
}

/** Extract the MediaBox width from a PDF produced here (for printer profile gates). */
export function pdfMediaBoxWidth(pdf: Uint8Array): number | null {
  const m = bytesToLatin1(pdf).match(/MediaBox \[0 0 ([\d.]+) /);
  return m ? Number(m[1]) : null;
}
