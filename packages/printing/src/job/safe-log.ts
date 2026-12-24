import type { LogValue, PrintLogger } from "./types";

const ALLOWED = new Set(["jobId", "state", "templateId", "templateVersion", "locale", "paper", "attempt", "code", "retryable", "copies", "kind", "pages"]);
const ID_LIKE = /^[A-Za-z0-9_.:-]{0,80}$/;

/** Keep whitelisted keys with number, boolean or id-like string values; drop everything else. Document text cannot pass: it has spaces, letters outside the set, or is not whitelisted. */
export function safeFields(fields: Record<string, unknown>): Record<string, LogValue> {
  const out: Record<string, LogValue> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (!ALLOWED.has(k)) continue;
    if (typeof v === "number" || typeof v === "boolean") out[k] = v;
    else if (typeof v === "string" && ID_LIKE.test(v)) out[k] = v;
  }
  return out;
}

export function emit(logger: PrintLogger | undefined, name: string, fields: Record<string, unknown>): void {
  if (!logger) return;
  try { logger.event(name, safeFields(fields)); } catch { /* logging never breaks printing */ }
}
