import { isNfcEnabled } from "./flag";
import type { NfcConfig, NfcPlatform } from "./types";

export type NfcProbe =
  | { status: "disabled" }
  | { status: "unsupported"; reason: "PLATFORM" | "NO_NATIVE_PORT" | "NO_HARDWARE" | "NOT_ENTITLED" }
  | { status: "unavailable"; reason: "NFC_OFF" | "UNKNOWN" }
  | { status: "available" };

/** What can this device do right now. Only ios and android have a reader path; web (experimental API), harmonyos (UNVERIFIED) and unknown are unsupported. Nothing is assumed available. */
export async function probeNfc(config: NfcConfig): Promise<NfcProbe> {
  if (!isNfcEnabled(config.isEnabled)) return { status: "disabled" };
  let platform: NfcPlatform = "unknown";
  try { platform = config.ports.platform(); } catch { platform = "unknown"; }
  if (platform !== "ios" && platform !== "android") return { status: "unsupported", reason: "PLATFORM" };
  const { availability, scan } = config.ports;
  if (!availability || !scan) return { status: "unsupported", reason: "NO_NATIVE_PORT" };
  let state: string | undefined;
  try { state = await availability(); } catch { state = undefined; }
  if (state === "ready") return { status: "available" };
  if (state === "off") return { status: "unavailable", reason: "NFC_OFF" };
  if (state === "no_hardware") return { status: "unsupported", reason: "NO_HARDWARE" };
  if (state === "not_entitled") return { status: "unsupported", reason: "NOT_ENTITLED" };
  return { status: "unavailable", reason: "UNKNOWN" };
}
