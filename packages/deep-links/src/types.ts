// Public types of @kiorly/deep-links. API_VERSION covers this file and the resolver/pending signatures: it changes only with a major version.
export const API_VERSION = 1 as const;

/** Result of resolving a link. `route` is ALWAYS an in-app path built from a template (starts with one "/", never a scheme or host). Extra fields come from a route's `extra` hook. */
export interface LinkTarget {
  readonly kind: string;
  readonly route: string;
  /** True when the screen shows personal data: the link is held until the existing session exists (see pending.ts). A link never signs anyone in. */
  readonly requiresSignIn: boolean;
  readonly cc?: string;
  readonly locale?: string;
  readonly [extra: string]: unknown;
}

export interface ResolveOptions {
  /** Allowed web hosts (exact, lower case, optional port). They come from the build, never from a link. None = scheme links only. */
  hosts?: readonly string[];
  /** Accept http for localhost / 127.0.0.1 (development builds only). */
  allowInsecureLocal?: boolean;
  /** Market reconciliation (only for tables that enable `market`). Unknown = the app keeps its own market. */
  liveMarkets?: readonly string[];
  defaultMarket?: string;
}

/** How a route's single argument is read from the path. Only the characters of an opaque id are ever accepted (see OPAQUE_ID_RE). */
export type ArgSpec =
  /** One segment. `test` is a RegExp or a function returning the (possibly normalised) value, or null to reject. */
  | { readonly type: "id"; readonly test: RegExp | ((value: string) => string | null) }
  /** One segment `key:id` with a CLOSED key table: key -> in-app path template. Keys are own properties only (`constructor:x` never resolves). */
  | { readonly type: "keyed"; readonly keys: Readonly<Record<string, (id: string) => string>>; readonly id: RegExp };

interface RouteBase {
  /** Unique, not "home". */
  readonly kind: string;
  /** First path segment. More than one = aliases; the first is used when a link is built. Lower case. */
  readonly heads: readonly string[];
  /** web = https/bare path only, scheme = custom scheme only, any = both (default). */
  readonly via?: "any" | "web" | "scheme";
  readonly requiresSignIn: boolean;
  /** Extra fields merged into the target (for example a referral reference). Called only with a validated argument. */
  readonly extra?: (arg: string) => Readonly<Record<string, unknown>>;
}
/** `/<head>` with nothing after it (or, with ignoreRest, with anything after it that is never read). */
export interface BareRoute extends RouteBase { readonly arg?: undefined; readonly route: string; readonly ignoreRest?: boolean }
/** `/<head>/<arg>`; `route` builds the in-app path from the validated argument. */
export interface IdRoute extends RouteBase { readonly arg: Extract<ArgSpec, { type: "id" }>; readonly route: (arg: string) => string }
/** `/<head>/<key>:<id>`; the route comes from the key table. */
export interface KeyedRoute extends RouteBase { readonly arg: Extract<ArgSpec, { type: "keyed" }>; readonly route?: undefined }
export type RouteDef = BareRoute | IdRoute | KeyedRoute;

export interface MarketConfig {
  /** Path prefix `/<locale>/<cc>/...` is stripped when the first segment is one of these and the second matches `cc`. */
  readonly locales: readonly string[];
  readonly cc: RegExp;
}

export interface TableConfig {
  /** Custom schemes of the app (lower case, no "://"). */
  readonly schemes: readonly string[];
  readonly routes: readonly RouteDef[];
  /** Most path segments a link may have before it is Home. */
  readonly maxSegments: number;
  /** Match the first segment case-insensitively (default false). */
  readonly caseInsensitiveHeads?: boolean;
  readonly market?: MarketConfig;
  /** The sign-in redirect (`<scheme>://auth/callback|logout`): scheme only, only these standard parameters are carried (re-encoded). Omit = no auth route. */
  readonly auth?: { readonly params: readonly string[] };
  /** Target for links that match nothing. Default `{ kind: "home", route: "/", requiresSignIn: false }`. */
  readonly home?: LinkTarget;
}

export interface BuildOptions {
  /** web (https, needs a host) or scheme (first configured scheme). */
  readonly via: "web" | "scheme";
  /** Allowed hosts of the build; the link uses `host` or the first one. */
  readonly hosts?: readonly string[];
  readonly host?: string;
  /** Only for tables with `market`. */
  readonly locale?: string;
  readonly cc?: string;
}

export interface LinkResolver {
  /** Never throws. Anything unknown, malformed or hostile returns `home`. */
  resolve(raw: unknown, options?: ResolveOptions): LinkTarget;
  /** Builds a link for a route kind from opaque ids only. Returns null when the kind, key, id, host or scheme is not valid. Never a query, fragment or URL-valued part. */
  build(kind: string, arg: { readonly id?: string; readonly key?: string } | undefined, options: BuildOptions): string | null;
  readonly home: LinkTarget;
  readonly kinds: readonly string[];
}
