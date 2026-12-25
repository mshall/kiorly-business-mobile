import { CashError } from "./errors";

export function assertMinorInt(value: unknown, allowZero = true): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || (allowZero ? value < 0 : value <= 0)) {
    throw new CashError("CASH_AMOUNT_INVALID");
  }
  return value;
}

export function parseDecimalMinor(text: string): number {
  if (typeof text !== "string") throw new CashError("CASH_AMOUNT_INVALID");
  const m = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) throw new CashError("CASH_AMOUNT_INVALID");
  const major = Number(m[1]);
  const frac = Number((m[2] ?? "").padEnd(2, "0"));
  const total = major * 100 + frac;
  return assertMinorInt(total);
}

export function formatMinorUnits(amountMinor: number): string {
  if (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor)) throw new CashError("CASH_AMOUNT_INVALID");
  const neg = amountMinor < 0;
  const abs = neg ? -amountMinor : amountMinor;
  const major = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}${major}.${frac}`;
}

export function addMinor(a: number, b: number): number {
  const total = a + b;
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || !Number.isSafeInteger(total)) throw new CashError("CASH_AMOUNT_INVALID");
  return total;
}

export function sumMinor(values: readonly number[]): number {
  let total = 0;
  for (const v of values) total = addMinor(total, v);
  return total;
}
