import { PrintError } from "../errors";

// Validation helpers for template data. Failures throw INVALID_DATA with a fixed message: the offending value is never echoed (it may be a name or an amount).
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function obj(v: unknown): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new PrintError("INVALID_DATA");
  return v as Record<string, unknown>;
}
export function str(v: unknown, max = 120, opts: { min?: number } = {}): string {
  if (typeof v !== "string" || v.length > max || v.length < (opts.min ?? 0) || CONTROL.test(v)) throw new PrintError("INVALID_DATA");
  return v;
}
export function optStr(v: unknown, max = 120): string | undefined {
  return v === undefined || v === null ? undefined : str(v, max);
}
export function int(v: unknown, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new PrintError("INVALID_DATA");
  return v;
}
export function arr(v: unknown, max: number): unknown[] {
  if (!Array.isArray(v) || v.length > max) throw new PrintError("INVALID_DATA");
  return v;
}
