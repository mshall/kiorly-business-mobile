/** Kill switch registered in the contracts flag catalogue. Default ON; only an explicit `false` turns the capability off. */
export const BARCODE_FLAG_KEY = "kuxf.barcode";

export type BarcodeFlagSource = { isEnabled(key: string): boolean } | Readonly<Record<string, boolean | undefined>> | null | undefined;

export function isBarcodeEnabled(flags: BarcodeFlagSource): boolean {
  if (!flags) return true;
  if (typeof (flags as { isEnabled?: unknown }).isEnabled === "function") return (flags as { isEnabled(key: string): boolean }).isEnabled(BARCODE_FLAG_KEY) !== false;
  return (flags as Record<string, boolean | undefined>)[BARCODE_FLAG_KEY] !== false;
}
