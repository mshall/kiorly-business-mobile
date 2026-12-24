import { ShareError } from "./errors";
import { SHARE_POLICY } from "./policy";

/** Crockford base32, upper case: what a person reads aloud or types. */
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** What a person typed: case, dashes and spaces ignored, Crockford look-alikes mapped (I, L to 1; O to 0). Null when it cannot be an access code. */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length === 0 || input.length > 64) return null;
  const s = input.toUpperCase().replace(/[\s-]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
  return s.length === SHARE_POLICY.codeLength && CODE_RE.test(s) ? s : null;
}
/** Display form: groups of four (`ABCD-EFGH-...`). */
export const formatCode = (code: string): string => code.replace(/(.{4})(?=.)/g, "$1-");

/** A secret that cannot leak by accident: it is not a string, prints as `[secret]` everywhere (template literal, JSON, console, inspect) and the value is reachable only through `reveal()`. */
export interface SecretValue {
  /** Once-only secrets return the value on the first call and then throw `SHARE_SECRET_CONSUMED`; others return it until cleared. */
  reveal(): string;
  readonly consumed: boolean;
  clear(): void;
}
export function createSecret(value: string, opts: { once: boolean }): SecretValue {
  let v: string | null = value;
  let used = false;
  const redacted = (): string => "[secret]";
  const s: SecretValue = {
    reveal(): string {
      if (v === null) throw new ShareError("SHARE_SECRET_CONSUMED");
      const out = v;
      if (opts.once) { v = null; used = true; }
      return out;
    },
    get consumed(): boolean { return v === null; },
    clear(): void { v = null; used = true; },
  };
  void used;
  Object.defineProperty(s, "toString", { value: redacted, enumerable: false });
  Object.defineProperty(s, "toJSON", { value: redacted, enumerable: false });
  Object.defineProperty(s, Symbol.for("nodejs.util.inspect.custom"), { value: redacted, enumerable: false });
  return Object.freeze(s);
}
