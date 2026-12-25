import type { DeviceCapCommonConfig, DeviceCapEvent } from "./types";

export const SENSITIVE_CLIPBOARD_CLEAR_ADVISORY_MS = 60_000;
export const DEFAULT_COPY_MAX_LENGTH = 4096;
export const MAX_CLIPBOARD_TEXT_LENGTH = 65_536;

export function emitCodeEvent(sink: DeviceCapCommonConfig["onEvent"], event: DeviceCapEvent): void {
  if (!sink) return;
  const clean: DeviceCapEvent = event.reason !== undefined ? { type: event.type, status: event.status, reason: event.reason } : { type: event.type, status: event.status };
  try { sink(clean); } catch { /* diagnostics sink errors never break flows */ }
}

export function isPackageEnabled(cfg?: DeviceCapCommonConfig): boolean {
  if (!cfg || !cfg.isEnabled) return true;
  try { return cfg.isEnabled() !== false; } catch { return false; }
}

export function toLatinDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x0660 && cp <= 0x0669) out += String(cp - 0x0660);
    else if (cp >= 0x06f0 && cp <= 0x06f9) out += String(cp - 0x06f0);
    else if (cp >= 0xff10 && cp <= 0xff19) out += String(cp - 0xff10);
    else out += ch;
  }
  return out;
}

export const isAsciiDigitChar = (ch: string): boolean => ch.length === 1 && ch >= "0" && ch <= "9";
