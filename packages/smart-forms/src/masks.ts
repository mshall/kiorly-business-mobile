import { SmartFormsError } from "./errors";

export const MAX_MASK_LENGTH = 128;
export const MAX_MASK_INPUT_LENGTH = 1024;

const LETTER_RE = /\p{L}/u;
const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;
const FULLWIDTH_ZERO = 0xff10;

const latinChar = (ch: string): string => {
  const cp = ch.codePointAt(0)!;
  if (cp >= ARABIC_INDIC_ZERO && cp <= ARABIC_INDIC_ZERO + 9) return String(cp - ARABIC_INDIC_ZERO);
  if (cp >= EXTENDED_ARABIC_INDIC_ZERO && cp <= EXTENDED_ARABIC_INDIC_ZERO + 9) return String(cp - EXTENDED_ARABIC_INDIC_ZERO);
  if (cp >= FULLWIDTH_ZERO && cp <= FULLWIDTH_ZERO + 9) return String(cp - FULLWIDTH_ZERO);
  return ch;
};

export function toLatinDigits(input: string): string {
  let out = "";
  for (const ch of input) out += latinChar(ch);
  return out;
}

type Token = { kind: "slot"; slot: "9" | "A" | "*" } | { kind: "literal"; ch: string };

function compileTokens(mask: string): { tokens: Token[]; totalSlots: number; nextSlotFilled: (values: (string | null)[], fromSlot: number) => boolean } {
  if (typeof mask !== "string" || mask.length === 0 || mask.length > MAX_MASK_LENGTH || /[\u0000-\u001f\u007f]/.test(mask)) {
    throw new SmartFormsError("SMART_FORMS_INVALID_MASK");
  }
  const tokens: Token[] = [];
  const slotIndices: number[] = [];
  let totalSlots = 0;
  for (const ch of mask) {
    if (ch === "9" || ch === "A" || ch === "*") {
      slotIndices.push(totalSlots);
      tokens.push({ kind: "slot", slot: ch });
      totalSlots++;
    } else {
      tokens.push({ kind: "literal", ch });
    }
  }
  if (totalSlots === 0) throw new SmartFormsError("SMART_FORMS_INVALID_MASK");
  return {
    tokens,
    totalSlots,
    nextSlotFilled: (values, fromSlot) => {
      for (let s = fromSlot; s < values.length; s++) if (values[s] !== null) return true;
      return false;
    },
  };
}

const matchesSlot = (ch: string, slot: "9" | "A" | "*"): boolean => {
  if (slot === "9") return ch >= "0" && ch <= "9";
  if (slot === "A") return LETTER_RE.test(ch);
  return (ch >= "0" && ch <= "9") || LETTER_RE.test(ch);
};

const isAlnumLike = (ch: string): boolean => (ch >= "0" && ch <= "9") || LETTER_RE.test(ch);

export interface MaskFormatResult {
  formatted: string;
  extracted: string;
  complete: boolean;
  valid: boolean;
  overflow: boolean;
}

export function formatMaskInput(mask: string, rawInput: string): MaskFormatResult {
  const { tokens, totalSlots, nextSlotFilled } = compileTokens(mask);
  const inputStr = typeof rawInput === "string" ? rawInput : String(rawInput ?? "");
  const cappedByLength = inputStr.length > MAX_MASK_INPUT_LENGTH;
  const chars = Array.from(inputStr.slice(0, MAX_MASK_INPUT_LENGTH)).map(latinChar);
  const literalChars = new Set(tokens.filter((t): t is { kind: "literal"; ch: string } => t.kind === "literal").map((t) => t.ch));

  const slotValues: (string | null)[] = Array.from({ length: totalSlots }, () => null);
  let pos = 0;
  let slotIdx = 0;
  for (const token of tokens) {
    if (token.kind !== "slot") continue;
    while (pos < chars.length) {
      const c = chars[pos]!;
      pos++;
      if (matchesSlot(c, token.slot)) { slotValues[slotIdx] = c; break; }
      if (isAlnumLike(c)) {
        // A letter/digit that does not fit this slot must not be silently swallowed: count it as unconsumed below.
        // Keep a conservative overflow signal by tracking unconsumed alphanumerics separately from literal separators.
      }
    }
    slotIdx++;
  }

  // Count leftover or skipped non-separator alphanumeric characters so nothing incompatible vanishes silently.
  const placedChars: string[] = slotValues.filter((v): v is string => v !== null);
  const allNonLiteralAlnum: string[] = chars.filter((c) => !literalChars.has(c) && isAlnumLike(c));
  let overflow = cappedByLength;
  if (allNonLiteralAlnum.length !== placedChars.length) overflow = true;
  if (pos < chars.length) {
    for (let i = pos; i < chars.length; i++) {
      const c = chars[i]!;
      if (isAlnumLike(c) && !literalChars.has(c)) { overflow = true; break; }
    }
  }

  let formatted = "";
  let emittedSlots = 0;
  for (const token of tokens) {
    if (token.kind === "slot") {
      const v = slotValues[emittedSlots];
      if (v === null || v === undefined) break;
      formatted += v;
      emittedSlots++;
    } else {
      // Emit a literal only when a following slot is already filled (or it sits after all slots with every slot filled).
      if (nextSlotFilled(slotValues, emittedSlots)) formatted += token.ch;
      else break;
    }
  }
  // Leading literal-only prefix before the first filled slot (for example "+"): handled because nextSlotFilled checks future slots.
  const extracted = placedChars.join("");
  const complete = emittedSlots === totalSlots;
  return { formatted, extracted, complete, valid: !overflow, overflow };
}
