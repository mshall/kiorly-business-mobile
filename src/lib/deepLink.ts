// GRW-P1-H: deep link resolution for the Kiorly staff app. Since KUXF adoption (W381) the closed route table and the resolver live in
// `@kiorly/deep-links/presets` (`staffLinks`, taken 1:1 from the previous file); this module keeps the app's call shapes (`configuredHosts()` reads
// EXPO_PUBLIC_LINK_HOSTS by default, `resolveStaffLink(raw, opts)`), so no caller changes. Add a route key in the package preset, together with a screen
// that checks the session and the caller's role.
import { STAFF_HOME, STAFF_OPEN_ROUTE_KEYS, configuredHosts as parseConfiguredHosts, resolveStaffLink as resolvePreset } from "@kiorly/deep-links/presets";
import type { ResolveOptions } from "@kiorly/deep-links";
import { KUXF_DEEP_LINKS, isKuxfOn } from "@/lib/kuxfFlags";

export interface StaffLinkTarget { kind: "home" | "open" | "signin" | "auth"; route: string; requiresSignIn: boolean }
export const HOME: StaffLinkTarget = STAFF_HOME as StaffLinkTarget;
/** route key -> in-app path template. */
export const OPEN_ROUTE_KEYS: Readonly<Record<string, (id: string) => string>> = STAFF_OPEN_ROUTE_KEYS;
export const configuredHosts = (env: string | undefined = process.env.EXPO_PUBLIC_LINK_HOSTS): string[] => parseConfiguredHosts(env);

export function resolveStaffLink(raw: unknown, o: { hosts?: readonly string[]; allowInsecureLocal?: boolean } = {}): StaffLinkTarget {
  const opts: ResolveOptions = { hosts: o.hosts ?? configuredHosts(), allowInsecureLocal: o.allowInsecureLocal };
  const t = resolvePreset(raw, opts) as StaffLinkTarget;
  // Kill switch `kuxf.deep_links` (default ON): OFF opens Home for every incoming `open` link. The sign-in redirect and the Passport callback keep their own handling
  // (contracts 2.15.0 catalogue text), so the kill switch can never break sign-in; the link table itself has no revocation or withdrawal route.
  return t.kind === "open" && !isKuxfOn(KUXF_DEEP_LINKS) ? HOME : t;
}
