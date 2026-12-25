import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { transformSync } from "@babel/core";
import { createRequire } from "node:module";
const requirePlugin = createRequire(__filename);
const tsPlugin: never = requirePlugin("@babel/plugin-transform-typescript") as never;
import {
  WALLET_PASS_STATES, WALLET_TEMPLATE_IDS, WALLET_ERROR_CODES, WALLET_PASS_TRANSITIONS, WALLET_NEVER_ELIGIBLE,
  canWalletTransition, isWalletTerminalState, PASS_KINDS, WALLET_MESSAGE_KEYS,
} from "../../../packages/wallet/src";

const FIXTURE = join(__dirname, "fixtures", "contracts-wallet-issuance-2.26.0.ts.txt");
// Upstream git blob at mshall/kiorly-contracts commit 0a8cbf4dd8bbf24d5003ddca35475693f624968a (src/wallet-issuance.ts, PR 59 merged 2.23.0).
const UPSTREAM_BLOB_SHA1 = "3bb0117d6e9cdaccc171634c504ba94733c9287e";

function loadUpstreamModule(): Record<string, unknown> {
  const bytes = readFileSync(FIXTURE);
  const h = createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])).digest("hex");
  if (h !== UPSTREAM_BLOB_SHA1) throw new Error("contracts fixture blob hash mismatch");
  const js = transformSync(bytes.toString("utf8"), { filename: "wallet-issuance.ts", plugins: [tsPlugin], sourceType: "module" })?.code ?? "";
  const mod = { exports: {} as Record<string, unknown> };
  const fn = new Function("module", "exports", js);
  fn(mod, mod.exports);
  return mod.exports as Record<string, unknown>;
}

describe("WN-04 vocabulary parity with contracts PR 59 constants (no drift, zero runtime dependency)", () => {
  const up = loadUpstreamModule();

  it("fixture bytes are the exact upstream contracts git blob", () => {
    const bytes = readFileSync(FIXTURE);
    const h = createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])).digest("hex");
    expect(h).toBe(UPSTREAM_BLOB_SHA1);
  });

  it("WALLET_PASS_STATES, WALLET_TEMPLATE_IDS, WALLET_ERROR_CODES, WALLET_NEVER_ELIGIBLE and transitions match exactly", () => {
    expect(WALLET_PASS_STATES).toEqual(up.WALLET_PASS_STATES);
    expect(WALLET_TEMPLATE_IDS).toEqual(up.WALLET_TEMPLATE_IDS);
    expect(WALLET_ERROR_CODES).toEqual(up.WALLET_ERROR_CODES);
    expect(WALLET_NEVER_ELIGIBLE).toEqual(up.WALLET_NEVER_ELIGIBLE);
    expect(WALLET_PASS_TRANSITIONS).toEqual(up.WALLET_PASS_TRANSITIONS);
    expect([...PASS_KINDS].sort()).toEqual([...(up.WALLET_TEMPLATE_IDS as readonly string[])].sort());
  });

  it("canWalletTransition and isWalletTerminalState agree with contracts for all 121 pairs plus invalid inputs", () => {
    const fn = up.canWalletTransition as (a: string, b: string) => boolean;
    const term = up.isWalletTerminalState as (a: string) => boolean;
    for (const a of WALLET_PASS_STATES) {
      expect(isWalletTerminalState(a)).toBe(term(a));
      for (const b of WALLET_PASS_STATES) expect(canWalletTransition(a, b)).toBe(fn(a, b));
    }
    expect(canWalletTransition("NOPE" as never, "ACTIVE")).toBe(false);
    expect(isWalletTerminalState("NOPE")).toBe(false);
  });

  it("every template has a localized pass title string key", () => {
    for (const t of WALLET_TEMPLATE_IDS) expect(WALLET_MESSAGE_KEYS).toContain(`pass.title.${t}`);
  });
});
