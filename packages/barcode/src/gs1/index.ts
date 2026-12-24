export interface Gs1 { gtin?: string; expiry?: string; lot?: string; serial?: string }

const GS = "\u001d";
/** Application identifiers with a fixed data length (GS1 General Specifications, predefined lengths). */
const FIXED: Record<string, number> = { "00": 18, "01": 14, "02": 14, "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2 };
/** Variable-length AIs we read or must skip over (each ends at GS or at the end of the string). */
const VARIABLE_2 = new Set(["10", "21", "22", "30", "37"]);
const VARIABLE_3 = new Set(["240", "241", "250", "251", "400", "710", "711", "712", "713", "714"]);

/**
 * Parses a GS1 element string: (01) GTIN-14, (17) expiry YYMMDD, (10) lot, (21) serial.
 * Accepts the human-readable "(01)...(17)...(10)..." form and the raw DataMatrix form (fixed-length AIs; variable-length AIs end at GS
 * or at the end). A scanner's symbology identifier (]d2, ]C1, ]Q3, ]e0, ]d1) and a leading FNC1 are removed. Expiry DD=00 = last day of month.
 * Unknown AIs stop parsing (what was read so far is returned). Behaviour is pinned to the pharmacy `inventory/gs1.ts` oracle cases.
 */
export function parseGs1(code: string): Gs1 {
  const out: Gs1 = {};
  let s = code.trim().replace(/^\](d2|C1|Q3|e0|d1)/, "");
  if (s.startsWith(GS)) s = s.slice(1);
  const take = (ai: string, value: string) => {
    if (ai === "01") out.gtin = value;
    else if (ai === "17") out.expiry = gs1Date(value);
    else if (ai === "10") out.lot = value;
    else if (ai === "21") out.serial = value;
  };
  if (s.startsWith("(")) {
    for (const m of s.matchAll(/\((\d{2,4})\)([^(]+)/g)) take(m[1]!, m[2]!.replace(GS, "").trim());
    return out;
  }
  let i = 0;
  while (i < s.length) {
    const ai2 = s.slice(i, i + 2), ai3 = s.slice(i, i + 3);
    if (FIXED[ai2] !== undefined) {
      const n = FIXED[ai2]!;
      take(ai2, s.slice(i + 2, i + 2 + n));
      i += 2 + n;
      if (s[i] === GS) i++;
      continue;
    }
    const ai = VARIABLE_2.has(ai2) ? ai2 : VARIABLE_3.has(ai3) ? ai3 : null;
    if (!ai) break;
    const start = i + ai.length;
    let j = s.indexOf(GS, start);
    if (j < 0) j = s.length;
    take(ai, s.slice(start, j));
    i = j + 1;
  }
  return out;
}

/** GS1 mod-10 check digit over the first n-1 digits (GTIN-8/12/13/14). */
export function gs1CheckDigitValid(digits: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(digits)) return false;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let k = 0; k < body.length; k++) sum += Number(body[body.length - 1 - k]) * (k % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(digits.charAt(digits.length - 1));
}

/** GTIN-8/12/13/14 to GTIN-14 (left-padded with zeros), or null when it is not a GTIN. */
export const toGtin14 = (g: string | null | undefined): string | null => {
  const d = (g ?? "").replace(/\s/g, "");
  return /^\d{8}$|^\d{12,14}$/.test(d) ? d.padStart(14, "0") : null;
};

function gs1Date(yymmdd: string): string | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined;
  const yy = Number(yymmdd.slice(0, 2)), mm = Number(yymmdd.slice(2, 4));
  let dd = Number(yymmdd.slice(4, 6));
  const year = 2000 + yy;
  if (mm < 1 || mm > 12) return undefined;
  const last = new Date(Date.UTC(year, mm, 0)).getUTCDate();
  if (dd === 0) dd = last;
  if (dd > last) return undefined;
  return `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}
