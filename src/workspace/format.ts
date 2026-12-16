import { westernDigits } from "@/lib/format";
import { intlTag } from "@/i18n/lang/languages";

/** Money from minor units in its own currency; amounts of different currencies are never added together. */
export const money = (minor: number | null | undefined, currency: string, lang: string): string => {
  if (minor === null || minor === undefined) return "—";
  return westernDigits(new Intl.NumberFormat(intlTag(lang), { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100));
};
/** Readable form of an API enum when no translation exists. */
export const humanise = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, " ");
