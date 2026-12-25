import { isMediaOptimizationEnabled } from "./flag";
import { MAX_ATTEMPTS, planOptimization, validateInput } from "./policy";
import type { EncodeOutput, MediaConfig, MediaEvent, MediaInput, MediaResult, NetworkCaps, OutputMime } from "./types";

function done(config: MediaConfig, result: MediaResult): MediaResult {
  if (config.onEvent) {
    const event: MediaEvent = { type: "media.optimize", status: result.status };
    if (result.reason) event.reason = result.reason;
    if (result.attempts !== undefined) event.attempts = result.attempts;
    try { config.onEvent(event); } catch { /* a diagnostics sink never changes the outcome */ }
  }
  return result;
}
const round2 = (n: number) => Math.round(n * 100) / 100;
const posInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0;

async function release(config: MediaConfig, ref: string): Promise<void> {
  try { await config.ports?.release?.(ref); } catch { /* cleanup failures never change the outcome */ }
}

/**
 * Optimise one photo for upload. Order: kill switch, clinical gate (before any other check), input validation, plan, encoder port.
 * Step-down loop: quality falls by the profile step to its minimum, then the long edge shrinks by the profile factor to its minimum, at most `MAX_ATTEMPTS` encodes.
 * Rejected attempts are released at once. Results carry codes only; encoder error text is never copied.
 */
export async function optimizeImage(config: MediaConfig, sourceRef: string, input: MediaInput, caps?: NetworkCaps): Promise<MediaResult> {
  if (!isMediaOptimizationEnabled(config.isEnabled)) return done(config, { status: "disabled" });
  const plan0 = planOptimization(input, caps);
  if (plan0.action === "skip") return done(config, { status: "unchanged", reason: plan0.reason });
  const checked = validateInput(input);
  if (!checked.ok) return done(config, { status: checked.status, reason: checked.code });
  if (typeof sourceRef !== "string" || sourceRef.length === 0) return done(config, { status: "invalid", reason: "BAD_SOURCE_REF" });
  const plan = plan0;
  if (plan.action === "keep") return done(config, { status: "unchanged", reason: plan.reason });
  const encode = config.ports?.encode;
  if (typeof encode !== "function") return done(config, { status: "unsupported", reason: "NO_ENCODER" });

  let edge = plan.longEdgePx;
  let quality = plan.quality;
  let best: EncodeOutput | undefined;
  let attempts = 0;
  while (attempts < MAX_ATTEMPTS) {
    attempts += 1;
    let out: EncodeOutput;
    try { out = await encode(sourceRef, { longEdgePx: edge, quality, outputMime: plan.outputMime, stripMetadata: true, applyOrientation: true }); } catch {
      if (best) await release(config, best.ref);
      return done(config, { status: "failed", reason: "ENCODER_FAILED" });
    }
    const valid = out && typeof out.ref === "string" && out.ref.length > 0 && posInt(out.bytes) && posInt(out.width) && posInt(out.height) && Math.max(out.width, out.height) <= edge;
    if (!valid) {
      if (out && typeof out.ref === "string" && out.ref.length > 0) await release(config, out.ref);
      if (best) await release(config, best.ref);
      return done(config, { status: "failed", reason: "BAD_ENCODER_OUTPUT" });
    }
    if (best && best.bytes <= out.bytes) await release(config, out.ref);
    else { if (best) await release(config, best.ref); best = out; }
    if (best.bytes <= plan.targetBytes) break;
    if (quality > plan.minQuality) quality = Math.max(plan.minQuality, round2(quality - plan.qualityStep));
    else if (edge > plan.minEdgePx) edge = Math.max(plan.minEdgePx, Math.floor(edge * plan.edgeFactor));
    else break;
  }
  const b = best!;
  const base = { ref: b.ref, bytes: b.bytes, width: b.width, height: b.height, outputMime: plan.outputMime as OutputMime, attempts };
  if (b.bytes <= plan.targetBytes) return done(config, { status: "optimized", ...base });
  if (b.bytes <= plan.hardCapBytes) return done(config, { status: "best_effort", reason: "OVER_TARGET", ...base });
  await release(config, b.ref);
  return done(config, { status: "too_large", reason: "OVER_HARD_CAP", attempts });
}
