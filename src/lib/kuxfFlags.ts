// Kill switches of the shared KUXF capabilities (`kuxf.deep_links`, `kuxf.barcode`, `kuxf.offline`; contracts 2.15.0 flag catalogue, W391).
// Source: the resolved `flags` map of every signed-in product session's bootstrap (already fetched and persisted by SessionProvider; nothing new is requested).
// Rule (founder order, flags default ON): a key that is absent, undefined or `true` keeps the capability ON; only an explicit `false` switches it off, and
// one product session saying `false` is enough (a kill switch is conservative). Before any session is known everything is ON. Never used for revocation,
// withdrawal, sign-out or sign-in paths; each call site below says what OFF does.
import { isBarcodeEnabled } from "@kiorly/barcode/flag";
import { isAccessibilityEnabled } from "../../packages/accessibility/src/flag/flag";
import { isAdaptiveLayoutEnabled } from "../../packages/adaptive-layout/src/flag/flag";
import { isSmartFormsEnabled } from "../../packages/smart-forms/src/flag";

export const KUXF_DEEP_LINKS = "kuxf.deep_links" as const;
export const KUXF_BARCODE = "kuxf.barcode" as const;
export const KUXF_OFFLINE = "kuxf.offline" as const;
export const KUXF_WALLET = "kuxf.wallet" as const;
export const KUXF_NFC = "kuxf.nfc" as const;
export const PAY_PROVIDER_VIEWS = "pay.provider_balance_views_v1" as const;
export const KUXF_ACCESSIBILITY = "kuxf.accessibility" as const;
export const KUXF_ADAPTIVE_LAYOUT = "kuxf.adaptive_layout" as const;
export const KUXF_SMART_FORMS = "kuxf.smart_forms" as const;
export type KuxfKey = typeof KUXF_DEEP_LINKS | typeof KUXF_BARCODE | typeof KUXF_OFFLINE | typeof KUXF_WALLET | typeof KUXF_NFC | typeof PAY_PROVIDER_VIEWS | typeof KUXF_ACCESSIBILITY | typeof KUXF_ADAPTIVE_LAYOUT | typeof KUXF_SMART_FORMS;
const KEYS: readonly KuxfKey[] = [KUXF_DEEP_LINKS, KUXF_BARCODE, KUXF_OFFLINE, KUXF_WALLET, KUXF_NFC, PAY_PROVIDER_VIEWS, KUXF_ACCESSIBILITY, KUXF_ADAPTIVE_LAYOUT, KUXF_SMART_FORMS];

let off: ReadonlySet<string> = new Set();

/** Replace the snapshot from the bootstraps' flag maps (call with every signed-in session's `bootstrap?.flags`). */
export function setKuxfFlagSnapshot(maps: ReadonlyArray<Readonly<Record<string, boolean | undefined>> | null | undefined>): void {
  const next = new Set<string>();
  for (const m of maps) if (m) for (const k of KEYS) if (m[k] === false) next.add(k);
  off = next;
}

/** Default ON: only an explicit `false` from a session turns a capability off. */
export const isKuxfOn = (key: KuxfKey): boolean => !off.has(key);
export const isBarcodeOn = (): boolean => isBarcodeEnabled({ [KUXF_BARCODE]: !off.has(KUXF_BARCODE) });
export const isAccessibilityOn = (): boolean => isAccessibilityEnabled(isKuxfOn(KUXF_ACCESSIBILITY));
export const isAdaptiveLayoutOn = (): boolean => isAdaptiveLayoutEnabled(isKuxfOn(KUXF_ADAPTIVE_LAYOUT));
export const isSmartFormsOn = (): boolean => isSmartFormsEnabled(isKuxfOn(KUXF_SMART_FORMS));
export const resetKuxfFlagsForTests = (): void => { off = new Set(); };
