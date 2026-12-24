import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, parseErrorBody } from "@/api/errors";
import { CLIENT_HEADER } from "@/api/products";
import { PASSPORT_ISSUER } from "@/auth/passport";
import { useSessions } from "@/auth/SessionProvider";
import type { Session } from "@/api/types";
import { needsExchange } from "@/auth/productExchange";
import { documentUploadBody, providerOrigin, withRetry, type ActivationGate, type Invitation, type ProviderApplication } from "@/modules/onboarding/logic";

/**
 * Provider Services (applicant side, OB-14, F-02) and the Passport account API (invitations) for the signed-in person.
 * Applicant routes (served by provider-services, `docs/APPLICANT_ME_ROUTES.md`, contract tests in `applicant-me.unit.spec.ts`):
 *   GET  /me/provider-applications                                    -> { applications: ProviderApplication[] }
 *   GET  /me/provider-applications/:id/activation-gates               -> { gates: ActivationGate[] }   (gate.blockingReasons)
 *   POST /me/provider-applications/:id/documents  JSON { taskKey, fileName, mimeType, contentBase64 } (5 MB decoded, scanned) -> { evidenceRef }
 *   POST /me/provider-applications/:id/tasks/:taskKey/evidence { evidenceRef } -> ProviderApplication   (Idempotency-Key; no-op when already attached)
 * Passport: GET /api/invitations, POST /api/invitations/:id/accept (body may carry credential_evidence_ref), POST /api/invitations/:id/decline.
 * The origin is `EXPO_PUBLIC_PROVIDER_API` only. Empty means the feature is hidden and nothing is requested; there is no Marketplace fallback.
 * A foreign, closed or unknown application id answers the same 404 `APPLICATION_NOT_FOUND`.
 */
/** The configured provider origin, read where it is used (a literal env member, so Expo inlines it at build time). */
export const onboardingBase = (): string => providerOrigin(process.env.EXPO_PUBLIC_PROVIDER_API);

/** The Passport access token of this person: from any Passport session (Clinic, Pharmacy, Lab use it directly; Radiology and Dental keep it aside). */
export function passportTokenOf(sessions: Partial<Record<string, Session | undefined>>): string | null {
  for (const s of Object.values(sessions)) {
    if (s?.auth !== "passport") continue;
    if (s.passportAccessToken) return s.passportAccessToken;
    if (!needsExchange(s.product)) return s.token;
  }
  return null;
}

export interface CallInit { method?: string; json?: unknown; idempotencyKey?: string; /** Retry no-connection and gateway failures (default: reads only). Never set for a call that is not safe to repeat. */ retry?: boolean; sleep?: (ms: number) => Promise<void> }
async function once<T>(base: string, path: string, token: string | null, init: CallInit): Promise<T> {
  if (!base) throw new ApiError(404, "NOT_CONFIGURED", "Not configured");
  if (!token) throw new ApiError(401, "SIGN_IN", "Sign in with Kiorly Passport");
  const headers: Record<string, string> = { Accept: "application/json", Authorization: `Bearer ${token}`, "X-Kiorly-Client": CLIENT_HEADER };
  if (init.json !== undefined) headers["Content-Type"] = "application/json";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
  let res: Response;
  try { res = await fetch(`${base}${path}`, { method: init.method ?? (init.json !== undefined ? "POST" : "GET"), headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined }); }
  catch (e) { throw new ApiError(0, "NETWORK", (e as Error)?.message || "Network request failed"); }
  const text = await res.text(); let body: unknown = null; if (text) { try { body = JSON.parse(text); } catch { body = null; } }
  if (!res.ok) throw parseErrorBody(res.status, body, res.statusText || "Request failed");
  return body as T;
}

export function call<T>(base: string, path: string, token: string | null, init: CallInit = {}): Promise<T> {
  const method = init.method ?? (init.json !== undefined ? "POST" : "GET");
  const run = () => once<T>(base, path, token, init);
  return (init.retry ?? method === "GET") ? withRetry(run, init.sleep ? { sleep: init.sleep } : {}) : run();
}

/**
 * Sends one captured photo: upload (JSON base64), then attach the returned reference to the task. Both steps may be repeated safely after a lost connection:
 * a second upload only replaces the first as the task's current file, and attaching a reference the task already holds changes nothing. Returns the reference.
 */
export async function submitDocument(kx: <T>(path: string, init?: CallInit) => Promise<T>, o: { applicationId: string; taskKey: string; base64: string; newKey: () => string }): Promise<string> {
  const app = `/me/provider-applications/${encodeURIComponent(o.applicationId)}`;
  const up = await kx<{ evidenceRef: string | null }>(`${app}/documents`, { json: documentUploadBody(o.taskKey, o.base64), idempotencyKey: `kw-doc-${o.newKey()}`, retry: true });
  if (!up?.evidenceRef) throw new ApiError(502, "EVIDENCE_NOT_FOUND", "The upload returned no reference");
  await kx(`${app}/tasks/${encodeURIComponent(o.taskKey)}/evidence`, { json: { evidenceRef: up.evidenceRef }, idempotencyKey: `kw-ev-${o.newKey()}`, retry: true });
  return up.evidenceRef;
}

export function useOnboardingApi() {
  const { sessions } = useSessions(); const token = passportTokenOf(sessions as never); const qc = useQueryClient();
  const kx = useCallback(<T,>(path: string, init?: CallInit) => call<T>(onboardingBase(), path, token, init), [token]);
  const pp = useCallback(<T,>(path: string, init?: CallInit) => call<T>(PASSPORT_ISSUER, path, token, init), [token]);
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["onboarding"] }), [qc]);
  return { token, kx, pp, refresh };
}

export function useApplications() {
  const { kx, token } = useOnboardingApi();
  return useQuery<ProviderApplication[], ApiError>({ queryKey: ["onboarding", "applications", !!token], queryFn: async () => (await kx<{ applications: ProviderApplication[] }>("/me/provider-applications")).applications ?? [], retry: false });
}
export function useGates(applicationId: string | undefined) {
  const { kx } = useOnboardingApi();
  return useQuery<ActivationGate[], ApiError>({ queryKey: ["onboarding", "gates", applicationId], enabled: !!applicationId, queryFn: async () => (await kx<{ gates: ActivationGate[] }>(`/me/provider-applications/${applicationId}/activation-gates`)).gates ?? [], retry: false });
}
export function useInvitations() {
  const { pp, token } = useOnboardingApi();
  return useQuery<Invitation[], ApiError>({ queryKey: ["onboarding", "invitations", !!token], enabled: onboardingBase() !== "", queryFn: async () => (await pp<{ invitations: Invitation[] }>("/api/invitations")).invitations ?? [], retry: false });
}
