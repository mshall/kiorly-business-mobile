import { classifyCode, type ClassifiedCode, type CodeKind } from "../classify";

export interface RouteRule {
  /** Product that must be connected for the rule to apply. */
  readonly product: string;
  /** Rule applies when the code has at least one of these shapes; "ANY" matches every non-empty code (fallback rules). */
  readonly kinds: readonly (CodeKind | "ANY")[];
  /** Route template; `{code}` is replaced by the URL-encoded code. */
  readonly route: string;
}

/**
 * Default router table, identical in behaviour to the Business app `routeForScan` (first matching rule wins):
 * lab accession, then GTIN or GS1 to pharmacy, patient reference to clinic, plain digits to pharmacy, lab order, then one fallback per product.
 */
export const DEFAULT_ROUTER_TABLE: readonly RouteRule[] = [
  { product: "lab", kinds: ["LAB_ACCESSION"], route: "/lab/accession?code={code}" },
  { product: "pharmacy", kinds: ["GTIN", "GS1_ELEMENT_STRING"], route: "/pharmacy/barcode?code={code}" },
  { product: "clinic", kinds: ["PATIENT_REF"], route: "/clinic/patients?q={code}" },
  { product: "pharmacy", kinds: ["NUMERIC"], route: "/pharmacy/barcode?code={code}" },
  { product: "lab", kinds: ["LAB_ORDER"], route: "/lab/accession?code={code}" },
  { product: "pharmacy", kinds: ["ANY"], route: "/pharmacy/barcode?code={code}" },
  { product: "lab", kinds: ["ANY"], route: "/lab/accession?code={code}" },
  { product: "clinic", kinds: ["ANY"], route: "/clinic/patients?q={code}" },
];

const applies = (r: RouteRule, c: ClassifiedCode) => r.kinds.includes("ANY") || r.kinds.some((k) => c.matches.includes(k as CodeKind));

/** Pure router. Returns null for an empty code or when no connected product can handle it. */
export function routeForScan(raw: string, products: readonly string[], table: readonly RouteRule[] = DEFAULT_ROUTER_TABLE): string | null {
  const c = classifyCode(raw);
  if (c.kind === "EMPTY") return null;
  const enc = encodeURIComponent(c.code);
  for (const r of table) if (products.includes(r.product) && applies(r, c)) return r.route.replace("{code}", () => enc);
  return null;
}
