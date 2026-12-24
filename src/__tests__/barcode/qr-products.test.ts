import { createHash } from "node:crypto";
import { encodeQr } from "../../../packages/barcode/src";
import { buildCorpus } from "./qr-parity-corpus";
import fixture from "./qr-products-fixture.json";

/**
 * Product encoders that do NOT call the `qrcode` library (dental portal `qr.ts`, lab specimen label `qr.ts`): their symbols are pinned by hash fixtures
 * generated once from those encoders (no product code is copied). `compat: "dental"` and `compat: "lab-specimens"` must reproduce every pinned symbol.
 * Other users of other libraries (`qrcode-generator` in the radiology portal and the account dev IdP) are NOT covered here: see the CHANGELOG.
 */
const hash = (m: ReadonlyArray<ReadonlyArray<boolean>>): string => createHash("sha256").update(m.map((r) => r.map((b) => (b ? "1" : "0")).join("")).join("\n")).digest("hex").slice(0, 20);
const byId = new Map(buildCorpus().map((c) => [c.id, c.text]));

describe.each([["dental", "dental"], ["lab-specimens", "lab-specimens"]] as const)("%s encoder parity (hash fixture)", (name, compat) => {
  const entries = Object.entries((fixture as unknown as Record<string, Record<string, string>>)[name]!);
  it("the fixture is non-trivial and its ids exist in the corpus", () => {
    expect(entries.length).toBeGreaterThan(500);
    for (const [id] of entries) expect(byId.has(Number(id))).toBe(true);
  });
  it(`compat "${compat}" reproduces every pinned symbol`, () => {
    const wrong = entries.filter(([id, h]) => hash(encodeQr(byId.get(Number(id))!, { ecc: "M", compat }).modules) !== h).map(([id]) => id);
    expect(wrong.slice(0, 10)).toEqual([]);
  });
  it("the default byte mode (0.1.0 rule) differs from this product on some symbols, so the compat option is needed", () => {
    const differing = entries.filter(([id, h]) => hash(encodeQr(byId.get(Number(id))!, { ecc: "M" }).modules) !== h).length;
    expect(differing).toBeGreaterThan(0);
  });
});
