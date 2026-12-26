import { A11Y_LOCALES, isRtlLocale, joinLabelParts, type A11yLocale } from "../../packages/accessibility/src/i18n";
import { truncationPolicy, type TruncationKind } from "../../packages/accessibility/src/text-scale";
import { widthClass } from "../../packages/adaptive-layout/src/breakpoints";
import { gridColumns } from "../../packages/adaptive-layout/src/grid";

export const ADOPTION_MIN_CARD_WIDTH = 260;
export const ADOPTION_CARD_GUTTER = 8;

export function a11yLocaleOf(lang: string | undefined): A11yLocale {
  const base = (lang ?? "").slice(0, 2).toLowerCase();
  return (A11Y_LOCALES as readonly string[]).includes(base) ? (base as A11yLocale) : "en";
}

export function composeA11yLabel(parts: ReadonlyArray<string | null | undefined>, lang: string | undefined): string {
  return joinLabelParts(parts, a11yLocaleOf(lang));
}

export function numberOfLinesProps(kind: TruncationKind, enabled: boolean): { numberOfLines: number } | Record<string, never> {
  if (!enabled) return {};
  return truncationPolicy(kind) === "ellipsize" ? { numberOfLines: 1 } : { numberOfLines: 0 };
}

export interface BalanceGridDecision {
  readonly columns: number;
  readonly containerStyle: { readonly flexDirection: "column" | "row" | "row-reverse"; readonly flexWrap: "wrap" } | null;
  readonly cardWidth: number | null;
}

export function recoveryBalanceGrid(input: { readonly width: number; readonly fontScale?: number; readonly lang: string; readonly enabled: boolean }): BalanceGridDecision {
  if (!input.enabled) return { columns: 1, containerStyle: null, cardWidth: null };
  const locale = a11yLocaleOf(input.lang);
  const g = gridColumns({ width: input.width, minItemWidth: ADOPTION_MIN_CARD_WIDTH, gutter: ADOPTION_CARD_GUTTER, margin: 0, fontScale: input.fontScale ?? 1 });
  const multi = g.columns > 1 && g.itemWidth > 0;
  return {
    columns: multi ? g.columns : 1,
    containerStyle: multi ? { flexDirection: isRtlLocale(locale) ? "row-reverse" : "row", flexWrap: "wrap" } : null,
    cardWidth: multi ? g.itemWidth : null,
  };
}

export function walletActionRowLayout(input: { readonly width: number; readonly lang: string; readonly enabled: boolean }): { readonly flexWrap: "wrap"; readonly flexDirection?: "row" | "row-reverse" | "column"; readonly alignItems?: "stretch" | "flex-start" } {
  if (!input.enabled) return { flexWrap: "wrap" };
  if (widthClass(input.width) === "compact") return { flexWrap: "wrap", flexDirection: "column", alignItems: "stretch" };
  return { flexWrap: "wrap", flexDirection: isRtlLocale(a11yLocaleOf(input.lang)) ? "row-reverse" : "row", alignItems: "flex-start" };
}
