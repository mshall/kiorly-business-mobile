// Route table of the Kiorly for Business staff app (com.kiorly.app), taken 1:1 from src/lib/deepLink.ts (GRW-P1-H, GRW-P2-C). The oracle is the app's deep-link.test.ts.
// Add a key only together with a screen that checks the session and the caller's role.
import { createLinkResolver } from "../resolver";
import type { LinkResolver, LinkTarget, ResolveOptions, TableConfig } from "../types";
import { parseHosts } from "../url";

const GROWTH_SCREENS: Readonly<Record<string, string>> = Object.freeze({ share: "/clinic/growth-share", slots: "/clinic/growth-slots", statements: "/clinic/growth-statements", verification: "/clinic/growth-verification", b2b: "/clinic/growth-b2b", pharmacy: "/pharmacy/growth", lab: "/lab/growth" });

/** route key -> in-app path template (a closed list of key:id pairs, never URLs). */
export const STAFF_OPEN_ROUTE_KEYS: Readonly<Record<string, (id: string) => string>> = Object.freeze({
  visit: (id) => `/clinic/visit/${id}`,
  patient: (id) => `/clinic/patient/${id}`,
  round: (id) => `/clinic/round/${id}`,
  rx: (id) => `/pharmacy/rx/${id}`,
  specimen: (id) => `/lab/results/${id}`,
  growth: (id) => (Object.prototype.hasOwnProperty.call(GROWTH_SCREENS, id) ? GROWTH_SCREENS[id]! : "/clinic/growth"),
});

export const STAFF_LINK_TABLE: TableConfig = {
  schemes: ["kiorly"],
  maxSegments: 4,
  auth: { params: ["code", "state", "error", "error_description", "session_state", "iss"] },
  routes: [
    // nothing after /signin is read: a Passport callback landing here never signs anyone in
    { kind: "signin", heads: ["signin"], route: "/sign-in", requiresSignIn: false, ignoreRest: true },
    { kind: "open", heads: ["open"], arg: { type: "keyed", keys: STAFF_OPEN_ROUTE_KEYS, id: /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/ }, requiresSignIn: true },
  ],
};

export const staffLinks: LinkResolver = createLinkResolver(STAFF_LINK_TABLE);
export const STAFF_HOME: LinkTarget = staffLinks.home;
/** Same call shape as the app's resolveStaffLink. */
export const resolveStaffLink = (raw: unknown, o: ResolveOptions = {}): LinkTarget => staffLinks.resolve(raw, o);
export const configuredHosts = (env: string | undefined): string[] => parseHosts(env);
