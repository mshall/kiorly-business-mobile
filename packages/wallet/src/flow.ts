import { validatePassDraft } from "./policy";
import { probeWallet } from "./provider";
import { isWalletEnabled } from "./flag";
import type { Fallback, PassDraft, SignedPass, WalletConfig, WalletEvent, WalletProvider, WalletStatus } from "./types";

export interface WalletResult { status: WalletStatus; provider?: WalletProvider; reason?: string; fallback?: Fallback }

const inFlight = new Set<string>();
const FALLBACK: Fallback = "in_app_code";

function done(config: WalletConfig, result: WalletResult): WalletResult {
  if (config.onEvent) {
    const event: WalletEvent = { type: "wallet.add", status: result.status };
    if (result.provider) event.provider = result.provider;
    if (result.reason) event.reason = result.reason;
    try { config.onEvent(event); } catch { /* a diagnostics sink never changes the outcome */ }
  }
  return result;
}

/** Add one pass to the device wallet. Order: kill switch, payload policy, availability, already-added check, server signing, system sheet. Failures return codes only. */
export async function addPass(config: WalletConfig, input: PassDraft): Promise<WalletResult> {
  if (!isWalletEnabled(config.isEnabled)) return done(config, { status: "disabled", fallback: FALLBACK });
  const checked = validatePassDraft(input, config.now());
  if (!checked.ok) return done(config, { status: "invalid", reason: checked.code });
  const draft = checked.draft;
  const avail = await probeWallet(config);
  if (avail.status === "disabled") return done(config, { status: "disabled", fallback: FALLBACK });
  if (avail.status === "unsupported") return done(config, { status: "unsupported", reason: avail.reason, fallback: FALLBACK });
  if (avail.status === "unavailable") return done(config, { status: "unavailable", provider: avail.provider, reason: avail.reason, fallback: FALLBACK });
  const provider = avail.provider;
  const lock = `${provider}:${draft.opaqueRef}`;
  if (inFlight.has(lock)) return done(config, { status: "failed", provider, reason: "BUSY", fallback: FALLBACK });
  inFlight.add(lock);
  try {
    if (config.ports.contains) {
      let present: boolean | undefined;
      try { present = await config.ports.contains(provider, draft.opaqueRef); } catch { present = undefined; }
      if (present === true) return done(config, { status: "already_added", provider });
    }
    let signed: SignedPass;
    try { signed = await config.issuer!.issue(draft, provider); } catch { return done(config, { status: "failed", provider, reason: "ISSUER_FAILED", fallback: FALLBACK }); }
    if (!signed || signed.provider !== provider || typeof signed.token !== "string" || signed.token.length === 0) return done(config, { status: "failed", provider, reason: "BAD_SIGNED_PASS", fallback: FALLBACK });
    let outcome: "added" | "cancelled";
    try { outcome = await config.ports.add(provider, signed); } catch { return done(config, { status: "failed", provider, reason: "PORT_FAILED", fallback: FALLBACK }); }
    return done(config, outcome === "cancelled" ? { status: "cancelled", provider } : { status: "added", provider });
  } finally { inFlight.delete(lock); }
}
