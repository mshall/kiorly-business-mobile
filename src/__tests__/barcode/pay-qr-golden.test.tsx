import { createHash } from "node:crypto";
import { render, screen } from "@testing-library/react-native";
import { encodeQr } from "@kiorly/barcode/qr";
import PayQr from "@/modules/pay/PayQr";

/**
 * W391 golden test for the staff app payment QR. Before this change `PayQr` called `qrcode.create(value, { errorCorrectionLevel: "M" })`; it now calls the vendored
 * `@kiorly/barcode` `encodeQr(value, { ecc: "M", compat: "qrcode" })`. Two independent checks on payment-link shapes the app really produces
 * (`https://pay.example.test/c/<id>`, ids with digit tails, upper case, query strings, long tokens, Arabic text, EMV-style TLV content):
 *  1. the module matrix equals the `qrcode` library's matrix (the old behaviour, kept in devDependencies as the oracle), version and mask included;
 *  2. a pinned sha256 of each matrix (generated from the old library before the switch), so a later change in either side shows up as a red golden.
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const QRCode = require("qrcode") as { create(t: string, o: { errorCorrectionLevel: string }): { version: number; maskPattern: number; modules: { size: number; get(r: number, c: number): number } } };

const SHAPES: Array<[string, string]> = [
  ["lower", "https://pay.example.test/c/abc"],
  ["digit-tail", "https://pay.example.test/c/abc123"],
  ["id-digits", "https://pay.example.test/c/9f8e7d6c-5b4a-4321-8abc-0123456789ab"],
  ["upper", "HTTPS://PAY.EXAMPLE.TEST/C/ABC123"],
  ["query", "https://pay.example.test/l/abc?lang=ar&amount=150000&currency=EGP"],
  ["numeric-run", "https://pay.example.test/c/1234567890123456"],
  ["long-token", `https://pay.example.test/c/${"aZ09".repeat(40)}`],
  ["arabic", "https://pay.example.test/c/x?note=دفع"],
  ["tlv", "000201010212263800012pay.example.test0118ABC1234567890123452040000530381854061500.005802EG5909Kiorly6304"],
  ["numeric-only", "0123456789012345678901234567890123456789"],
];
const hash = (m: ReadonlyArray<ReadonlyArray<boolean>>) => createHash("sha256").update(m.map((r) => r.map((b) => (b ? "1" : "0")).join("")).join("\n")).digest("hex").slice(0, 24);
const oracle = (t: string) => { const o = QRCode.create(t, { errorCorrectionLevel: "M" }); const g: boolean[][] = []; for (let r = 0; r < o.modules.size; r++) { g.push([]); for (let c = 0; c < o.modules.size; c++) g[r]!.push(o.modules.get(r, c) === 1); } return { v: o.version, mask: o.maskPattern, g }; };

const GOLDEN: Record<string, string> = {
  "lower": "400c091f00bc5650d6a98f5a",
  "digit-tail": "be60c56850d772e1007f607b",
  "id-digits": "35ef34cfa333c4a93f00c25d",
  "upper": "5ec0d77da5e721c99b870ac3",
  "query": "275dfe99eac3a2bf0d63e801",
  "numeric-run": "67d4bfdeaab63f6ce3e90ff5",
  "long-token": "0308b93accb65875c7c6b7b1",
  "arabic": "808081914d85db825c026192",
  "tlv": "f5b6811d8ccfdb8e05f106c3",
  "numeric-only": "0035c96823e786b73ef6e651",
};

describe("PayQr uses the package encoder with the exact old symbols", () => {
  it.each(SHAPES)("matrix equals the qrcode library: %s", (_n, text) => {
    const o = oracle(text);
    const p = encodeQr(text, { ecc: "M", compat: "qrcode" });
    expect(p.version).toBe(o.v);
    expect(p.mask).toBe(o.mask);
    expect(p.modules).toEqual(o.g);
  });
  it.each(SHAPES)("pinned golden hash: %s", (name, text) => {
    expect(hash(encodeQr(text, { ecc: "M", compat: "qrcode" }).modules)).toBe(GOLDEN[name]);
    expect(hash(oracle(text).g)).toBe(GOLDEN[name]);
  });
  it("the default byte mode differs for at least one shape (proves the compat option is what keeps parity)", () => {
    const differing = SHAPES.filter(([, t]) => hash(encodeQr(t, { ecc: "M" }).modules) !== hash(oracle(t).g));
    expect(differing.length).toBeGreaterThan(0);
  });
  it.each(SHAPES.slice(0, 4))("the rendered component paints one square per dark module (+ the white background): %s", async (_n, text) => {
    const o = oracle(text);
    const dark = o.g.flat().filter(Boolean).length;
    await render(<PayQr value={text} label="qr" />);
    expect((JSON.stringify(screen.toJSON()).match(/"RNSVGRect"/g) ?? []).length).toBe(dark + 1);
  });
  it("renders nothing for an empty value (the library threw, the package throws too)", async () => {
    await render(<PayQr value="" label="qr" />);
    expect(screen.queryByTestId("pay-qr")).toBeNull();
  });
});
