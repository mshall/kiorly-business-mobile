// Route table of the Kiorly patient app (com.kiorly.app patient edition), taken 1:1 from apps/mobile/src/lib/deepLink.ts (GRW-P1-H). The oracle is that app's deepLink.test.ts.
// Differences from the original, all stricter or additive: the first segment matches case-insensitively for every route (the original did for most), hosts need a leading letter or digit,
// and every link is length and control-character checked, also bare paths. Referral/provider codes stay opaque ids.
import { createLinkResolver } from "../resolver";
import type { LinkResolver, LinkTarget, ResolveOptions, TableConfig } from "../types";

export const SURVEY_TOKEN_RE = /^sv1[A-Za-z0-9_-]{60,253}$/;
export const PROVIDER_CODE_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;
export const REF_CODE_RE = /^[0-9A-Za-z]{4,16}$/;
export const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

export interface LinkRef { kind: "referral" | "provider"; code: string }
export interface PatientLinkTarget extends LinkTarget { readonly ref?: LinkRef }

export function normalizeProviderCode(v: string): string | null { const u = v.toUpperCase(); return v.length === 8 && PROVIDER_CODE_RE.test(u) ? u : null; }
const refExtra = (kind: LinkRef["kind"]) => (code: string) => ({ ref: { kind, code } });

export const PATIENT_LINK_TABLE: TableConfig = {
  schemes: ["kiorly-patient"],
  maxSegments: 6,
  caseInsensitiveHeads: true,
  market: { locales: ["ar", "en", "fr", "es"], cc: /^[a-z]{2}$/ },
  auth: { params: ["code", "state", "error", "error_description", "session_state", "iss"] },
  routes: [
    { kind: "visit-status", heads: ["visit-status"], via: "scheme", arg: { type: "id", test: /^[A-Za-z0-9_-]{8,128}$/ }, route: (a) => `/visit-status/${a}`, requiresSignIn: false },
    { kind: "claim", heads: ["claim"], route: "/claim", requiresSignIn: false },
    { kind: "doctor", heads: ["doctor"], arg: { type: "id", test: SEGMENT_RE }, route: (a) => `/doctor/${a}`, requiresSignIn: false },
    { kind: "clinic", heads: ["clinic"], arg: { type: "id", test: SEGMENT_RE }, route: (a) => `/results?q=${encodeURIComponent(a.replace(/[-_]+/g, " ").trim())}`, requiresSignIn: false },
    { kind: "referral", heads: ["r"], arg: { type: "id", test: REF_CODE_RE }, route: (a) => `/r/${a}`, requiresSignIn: false, extra: refExtra("referral") },
    // patient invite (Crockford, 8 characters): the screen claims it after sign-in, the link itself never does
    { kind: "invite", heads: ["invite"], arg: { type: "id", test: (a) => { const c = a.toUpperCase(); return PROVIDER_CODE_RE.test(c) ? c : null; } }, route: (a) => `/invite/${a}`, requiresSignIn: false },
    { kind: "provider", heads: ["q"], arg: { type: "id", test: normalizeProviderCode }, route: (a) => `/r/${a}?k=p`, requiresSignIn: false, extra: refExtra("provider") },
    // review invitations (/review/<sv1> and the older /survey/<sv1>): no sign-in, the signed invitation is the key
    { kind: "review", heads: ["review", "survey"], arg: { type: "id", test: SURVEY_TOKEN_RE }, route: (a) => `/review/${a}`, requiresSignIn: false },
    // opaque link intent: the screen asks the server, the link itself reveals and does nothing
    { kind: "intent", heads: ["l"], arg: { type: "id", test: /^li_[A-Za-z0-9_-]{22}$/ }, route: (a) => `/l/${a}`, requiresSignIn: false },
    { kind: "appointment", heads: ["appointment", "a"], arg: { type: "id", test: SEGMENT_RE }, route: (a) => `/appointment/${a}`, requiresSignIn: true },
  ],
};

export const patientLinks: LinkResolver = createLinkResolver(PATIENT_LINK_TABLE);
export const PATIENT_HOME: LinkTarget = patientLinks.home;
/** Same call shape as the app's resolveLink. */
export const resolveLink = (raw: unknown, o: ResolveOptions = {}): PatientLinkTarget => patientLinks.resolve(raw, o) as PatientLinkTarget;

const decodeOnce = (s: string): string | null => { try { return decodeURIComponent(s); } catch { return null; } };

/** Android Play install referrer: `kxref=<p|r>.<code>` (utm parameters Play adds are ignored). Returns null for anything else. */
export function parseInstallReferrer(raw: unknown): LinkRef | null {
  if (typeof raw !== "string" || raw.length > 512) return null;
  for (const pair of raw.split("&")) {
    const i = pair.indexOf("=");
    if (i < 0) continue;
    if (decodeOnce(pair.slice(0, i)) !== "kxref") continue;
    const v = decodeOnce(pair.slice(i + 1));
    const m = v ? /^(?:([pr])\.)?([0-9A-Za-z]{4,16})$/.exec(v) : null;
    if (!m) return null;
    const code = m[2]!;
    if (m[1] === "p") { const c = normalizeProviderCode(code); return c ? { kind: "provider", code: c } : null; }
    if (m[1] === "r") return { kind: "referral", code };
    const c = normalizeProviderCode(code);
    return c && code === code.toUpperCase() ? { kind: "provider", code: c } : { kind: "referral", code };
  }
  return null;
}

/** First-launch claim code typed or pasted by the person (iOS has no install referrer). */
export function parseClaimCode(raw: unknown): LinkRef | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().replace(/[\s-]/g, "");
  if (!v || v.length > 16) return null;
  const p = normalizeProviderCode(v);
  if (p) return { kind: "provider", code: p };
  return REF_CODE_RE.test(v) ? { kind: "referral", code: v } : null;
}
