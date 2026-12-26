/**
 * Platform API (Kiorly marketplace backend): professional, organisation, surgical, medical travel and revenue assurance.
 * It takes the Passport access token itself (audience of the platform API), never a product session. Reads are never written to disk.
 */
import { refreshOnce } from "@/api/client";
import { ApiError, parseErrorBody } from "@/api/errors";
import { CLIENT_HEADER, type Product } from "@/api/products";
import { endPassportSession, refreshTokens, revokeRefreshToken, signInWithPassport } from "@/auth/passport";
import { secureStore } from "@/lib/storage";

// Literal member read: Expo inlines exactly this at build time.
export const PLATFORM_API: string = (process.env.EXPO_PUBLIC_PLATFORM_API ?? (__DEV__ ? "http://localhost:4000/api/v1" : "")).replace(/\/+$/, "");

/**
 * Provider Services origin (AH-C2.b S8). Optional: when set, the Business-owned `/professional/*` calls go here and never touch the
 * Marketplace gateway. When unset they use `PLATFORM_API` exactly as before, so every existing profile behaves the same.
 */
export const PROVIDER_API: string = (process.env.EXPO_PUBLIC_PROVIDER_API ?? "").replace(/\/+$/, "");
/** True when at least one origin is configured; the workspace works with either alone. */
export const WORKSPACE_API_CONFIGURED: boolean = !!(PROVIDER_API || PLATFORM_API);
/** Marketplace-only paths (medical travel, revenue assurance, surgical care). Everything else is Business: provider zone. */
export const isMarketplacePath = (path: string): boolean => /^\/(medical-travel|revenue-assurance|surgical(?:-care)?)(\/|$)/.test(path);
/** The origin that serves a path. Business paths prefer the provider origin; Marketplace paths never go there. */
export function originFor(path: string, provider: string = PROVIDER_API, platformApi: string = PLATFORM_API): string {
  if (isMarketplacePath(path)) return platformApi;
  return provider || platformApi;
}

const KEY = "kw-platform-grant";
export interface PlatformGrant { accessToken: string; refreshToken?: string; idToken?: string; sub: string; name: string }
/** A signed-in product session that already holds a Passport access token and can lend it. */
export interface Borrowed { product: Product; token: () => string | null }

let grant: PlatformGrant | null = null;
let borrowed: Borrowed | null = null;
let loaded = false;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version += 1; listeners.forEach((l) => l()); };
export const subscribePlatform = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const platformVersion = () => version;

export const platformState = () => ({ loaded, grant, borrowedFrom: borrowed?.product ?? null, available: !!grant || !!borrowed });

export async function loadPlatformGrant(): Promise<void> {
  if (loaded) return;
  const raw = await secureStore.get(KEY);
  if (!loaded && raw) { try { grant = JSON.parse(raw) as PlatformGrant; } catch { grant = null; } }
  loaded = true; emit();
}
async function keep(g: PlatformGrant | null) {
  grant = g;
  if (g) await secureStore.set(KEY, JSON.stringify(g)); else await secureStore.remove(KEY);
  emit();
}
export function lendProductToken(b: Borrowed | null) {
  if (borrowed?.product === b?.product) { borrowed = b; return; }
  borrowed = b; emit();
}

/** Passport sign-in for people whose work is not in one clinic or shop (surgeon, hospital, travel company, driver). */
export async function signInPlatform(lang?: string): Promise<void> {
  const { tokens, claims } = await signInWithPassport({ lang });
  loaded = true;
  await keep({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, idToken: tokens.idToken, sub: String(claims.sub ?? ""), name: String(claims.name ?? claims.phone_number ?? "") });
}
/** `endSso` also ends the browser sign-in session; leave it off while a product still signs in through it. */
export async function signOutPlatform(endSso = false): Promise<void> {
  const g = grant;
  await keep(null);
  if (g?.refreshToken) await revokeRefreshToken(g.refreshToken);
  if (endSso && g?.idToken) await endPassportSession(g.idToken);
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (!grant) return borrowed ? refreshOnce(borrowed.product) : false;
  return (refreshing ??= (async () => {
    const g = grant;
    if (!g?.refreshToken) return false;
    const t = await refreshTokens(g.refreshToken, { previousIdToken: g.idToken });
    if (!t) { await keep(null); return false; }
    await keep({ ...g, accessToken: t.accessToken, refreshToken: t.refreshToken ?? g.refreshToken, idToken: t.idToken ?? g.idToken });
    return true;
  })().finally(() => { refreshing = null; }));
}

export async function platform<T = unknown>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, retried = false): Promise<T> {
  const token = grant?.accessToken ?? borrowed?.token() ?? null;
  const origin = originFor(path);
  if (!token || !origin) throw new ApiError(0, "PLATFORM_NOT_CONNECTED", "Not connected");
  const headers: Record<string, string> = { Accept: "application/json", "X-Kiorly-Client": CLIENT_HEADER, Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 20_000);
  let res: Response;
  try { res = await fetch(`${origin}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal }); }
  catch (e) { throw new ApiError(0, "NETWORK", (e as Error)?.message || "Network request failed"); }
  finally { clearTimeout(timer); }
  const text = await res.text(); let json: unknown = null;
  if (text) { try { json = JSON.parse(text); } catch { json = null; } }
  if (!res.ok) {
    if (res.status === 401 && !retried && (await refresh())) return platform<T>(method, path, body, true);
    throw parseErrorBody(res.status, json, res.statusText || "Request failed");
  }
  return json as T;
}
export const __resetPlatformForTests = () => { grant = null; borrowed = null; loaded = false; refreshing = null; version = 0; listeners.clear(); };
