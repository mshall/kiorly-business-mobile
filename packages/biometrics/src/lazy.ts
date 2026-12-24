import { UNAVAILABLE_CAPABILITY, type BiometricPort } from "./outcome";

/**
 * Lazy native init: the loader (a dynamic import of the platform adapter) runs on the first call, never at import time.
 * A successful load is kept; a failed load answers "not available" / ERROR for that call and is retried on the next one (no permanent poisoning, no unlock on failure).
 */
export function createLazyBiometricPort(load: () => Promise<BiometricPort>): BiometricPort & { readonly loaded: () => boolean } {
  let cached: Promise<BiometricPort> | null = null;
  let done = false;
  const get = async (): Promise<BiometricPort | null> => {
    if (!cached) {
      cached = load().then((p) => { done = true; return p; }, (e) => { cached = null; throw e; });
    }
    try { return await cached; } catch { return null; }
  };
  return {
    loaded: () => done,
    async capability() { const p = await get(); return p ? p.capability() : UNAVAILABLE_CAPABILITY; },
    async prompt(req) { const p = await get(); return p ? p.prompt(req) : { code: "NOT_AVAILABLE" }; },
  };
}
