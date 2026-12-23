// V4-C (07): cross-product link and notification routing between Kiorly (patient app) and Kiorly for Business (this app). Pure, dependency free, unit tested.
// A link belongs to ONE app. This app only opens links of its own association (resolveStaffLink); a link that belongs to the patient app is never opened here and never
// elevates a patient credential into provider access: the answer is a handoff (patient app when installed, otherwise the web flow), with nothing from the URL carried over
// except the closed route the patient app itself resolves. Store links are never guessed: `store` is returned only when a verified store URL is configured.
import { configuredHosts, resolveStaffLink } from "./deepLink";

export type LinkOwner = "business" | "patient" | "unknown";
export type RouteDecision =
  | { action: "open"; route: string }
  | { action: "hold-for-sign-in"; route: string }
  | { action: "handoff-patient-app"; target: string }
  | { action: "web-fallback"; target: string; reason: "app-not-installed" | "web-only-user" }
  | { action: "sign-in-as-provider"; reason: "patient-session-only" }
  | { action: "reject"; reason: "expired-invitation" | "wrong-user" | "region-mismatch" | "no-access" | "suspended" | "unknown-link" };

export interface RouteContext {
  /** Hosts that belong to the patient app association (build variable; none = patient links are not recognised here). */
  patientHosts?: readonly string[];
  businessHosts?: readonly string[];
  /** Is a provider (business) session present, and is it a patient-only credential? Patient tokens never count as provider sessions. */
  providerSession: boolean;
  patientSessionOnly?: boolean;
  membership?: "active" | "suspended" | "none";
  /** The patient app is installed on this device (known only after a handoff attempt succeeded; unknown = false). */
  patientAppInstalled?: boolean;
  /** Web-only users (no mobile entitlement) always get the web flow. */
  webOnlyUser?: boolean;
  /** Invitation facts from the server (never decoded from the URL). */
  invitation?: { expired?: boolean; addressedUserId?: string; region?: string };
  currentUserId?: string;
  accountRegion?: string;
}

const hostOf = (raw: string): string | null => { const m = /^https:\/\/([^/?#@%]+)(?=[/?#]|$)/i.exec(raw.trim()); return m ? m[1]!.toLowerCase() : null; };
const SCHEME_OWNER: Readonly<Record<string, LinkOwner>> = { kiorly: "business", "kiorly-patient": "patient" };

// The patient app's claimed paths (kiorly-marketplace apps/mobile app.config.ts ANDROID_PATH_PATTERNS). Anything else on the patient host is its website, not an app link.
const PATIENT_PATH_RE = /^\/(?:(?:ar|en)\/(?:[^/]+\/)+(?:doctor|clinic|invite)|invite|r|q|appointment|a|l)(?:\/[^/]+)+\/?$/;
const UNSAFE_PATH_RE = /%(?:2e|2f|5c|25)|(?:^|\/)\.{1,2}(?:\/|$)/i;

/** The patient link as it may be handed over: no query and no fragment (no token or code leaves this app), and for https only a contract path. */
function patientTarget(raw: string): string | null {
  const bare = raw.split(/[?#]/)[0]!;
  const web = /^https:\/\/[^/]+(.*)$/i.exec(bare);
  if (!web) return bare;
  return PATIENT_PATH_RE.test(web[1]!) && !UNSAFE_PATH_RE.test(web[1]!) ? bare : null;
}

export function linkOwner(raw: unknown, c: Pick<RouteContext, "patientHosts" | "businessHosts"> = {}): LinkOwner {
  if (typeof raw !== "string" || !raw || raw.length > 2048 || /[\u0000-\u001f\u007f\\\s]/.test(raw.trim()) || raw.trim().startsWith("//")) return "unknown";
  const t = raw.trim();
  const s = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//.exec(t);
  if (s && s[1]!.toLowerCase() !== "https") return Object.prototype.hasOwnProperty.call(SCHEME_OWNER, s[1]!.toLowerCase()) ? SCHEME_OWNER[s[1]!.toLowerCase()]! : "unknown";
  const h = hostOf(t);
  if (!h) return "unknown";
  if ((c.businessHosts ?? configuredHosts()).map((x) => x.toLowerCase()).includes(h)) return "business";
  if ((c.patientHosts ?? []).map((x) => x.toLowerCase()).includes(h)) return "patient";
  return "unknown";
}

export function routeLink(raw: unknown, c: RouteContext): RouteDecision {
  const owner = linkOwner(raw, c);
  if (owner === "unknown") return { action: "reject", reason: "unknown-link" };
  const inv = c.invitation;
  if (inv?.expired) return { action: "reject", reason: "expired-invitation" };
  if (inv?.addressedUserId && c.currentUserId && inv.addressedUserId !== c.currentUserId) return { action: "reject", reason: "wrong-user" };
  if (inv?.region && c.accountRegion && inv.region !== c.accountRegion) return { action: "reject", reason: "region-mismatch" };
  if (owner === "patient") {
    const target = patientTarget(String(raw).trim());
    if (!target) return { action: "reject", reason: "unknown-link" };
    if (c.webOnlyUser || !c.patientAppInstalled) return { action: "web-fallback", target, reason: c.webOnlyUser ? "web-only-user" : "app-not-installed" };
    return { action: "handoff-patient-app", target };
  }
  const target = String(raw).trim();
  const t = resolveStaffLink(target, { hosts: c.businessHosts });
  if (t.kind === "home") return /\/open[/]/.test(target) ? { action: "reject", reason: "unknown-link" } : { action: "open", route: t.route };
  if (c.webOnlyUser) return { action: "web-fallback", target, reason: "web-only-user" };
  if (!t.requiresSignIn) return { action: "open", route: t.route };
  if (!c.providerSession) return c.patientSessionOnly ? { action: "sign-in-as-provider", reason: "patient-session-only" } : { action: "hold-for-sign-in", route: t.route };
  if (c.membership === "suspended") return { action: "reject", reason: "suspended" };
  if (c.membership === "none") return { action: "reject", reason: "no-access" };
  return { action: "open", route: t.route };
}

/** Notification taps carry only a closed key:id pair, never a URL. Same rules as links; a push for the other app is never opened here. */
export function routeNotification(n: { app?: string; key?: string; id?: string }, c: RouteContext): RouteDecision {
  if (n.app === "patient") return c.webOnlyUser || !c.patientAppInstalled ? { action: "web-fallback", target: "", reason: c.webOnlyUser ? "web-only-user" : "app-not-installed" } : { action: "handoff-patient-app", target: "" };
  if (n.app !== "business" || !n.key || !n.id) return { action: "reject", reason: "unknown-link" };
  return routeLink(`kiorly://open/${n.key}:${n.id}`, c);
}
