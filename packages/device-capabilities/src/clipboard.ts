import { consumePasteGesture } from "./gesture";
import {
  DEFAULT_COPY_MAX_LENGTH, MAX_CLIPBOARD_TEXT_LENGTH, SENSITIVE_CLIPBOARD_CLEAR_ADVISORY_MS,
  emitCodeEvent, isAsciiDigitChar, isPackageEnabled, toLatinDigits,
} from "./policy";
import type {
  ClipboardWritePort, CopyOutcome, DeviceCapCommonConfig, PasteOutcome, PasteRejectReason, PasteRequest, PasteSchema, PurePasteValidation,
} from "./types";

export interface CopyInput {
  text: string;
  maxLength?: number;
  kind?: "general" | "sensitive";
}

export async function copyTextToClipboard(input: CopyInput, writer: ClipboardWritePort | null | undefined, cfg?: DeviceCapCommonConfig): Promise<CopyOutcome> {
  const fail = (status: CopyOutcome["status"], reason: string, messageKey: CopyOutcome["messageKey"]): CopyOutcome => {
    emitCodeEvent(cfg?.onEvent, { type: "clipboard.copy", status, reason });
    return { status: status as "disabled", reason, messageKey } as CopyOutcome;
  };
  if (!isPackageEnabled(cfg)) return fail("disabled", "disabled", "devicecap.copy.disabled");
  const maxLen = Math.min(MAX_CLIPBOARD_TEXT_LENGTH, typeof input?.maxLength === "number" && Number.isInteger(input.maxLength) && input.maxLength > 0 ? input.maxLength : DEFAULT_COPY_MAX_LENGTH);
  if (!input || typeof input.text !== "string" || input.text.length === 0 || input.text.length > maxLen) {
    return fail("invalid", "invalid_text_length", "devicecap.copy.invalid");
  }
  if (!writer || typeof writer.write !== "function") {
    return fail("unsupported", "no_clipboard_writer", "devicecap.copy.unsupported");
  }
  try {
    const ok = await writer.write(input.text);
    if (ok === true) {
      emitCodeEvent(cfg?.onEvent, { type: "clipboard.copy", status: "copied" });
      if (input.kind === "sensitive") return { status: "copied", messageKey: "devicecap.copy.copied", suggestedClearAfterMs: SENSITIVE_CLIPBOARD_CLEAR_ADVISORY_MS };
      return { status: "copied", messageKey: "devicecap.copy.copied" };
    }
    return fail("failed", "clipboard_write_failed", "devicecap.copy.failed");
  } catch {
    return fail("failed", "clipboard_write_failed", "devicecap.copy.failed");
  }
}

const rejected = (reason: PasteRejectReason): PurePasteValidation => ({ status: "rejected", reason });

export function validatePastedText(schema: PasteSchema, raw: string): PurePasteValidation {
  const value = typeof raw === "string" ? raw : "";
  if (!schema || typeof schema.kind !== "string") return rejected("invalid_characters");

  if (schema.kind === "text") {
    const allowMulti = schema.allowMultiline === true;
    if (!allowMulti && (value.includes("\n") || value.includes("\r"))) return rejected("multiline_not_allowed");
    for (const ch of value) {
      const cp = ch.codePointAt(0)!;
      if ((cp < 32 && !(cp === 10 && allowMulti)) || cp === 127) return rejected("invalid_characters");
    }
    const s = (schema.trim ?? true) ? value.trim() : value;
    const len = Array.from(s).length;
    const minL = Number.isInteger(schema.minLength) && (schema.minLength as number) >= 0 ? (schema.minLength as number) : 0;
    const maxL = Math.min(MAX_CLIPBOARD_TEXT_LENGTH, Number.isInteger(schema.maxLength) && (schema.maxLength as number) >= 0 ? (schema.maxLength as number) : MAX_CLIPBOARD_TEXT_LENGTH);
    if (len < minL) return rejected("too_short");
    if (len > maxL) return rejected("too_long");
    return { status: "ok", value: s };
  }

  if (schema.kind === "digits") {
    const norm = toLatinDigits(value);
    const allowSep = schema.allowSeparators ?? true;
    let digits = "";
    for (const ch of norm) {
      if (isAsciiDigitChar(ch)) digits += ch;
      else if (allowSep && (ch === "-" || ch === " ")) continue;
      else return rejected("invalid_characters");
    }
    const len = digits.length;
    if (typeof schema.exactLength === "number" && Number.isInteger(schema.exactLength)) {
      if (len !== schema.exactLength) return rejected("wrong_length");
    } else {
      const minL = typeof schema.minLength === "number" ? schema.minLength : 1;
      const maxL = typeof schema.maxLength === "number" ? Math.min(schema.maxLength, MAX_CLIPBOARD_TEXT_LENGTH) : 64;
      if (len < minL) return rejected("too_short");
      if (len > maxL) return rejected("too_long");
    }
    return { status: "ok", value: digits };
  }

  if (schema.kind === "code") {
    if (!Number.isInteger(schema.length) || schema.length < 1 || schema.length > 128) return rejected("invalid_characters");
    const chars = Array.from(value);
    if (chars.length !== schema.length) return rejected("wrong_length");
    let out = "";
    for (const rawCh of chars) {
      if (schema.charset === "digits") {
        const d = toLatinDigits(rawCh);
        if (!isAsciiDigitChar(d)) return rejected("invalid_characters");
        out += d;
      } else if (schema.charset === "hex") {
        const u = rawCh.toUpperCase();
        const ok = (u >= "0" && u <= "9") || (u >= "A" && u <= "F");
        if (!ok) return rejected("invalid_characters");
        out += u;
      } else {
        const ok = (rawCh >= "0" && rawCh <= "9") || (rawCh >= "A" && rawCh <= "Z") || (rawCh >= "a" && rawCh <= "z");
        if (!ok) return rejected("invalid_characters");
        out += rawCh;
      }
    }
    return { status: "ok", value: out };
  }

  return rejected("invalid_characters");
}

export async function readAndValidatePaste(request: PasteRequest, cfg?: DeviceCapCommonConfig): Promise<PasteOutcome> {
  if (!isPackageEnabled(cfg)) {
    emitCodeEvent(cfg?.onEvent, { type: "clipboard.paste", status: "refused", reason: "disabled" });
    return { status: "refused", reason: "disabled", messageKey: "devicecap.paste.refused" };
  }
  if (!request || !consumePasteGesture(request.gesture)) {
    emitCodeEvent(cfg?.onEvent, { type: "clipboard.paste", status: "refused", reason: "gesture_required" });
    return { status: "refused", reason: "gesture_required", messageKey: "devicecap.paste.refused" };
  }

  let raw: string | null;
  try {
    raw = await request.reader();
  } catch {
    emitCodeEvent(cfg?.onEvent, { type: "clipboard.paste", status: "failed", reason: "clipboard_read_failed" });
    return { status: "failed", reason: "clipboard_read_failed", messageKey: "devicecap.paste.failed" };
  }

  if (raw === null || raw === undefined || typeof raw !== "string" || raw.trim().length === 0) {
    emitCodeEvent(cfg?.onEvent, { type: "clipboard.paste", status: "empty", reason: "empty_clipboard" });
    return { status: "empty", reason: "empty_clipboard", messageKey: "devicecap.paste.empty" };
  }

  const v = validatePastedText(request.schema, raw);
  if (v.status === "rejected") {
    emitCodeEvent(cfg?.onEvent, { type: "clipboard.paste", status: "rejected", reason: v.reason });
    return { status: "rejected", reason: v.reason, messageKey: "devicecap.paste.rejected" };
  }
  emitCodeEvent(cfg?.onEvent, { type: "clipboard.paste", status: "ok" });
  return { status: "ok", value: v.value, messageKey: "devicecap.paste.ok" };
}
