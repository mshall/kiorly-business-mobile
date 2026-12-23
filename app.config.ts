import fs from "node:fs";
import type { ConfigContext, ExpoConfig } from "expo/config";
import { applicationId, assertEnvironmentIsolation, displayName, variantFor } from "@kiorly/mobile-foundation";

/**
 * Dynamic layer over app.json (which stays the single source for name, ids, icons and plugins). Everything that differs per environment or
 * carries credentials comes from ENV / EAS file secrets, never from the repo:
 *
 *   GOOGLE_SERVICES_JSON          path to the Firebase Android config (EAS "file" env var; locally ./config/firebase/google-services.json)
 *   GOOGLE_SERVICE_INFO_PLIST     path to the Firebase iOS config    (EAS "file" env var; locally ./config/firebase/GoogleService-Info.plist)
 *   EAS_PROJECT_ID                EAS project id (push tokens + OTA updates)
 *   EAS_UPDATES_URL               optional, https://u.expo.dev/<project id>
 *   APP_ENV                       picks the build variant (dev, test, pilot, prod): application id, name and icon ribbon come from @kiorly/mobile-foundation
 *   (EXPO_PUBLIC_CLINIC_API / _PHARMACY_API / _LAB_API and the Passport settings are EAS environment variables, read at bundle time by src/api/products.ts)
 *   STAFF_LINK_HOST               universal/app link host (Kiorly Home of the environment, app.<env>.<domain>), compile time; set per EAS profile in eas.json
 *   EAS_BUILD_PROFILE             set by EAS: development | preview | production
 *
 * A production build without the Firebase files fails HERE with a clear message instead of shipping an app that can never register for push.
 * Placeholders are documented in config/firebase/README.md; the real files are git-ignored.
 */
// ---- Universal Links / App Links (GRW-P1-H, ADR-059): the host is BUILD CONFIGURATION, never a literal ----
// The staff app claims `https://<STAFF_LINK_HOST>/open/*`, where STAFF_LINK_HOST is the Kiorly Home host of the environment this binary is built for
// (registry service kiorly.app: app.<env>.kiorly.com, production app.kiorly.com). Associated domains and the Android intent filter are COMPILE TIME
// (native rebuild per environment; an OTA update cannot change them), so each EAS profile sets it in eas.json `env` (kept equal to the registry by
// src/__tests__/link-host-config.test.ts). Unset = the build claims NO host (local development: deep links work through the kiorly:// scheme only);
// a production-class profile (production, pilot) refuses to build without it. Verification needs the Apple Team ID and the Play signing SHA-256
// published by Kiorly Home at https://<STAFF_LINK_HOST>/.well-known/ (kiorex-account apps/kiorly-home/app-links.ts, NEEDS_HUMAN D9). Only `/open/*`
// is claimed: `/signin/*` is never claimed, so a Passport redirect to the web sign-in callback is never captured by the app.
// (Kept in this file: Expo's config loader cannot resolve sibling TS modules.)
export const STAFF_ANDROID_PATH_PREFIXES = ["/open/"] as const;
const LINK_HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
/** The configured link host (lower-case), null when the build claims none. A malformed value throws: a typo must not silently claim the wrong host. */
export const staffLinkHost = (env: NodeJS.ProcessEnv = process.env): string | null => {
  const h = (env.STAFF_LINK_HOST ?? "").trim().toLowerCase();
  if (h === "") return null;
  if (!LINK_HOST_RE.test(h)) throw new Error(`STAFF_LINK_HOST must be a bare host name such as app.test.<domain> (no scheme, path or port); got "${env.STAFF_LINK_HOST}"`);
  return h;
};
export const staffAssociatedDomains = (host: string | null = staffLinkHost()): string[] => (host ? [`applinks:${host}`] : []);
export const staffIntentFilters = (host: string | null = staffLinkHost()) =>
  host ? [{ action: "VIEW", autoVerify: true, data: STAFF_ANDROID_PATH_PREFIXES.map((pathPrefix) => ({ scheme: "https", host, pathPrefix })), category: ["BROWSABLE", "DEFAULT"] }] : [];
/** Patient app link hosts of a build variant (config/patient-link-hosts.json; PATIENT_LINK_HOST overrides). Recognised for handoff only, never claimed by this app. */
export const patientLinkHost = (variant: string, env: NodeJS.ProcessEnv = process.env): string | null => {
  const map = JSON.parse(fs.readFileSync(`${__dirname}/config/patient-link-hosts.json`, "utf8")) as Record<string, string>;
  const h = (env.PATIENT_LINK_HOST ?? map[variant] ?? "").trim().toLowerCase();
  if (h === "") return null;
  if (!LINK_HOST_RE.test(h)) throw new Error(`PATIENT_LINK_HOST must be a bare host name (no scheme, path or port); got "${env.PATIENT_LINK_HOST}"`);
  return h;
};
const PRODUCTION_CLASS_PROFILES = ["production", "pilot"];
// expo-dev-client (launcher, dev menu, and our floating-button override) belongs in development builds only. Every store or release-class profile
// (preview, kx-test, kx-test-simulator, pilot, production) is built WITHOUT these config plugins: no dev launcher wiring in MainActivity / AppDelegate,
// no dev-menu manifest entries. A development build is a profile named `development` or `development-*` (EAS) or a local run with APP_ENV unset / `development`.
export const isDevClientProfile = (profile: string): boolean => profile === "development" || profile.startsWith("development-");
export const DEV_CLIENT_PLUGINS = ["expo-dev-client", "./plugins/withDevMenuNoFab.js"] as const;

const exists = (p: string) => { try { return fs.existsSync(p); } catch { return false; } };
const pick = (envName: string, local: string): string | undefined => process.env[envName] || (exists(local) ? local : undefined);

/** Languages the native shell declares: ar and en always; fr and es only when their flag is ON for this build. Exported for the test. */
export const nativeLanguages = (env: Record<string, string | undefined>): ("ar" | "en" | "fr" | "es")[] => {
  const on = (v: string | undefined) => v === "1" || v === "true";
  return ["ar", "en", ...(on(env.EXPO_PUBLIC_I18N_FR) ? (["fr"] as const) : []), ...(on(env.EXPO_PUBLIC_I18N_ES) ? (["es"] as const) : [])];
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const profile = process.env.EAS_BUILD_PROFILE ?? process.env.APP_ENV ?? "development";
  const variant = variantFor(process.env.APP_ENV ?? process.env.EAS_BUILD_PROFILE);
  // A non-production build must not be able to reach production services, and the reverse.
  assertEnvironmentIsolation(variant, Object.fromEntries(Object.entries(process.env).filter(([k]) => /^EXPO_PUBLIC_(.*_)?(API|API_URL|ISSUER)$/.test(k))));
  const name = displayName("business", variant);
  const id = applicationId("business", variant);
  // Localised launcher name per variant: iOS reads CFBundleDisplayName, Android the `android.app_name` entry.
  // fr and es are registered with the OS (iOS per-app language list, Android locale list) only in builds where their rollout flag is ON (EXPO_PUBLIC_I18N_FR / _ES), so they stay hidden everywhere else.
  const nativeLangs = nativeLanguages(process.env);
  const locales = Object.fromEntries(nativeLangs.map((l) => { const nm = displayName("business", variant, l === "ar" ? "ar" : "en"); return [l, { ...JSON.parse(fs.readFileSync(`${__dirname}/src/i18n/infoplist/${l}.json`, "utf8")), CFBundleDisplayName: nm, android: { app_name: nm } }]; }));
  const icon = variant === "prod" ? config.icon : `./assets/env/icon-${variant}.png`;
  const adaptiveIcon = { ...config.android?.adaptiveIcon, ...(variant === "prod" ? {} : { foregroundImage: `./assets/env/adaptive-icon-${variant}.png` }) };
  const androidFile = pick("GOOGLE_SERVICES_JSON", "./config/firebase/google-services.json");
  const iosFile = pick("GOOGLE_SERVICE_INFO_PLIST", "./config/firebase/GoogleService-Info.plist");
  if (PRODUCTION_CLASS_PROFILES.includes(profile) && !process.env.SKIP_FIREBASE_CHECK) {
    const missing = [!androidFile && "GOOGLE_SERVICES_JSON", !iosFile && "GOOGLE_SERVICE_INFO_PLIST"].filter(Boolean);
    if (missing.length) throw new Error(`Production build needs Firebase config files: set ${missing.join(" and ")} (EAS file env vars). See config/firebase/README.md.`);
  }
  const linkHost = staffLinkHost();
  if (!linkHost && PRODUCTION_CLASS_PROFILES.includes(profile) && !process.env.SKIP_LINK_HOST_CHECK) throw new Error(`A ${profile} build needs STAFF_LINK_HOST (the Kiorly Home host of the environment, set per profile in eas.json). Associated domains are compile time.`);
  if (linkHost) process.env.EXPO_PUBLIC_LINK_HOSTS ??= linkHost; // the in-app link resolver (src/lib/deepLink.ts) accepts https links for the same host
  const projectId = process.env.EAS_PROJECT_ID ?? (config.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  const patientHost = patientLinkHost(variant);
  const devClient = isDevClientProfile(profile);
  const plugins = (config.plugins ?? []).filter((p) => devClient || !DEV_CLIENT_PLUGINS.includes((Array.isArray(p) ? p[0] : p) as (typeof DEV_CLIENT_PLUGINS)[number])).map((p) => (Array.isArray(p) ? p : [p, undefined]) as [string, Record<string, unknown> | undefined]).map(([name, opts]) =>
    name === "expo-localization" ? ([name, { ...(opts ?? {}), supportedLocales: { ios: nativeLangs, android: nativeLangs } }] as [string, Record<string, unknown>]) :
    name === "expo-notifications" ? ([name, { ...(opts ?? {}), defaultChannel: "default", enableBackgroundRemoteNotifications: true }] as [string, Record<string, unknown>]) : opts ? ([name, opts] as [string, Record<string, unknown>]) : name,
  );
  return {
    ...config,
    name,
    icon,
    locales,
    slug: config.slug ?? "kiorly",
    ios: { ...config.ios, ...(linkHost ? { associatedDomains: staffAssociatedDomains(linkHost) } : {}), bundleIdentifier: id, ...(iosFile ? { googleServicesFile: iosFile } : {}), infoPlist: { ...config.ios?.infoPlist, UIBackgroundModes: ["remote-notification"] } },
    android: { ...config.android, ...(linkHost ? { intentFilters: staffIntentFilters(linkHost) } : {}), package: id, adaptiveIcon, ...(androidFile ? { googleServicesFile: androidFile } : {}), permissions: Array.from(new Set(["POST_NOTIFICATIONS", ...(config.android?.permissions ?? [])])) },
    plugins: plugins as ExpoConfig["plugins"],
    ...(process.env.EAS_UPDATES_URL ? { updates: { url: process.env.EAS_UPDATES_URL } , runtimeVersion: { policy: "fingerprint" as const } } : {}),
    extra: { ...config.extra, ...(projectId ? { eas: { projectId } } : {}), appProfile: profile, ...(linkHost ? { linkHosts: linkHost } : {}), ...(patientHost ? { patientLinkHosts: patientHost } : {}) },
  };
};
