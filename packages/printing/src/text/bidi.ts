// Arabic shaping (presentation forms B) and a simplified bidi reorder, consolidated from Clinic bilingual-pdf.ts (copied unchanged in backend-components).
// Behaviour is identical for ASCII digits and all letters; the one deliberate divergence is Arabic-Indic digit handling (see isDigitCp).
type PdfDirection = "ltr" | "rtl";

// --- Arabic shaping (presentation forms B) --------------------------------------------------

type JoinType = "U" | "R" | "D";

/** base letter → [isolated presentation form, joining type]; final = +1, initial = +2, medial = +3. */
const ARABIC_FORMS: Record<number, [number, JoinType]> = {
  0x0621: [0xfe80, "U"], 0x0622: [0xfe81, "R"], 0x0623: [0xfe83, "R"], 0x0624: [0xfe85, "R"],
  0x0625: [0xfe87, "R"], 0x0626: [0xfe89, "D"], 0x0627: [0xfe8d, "R"], 0x0628: [0xfe8f, "D"],
  0x0629: [0xfe93, "R"], 0x062a: [0xfe95, "D"], 0x062b: [0xfe99, "D"], 0x062c: [0xfe9d, "D"],
  0x062d: [0xfea1, "D"], 0x062e: [0xfea5, "D"], 0x062f: [0xfea9, "R"], 0x0630: [0xfeab, "R"],
  0x0631: [0xfead, "R"], 0x0632: [0xfeaf, "R"], 0x0633: [0xfeb1, "D"], 0x0634: [0xfeb5, "D"],
  0x0635: [0xfeb9, "D"], 0x0636: [0xfebd, "D"], 0x0637: [0xfec1, "D"], 0x0638: [0xfec5, "D"],
  0x0639: [0xfec9, "D"], 0x063a: [0xfecd, "D"], 0x0641: [0xfed1, "D"], 0x0642: [0xfed5, "D"],
  0x0643: [0xfed9, "D"], 0x0644: [0xfedd, "D"], 0x0645: [0xfee1, "D"], 0x0646: [0xfee5, "D"],
  0x0647: [0xfee9, "D"], 0x0648: [0xfeed, "R"], 0x0649: [0xfeef, "R"], 0x064a: [0xfef1, "D"],
};

/** lam + alef variant → isolated lam-alef ligature (final = +1). */
const LAM_ALEF: Record<number, number> = { 0x0622: 0xfef5, 0x0623: 0xfef7, 0x0625: 0xfef9, 0x0627: 0xfefb };

const TATWEEL = 0x0640;

function isTransparent(cp: number): boolean {
  return (cp >= 0x064b && cp <= 0x065f) || cp === 0x0670;
}

function joinType(cp: number | undefined): JoinType | "C" | null {
  if (cp == null) return null;
  if (cp === TATWEEL) return "C";
  return ARABIC_FORMS[cp]?.[1] ?? null;
}

function canJoinNext(cp: number | undefined): boolean {
  const t = joinType(cp);
  return t === "D" || t === "C";
}

function canJoinPrev(cp: number | undefined): boolean {
  const t = joinType(cp);
  return t === "D" || t === "R" || t === "C";
}

/** Shape a logical-order Arabic string into presentation forms (still logical order). */
export function shapeArabic(text: string): string {
  const cps = Array.from(text, (ch) => ch.codePointAt(0)!);
  const out: number[] = [];
  const neighbour = (from: number, step: 1 | -1): number | undefined => {
    for (let j = from + step; j >= 0 && j < cps.length; j += step) {
      if (!isTransparent(cps[j]!)) return cps[j];
    }
    return undefined;
  };

  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i]!;
    const forms = ARABIC_FORMS[cp];
    if (!forms) {
      out.push(cp);
      continue;
    }
    const prev = neighbour(i, -1);
    const joinsPrev = canJoinNext(prev);

    if (cp === 0x0644) {
      const nextIdx = cps.findIndex((c, j) => j > i && !isTransparent(c));
      const next = nextIdx >= 0 ? cps[nextIdx] : undefined;
      if (next != null && LAM_ALEF[next] != null) {
        out.push(LAM_ALEF[next]! + (joinsPrev ? 1 : 0));
        for (let j = i + 1; j < nextIdx; j++) out.push(cps[j]!);
        i = nextIdx;
        continue;
      }
    }

    const [iso, type] = forms;
    const joinsNext = type === "D" && canJoinPrev(neighbour(i, 1));
    const prevOk = type !== "U" && joinsPrev;
    if (prevOk && joinsNext) out.push(iso + 3);
    else if (prevOk) out.push(iso + 1);
    else if (joinsNext) out.push(iso + 2);
    else out.push(iso);
  }
  return String.fromCodePoint(...out);
}

// --- Bidi (simplified, sufficient for labels + numbers) -------------------------------------

export function isArabicScript(cp: number): boolean {
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  );
}

/** ASCII, Arabic-Indic (U+0660..0669) and Extended Arabic-Indic (U+06F0..06F9) digits. */
export function isDigitCp(cp: number): boolean {
  return (cp >= 0x30 && cp <= 0x39) || (cp >= 0x0660 && cp <= 0x0669) || (cp >= 0x06f0 && cp <= 0x06f9);
}

function isStrongLtr(cp: number): boolean {
  return isDigitCp(cp) || (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f);
}

const MIRROR: Record<string, string> = {
  "(": ")", ")": "(", "[": "]", "]": "[", "<": ">", ">": "<",
  // French/Spanish guillemets are Bidi_Mirrored: inside a right-to-left run they swap.
  "\u00ab": "\u00bb", "\u00bb": "\u00ab", "\u2039": "\u203a", "\u203a": "\u2039",
};

/** Logical → visual order for one line. */
export function toVisualOrder(text: string, direction: PdfDirection): string {
  const chars = Array.from(shapeArabic(text));
  const n = chars.length;
  const strong: ("L" | "R" | null)[] = chars.map((ch) => {
    const cp = ch.codePointAt(0)!;
    // Divergence from the Clinic copy (documented in CHANGELOG): digits, including Arabic-Indic ones, are checked FIRST so a number keeps its
    // internal order inside Arabic text; the Clinic copy classed U+0660..0669 as strong R and would print them reversed.
    if (isDigitCp(cp)) return "L";
    if (isArabicScript(cp)) return "R";
    if (isStrongLtr(cp)) return "L";
    return null;
  });
  // Explicit direction controls: LRM/RLM/ALM are zero-width strong characters; LRI/RLI/FSI ... PDI isolate their
  // content so identifiers and names keep their internal order (the controls themselves are never drawn).
  const isolateStack: ("L" | "R")[] = [];
  for (let i = 0; i < n; i++) {
    const cp = chars[i]!.codePointAt(0)!;
    if (cp === 0x200e) strong[i] = "L";
    else if (cp === 0x200f || cp === 0x061c) strong[i] = "R";
    else if (cp === 0x2066 || cp === 0x2067 || cp === 0x2068) {
      let dir: "L" | "R" = cp === 0x2067 ? "R" : "L";
      if (cp === 0x2068) {
        dir = "L";
        for (let j = i + 1; j < n && chars[j]!.codePointAt(0) !== 0x2069; j++) {
          if (strong[j]) { dir = strong[j]!; break; }
        }
      }
      isolateStack.push(dir);
      strong[i] = dir;
    } else if (cp === 0x2069) {
      isolateStack.pop();
    } else if (isolateStack.length > 0 && !strong[i]) {
      strong[i] = isolateStack[isolateStack.length - 1]!;
    }
  }
  const isDigit = (i: number) => i >= 0 && i < n && isDigitCp(chars[i]!.codePointAt(0)!);
  for (let i = 0; i < n; i++) {
    const ch = chars[i]!;
    if ((ch === "%" || ch === "\u066A") && isDigit(i - 1)) strong[i] = "L";
    else if (/[.,:/\u066B\u066C]/.test(ch) && isDigit(i - 1) && isDigit(i + 1)) strong[i] = "L";
    else if (ch === "-" && isDigit(i + 1) && !isDigit(i - 1)) strong[i] = "L";
  }
  const base: "L" | "R" = direction === "rtl" ? "R" : "L";
  const resolved: ("L" | "R")[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (strong[i]) {
      resolved[i] = strong[i]!;
      continue;
    }
    let before: "L" | "R" = base;
    for (let j = i - 1; j >= 0; j--) if (strong[j]) { before = strong[j]!; break; }
    let after: "L" | "R" = base;
    for (let j = i + 1; j < n; j++) if (strong[j]) { after = strong[j]!; break; }
    resolved[i] = before === after ? before : base;
  }

  type Run = { dir: "L" | "R"; chars: string[] };
  const runs: Run[] = [];
  for (let i = 0; i < n; i++) {
    const last = runs[runs.length - 1];
    if (last && last.dir === resolved[i]) last.chars.push(chars[i]!);
    else runs.push({ dir: resolved[i]!, chars: [chars[i]!] });
  }
  const renderRun = (run: Run): string =>
    run.dir === "R" ? run.chars.slice().reverse().map((c) => MIRROR[c] ?? c).join("") : run.chars.join("");

  if (base === "R") return runs.slice().reverse().map(renderRun).join("");
  return runs.map(renderRun).join("");
}

