import { guidesForPersonas, searchGuides, toGuideLocale, type Guide, type GuideLocale } from "@kiorly/ui-components/guides";
import generated from "./kfb-guides.generated.json";

/** The Business mobile guides, generated from Docs/guides/business-mobile/*.md by `npm run gen:guides` (tools/guides/bundle.mjs). The shared model does all parsing and searching. */
export const BUSINESS_GUIDES: Guide[] = guidesForPersonas(generated as unknown as Guide[], null);

/** Language of the app (ar, en, fr, es) to the guide locale; anything else is English. */
export const guideLocaleOf = (language: string | undefined): GuideLocale => toGuideLocale(language);

/** Guides to list: all of them, or those matching the query (title, module and step text in the chosen locale, English fallback). */
export const visibleGuides = (query: string, locale: GuideLocale): Guide[] => (query.trim() ? searchGuides(BUSINESS_GUIDES, query.trim(), locale) : BUSINESS_GUIDES);
