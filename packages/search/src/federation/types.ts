// Federation contract (types only). One search box in a shell, many products. Hard rules this contract encodes:
//  1. NO central index. Each product searches only the data it already holds, with its own authorisation, and returns hits to the caller.
//  2. NO cross-product data sharing. A hit's id is opaque and only meaningful inside the product that issued it; products never receive each
//     other's hits, and the shell never links or dedupes records across products.
//  3. NO PHI in telemetry or logs. Telemetry carries closed codes, counts and bucketed numbers; never the query, a token, a title or an id.
//  4. A provider that is denied, disabled, slow or failing never blocks, and never changes, the results of another provider.

/** Product key, for example "clinic", "pharmacy", "lab", "radiology", "dental", "nurse". Open set so a new product needs no contract release. */
export type ProductId = string;

/** Supported UI locales for ranking and normalisation hints. */
export type SearchLocale = "ar" | "en" | "fr" | "es";

declare const opaque: unique symbol;
/** An id minted by a product for a hit. Must not be derived from, or contain, a name, phone, national id, MRN or any other identifier a person recognises. */
export type OpaqueHitId = string & { readonly [opaque]: "OpaqueHitId" };
/** A continuation token minted by a product; the shell passes it back unchanged. */
export type OpaqueCursor = string & { readonly [opaque]: "OpaqueCursor" };

/** Whether this signed-in person may search in this product right now. The product decides with its own session; the shell never holds another product's credentials. */
export type ProviderAvailability = "ALLOWED" | "DENIED" | "DISABLED" | "UNAVAILABLE";

/** Closed failure codes. No free text: a message could carry a name. */
export type ProviderErrorCode = "NETWORK" | "TIMEOUT" | "UNAUTHORISED" | "RATE_LIMITED" | "SERVER" | "BAD_REQUEST" | "CANCELLED" | "UNKNOWN";

/** Where a hit opens. A closed route key plus opaque-id params, resolved by the app's route table (see `@kiorly/deep-links`); never a URL containing a name. */
export interface HitTarget {
  readonly routeKey: string;
  readonly params?: Readonly<Record<string, OpaqueHitId>>;
}

/** One result. `title` and `subtitle` are display text for the person who is entitled to see them; they stay in memory and the UI and are never telemetry. */
export interface ProviderHit {
  readonly id: OpaqueHitId;
  readonly product: ProductId;
  /** Closed group chosen by the product ("patients", "drugs", "orders", ...), used only for sectioning. */
  readonly group: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly target: HitTarget;
  /** Product-local relevance. Not comparable across products. */
  readonly score?: number;
}

/** Everything a provider receives. The raw query goes only to the products the person chose to search, and nowhere else. */
export interface ProviderSearchRequest {
  readonly rawQuery: string;
  /** Pre-normalised tokens (`tokenize` from `@kiorly/search`), so a local index can match without re-deriving them. */
  readonly tokens: readonly string[];
  readonly locale: SearchLocale;
  /** Restrict to these groups; empty or absent means all groups of the product. */
  readonly groups?: readonly string[];
  readonly limit: number;
  readonly cursor?: OpaqueCursor;
}

export interface ProviderContext {
  /** Cancellation (an AbortSignal in practice). */
  readonly signal?: { readonly aborted: boolean };
  /** Caller clock for recency inputs; providers must not read their own clock for ranking. */
  readonly now?: number;
}

export type ProviderStatus = "OK" | "PARTIAL" | "DENIED" | "DISABLED" | "ERROR";

export interface ProviderSearchResponse {
  readonly product: ProductId;
  readonly status: ProviderStatus;
  readonly hits: readonly ProviderHit[];
  readonly nextCursor?: OpaqueCursor;
  readonly errorCode?: ProviderErrorCode;
}

/** What a product implements. It closes over the product's own session, storage and authorisation. */
export interface SearchProvider {
  readonly product: ProductId;
  /** Groups this provider can return, for section headers and filters. */
  readonly groups: readonly string[];
  availability(context: ProviderContext): Promise<ProviderAvailability> | ProviderAvailability;
  search(request: ProviderSearchRequest, context: ProviderContext): Promise<ProviderSearchResponse>;
}

/** What a shell collects: one section per product that was asked, failures stay local to their section. */
export interface FederatedSection {
  readonly product: ProductId;
  readonly status: ProviderStatus;
  readonly hits: readonly ProviderHit[];
  readonly errorCode?: ProviderErrorCode;
}

export interface FederatedSearchResult {
  readonly sections: readonly FederatedSection[];
}

/** Query length class used in telemetry instead of the length itself. */
export type QueryLengthBucket = "1" | "2-3" | "4-7" | "8+";
/** Latency class used in telemetry instead of milliseconds. */
export type LatencyBucket = "<100ms" | "100-300ms" | "300-1000ms" | ">1s";
/** Result count class used in telemetry instead of the count. */
export type CountBucket = "0" | "1-3" | "4-10" | "11+";

/**
 * The only telemetry shape a search may emit. There is deliberately no field that can hold the query, a token, a title, a subtitle, an id, a
 * cursor or a person: adding one is a contract change reviewed against rule 3. Provider/product ids are product names, not people.
 */
export interface SearchTelemetryEvent {
  readonly name: "search.provider_completed" | "search.provider_failed" | "search.completed";
  readonly product?: ProductId;
  readonly status?: ProviderStatus;
  readonly errorCode?: ProviderErrorCode;
  readonly queryLength: QueryLengthBucket;
  readonly resultCount: CountBucket;
  readonly latency: LatencyBucket;
  readonly locale: SearchLocale;
  readonly fuzzyUsed?: boolean;
}

/** Kill switch key in the contracts flag catalogue. Only an explicit `false` disables search helpers; unknown or missing means ON. */
export const SEARCH_FLAG_KEY = "kuxf.search" as const;
export const isSearchEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;

export const queryLengthBucket = (n: number): QueryLengthBucket => (n <= 1 ? "1" : n <= 3 ? "2-3" : n <= 7 ? "4-7" : "8+");
export const countBucket = (n: number): CountBucket => (n <= 0 ? "0" : n <= 3 ? "1-3" : n <= 10 ? "4-10" : "11+");
export const latencyBucket = (ms: number): LatencyBucket => (ms < 100 ? "<100ms" : ms < 300 ? "100-300ms" : ms < 1000 ? "300-1000ms" : ">1s");
