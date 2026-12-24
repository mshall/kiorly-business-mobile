import { gs1CheckDigitValid, parseGs1 } from "../gs1";

/** Shape of a scanned or typed code. Order = priority for `kind`; `matches` lists every shape that applies. */
export const CODE_KINDS = ["EMPTY", "LAB_ACCESSION", "GS1_ELEMENT_STRING", "GTIN", "PATIENT_REF", "NUMERIC", "LAB_ORDER", "URL", "TEXT"] as const;
export type CodeKind = (typeof CODE_KINDS)[number];

export interface ClassifiedCode {
  /** Trimmed code. Treat as sensitive: never log or send to telemetry (use `telemetryFields`). */
  readonly code: string;
  /** Primary kind (first match in `CODE_KINDS` order, `TEXT` when nothing else applies). */
  readonly kind: CodeKind;
  /** Every shape that applies, in priority order. Routers test membership, so overlapping shapes keep their historical precedence. */
  readonly matches: readonly CodeKind[];
  /** Only for GTIN-shaped codes: whether the GS1 mod-10 check digit is valid. */
  readonly gtinCheckDigitValid?: boolean;
}

const LAB_ACCESSION = (c: string) => /^[A-Z]{2,4}\d{8,12}$/i.test(c) || /^(SPC|SP|LAB)[-_]/i.test(c);
const GTIN_SHAPE = (c: string) => /^\d{8}$|^\d{12,14}$/.test(c);
/** (01)GTIN-14 prefix, with or without parentheses, or a scanner symbology identifier in front of an element string that carries a GTIN. */
const GS1_ELEMENT = (c: string) => /^\(?01\)?\d{14}/.test(c) || (/^\](d2|C1|Q3|e0|d1)/.test(c) && parseGs1(c).gtin !== undefined);
const PATIENT_REF = (c: string) => /^(MRN|P)[-_]?\w+/i.test(c);
const LAB_ORDER = (c: string) => /^ORD[-_]/i.test(c);

/** Pure classifier. No I/O, no logging. */
export function classifyCode(raw: string): ClassifiedCode {
  const code = (raw ?? "").trim();
  if (!code) return { code, kind: "EMPTY", matches: ["EMPTY"] };
  const matches: CodeKind[] = [];
  if (LAB_ACCESSION(code)) matches.push("LAB_ACCESSION");
  if (GS1_ELEMENT(code)) matches.push("GS1_ELEMENT_STRING");
  const gtin = GTIN_SHAPE(code);
  if (gtin) matches.push("GTIN");
  if (PATIENT_REF(code)) matches.push("PATIENT_REF");
  if (/^\d+$/.test(code)) matches.push("NUMERIC");
  if (LAB_ORDER(code)) matches.push("LAB_ORDER");
  if (/^https?:\/\/\S+$/i.test(code)) matches.push("URL");
  if (matches.length === 0) matches.push("TEXT");
  return gtin ? { code, kind: matches[0]!, matches, gtinCheckDigitValid: gs1CheckDigitValid(code) } : { code, kind: matches[0]!, matches };
}

const lengthBucket = (n: number) => (n === 0 ? "0" : n <= 8 ? "1-8" : n <= 16 ? "9-16" : n <= 32 ? "17-32" : n <= 128 ? "33-128" : "129+");

/** The only scan-derived fields that may reach telemetry or logs: the kind and a coarse length bucket. Never the payload. */
export function telemetryFields(c: ClassifiedCode): { kind: CodeKind; lengthBucket: string } {
  return { kind: c.kind, lengthBucket: lengthBucket(c.code.length) };
}
