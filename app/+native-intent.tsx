import { Linking } from "react-native";
import { linkOwner, routeLink } from "@/lib/crossAppRoute";
import { resolveStaffLink } from "@/lib/deepLink";
import { businessHosts, patientHosts } from "@/lib/linkHosts";
import { setPendingRoute } from "@/lib/pendingRoute";

/**
 * Every incoming URL (Universal Link, App Link, kiorly:// scheme) passes through here before expo-router matches a route (GRW-P1-H).
 * Closed route table (lib/deepLink.ts): `/open/<key>:<id>`, `/signin/*`, the Passport redirect; anything else opens Home. Links that show staff data are held
 * until a session exists, so a link can never sign in, link or merge an account.
 * A patient app link (V4-C 07) is never opened here: it is handed to the OS without query or fragment, which opens the patient app when installed and the web otherwise.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const hosts = { businessHosts: businessHosts(), patientHosts: patientHosts() };
  if (linkOwner(path, hosts) === "patient") {
    const d = routeLink(path, { ...hosts, providerSession: false });
    if (d.action === "handoff-patient-app" || d.action === "web-fallback") void Linking.openURL(d.target).catch(() => {});
    return "/";
  }
  const t = resolveStaffLink(path, { allowInsecureLocal: __DEV__, hosts: hosts.businessHosts });
  if (t.requiresSignIn) { setPendingRoute(t.route); return "/"; }
  return t.route;
}
