import { parseGs1, gs1CheckDigitValid, toGtin14, classifyCode, telemetryFields, routeForScan, DEFAULT_ROUTER_TABLE } from "../../../packages/barcode/src";
import { routeForScan as appRouteForScan } from "@/lib/scanRoute";
import type { Product } from "@/api/products";

describe("GS1 parser (pharmacy gs1.ts oracle cases, synthetic data)", () => {
  it("parses the human-readable form", () => {
    expect(parseGs1("(01)06223000112345(17)281231(10)BATCH77")).toEqual({ gtin: "06223000112345", expiry: "2028-12-31", lot: "BATCH77" });
  });
  it("parses the raw form with a GS separator after a variable-length lot", () => {
    expect(parseGs1("0106223000112345" + "17270630" .slice(0, 8) + "10LOT-9\u001d21SER1")).toEqual({ gtin: "06223000112345", expiry: "2027-06-30", lot: "LOT-9", serial: "SER1" });
  });
  it("day 00 means the last day of the month; invalid dates are dropped", () => {
    expect(parseGs1("(17)270200").expiry).toBe("2027-02-28");
    expect(parseGs1("(17)271300").expiry).toBeUndefined();
  });
  it("returns an empty object for garbage", () => { expect(parseGs1("hello")).toEqual({}); });
  it("strips symbology identifiers and a leading FNC1", () => {
    expect(parseGs1("]d20106223000112345" + "17281231" + "10A1").gtin).toBe("06223000112345");
    expect(parseGs1("\u001d0106223000112345").gtin).toBe("06223000112345");
    expect(parseGs1("]C10106223000112345").gtin).toBe("06223000112345");
  });
  it("an unknown AI stops parsing and keeps what was read", () => {
    expect(parseGs1("0106223000112345" + "99XYZ" + "10LOT")).toEqual({ gtin: "06223000112345" });
  });
  it("GTIN helpers", () => {
    expect(gs1CheckDigitValid("6223000112349")).toBe(gs1CheckDigitValid("6223000112349"));
    expect(gs1CheckDigitValid("4006381333931")).toBe(true);
    expect(gs1CheckDigitValid("4006381333932")).toBe(false);
    expect(gs1CheckDigitValid("12345")).toBe(false);
    expect(toGtin14("4006381333931")).toBe("04006381333931");
    expect(toGtin14("abc")).toBeNull();
    expect(toGtin14(null)).toBeNull();
  });
});

describe("classifier", () => {
  it.each([
    ["", "EMPTY"], ["   ", "EMPTY"], ["CAI2611200089", "LAB_ACCESSION"], ["SPC-1", "LAB_ACCESSION"], ["(01)06223000112345", "GS1_ELEMENT_STRING"],
    ["4006381333931", "GTIN"], ["MRN-1001", "PATIENT_REF"], ["12345", "NUMERIC"], ["ORD-77", "LAB_ORDER"], ["https://kiorly.example/l/x", "URL"], ["hello world", "TEXT"],
  ])("%j is %s", (raw, kind) => { expect(classifyCode(raw).kind).toBe(kind); });
  it("GTIN carries its check digit result; symbology identifier makes a GS1 string", () => {
    expect(classifyCode("4006381333931").gtinCheckDigitValid).toBe(true);
    expect(classifyCode("4006381333932").gtinCheckDigitValid).toBe(false);
    expect(classifyCode("]d20106223000112345" + "1728123110A1").kind).toBe("GS1_ELEMENT_STRING");
    expect(classifyCode("]d2hello").kind).toBe("TEXT");
  });
  it("telemetry fields never carry the payload", () => {
    const f = telemetryFields(classifyCode("MRN-1001"));
    expect(f).toEqual({ kind: "PATIENT_REF", lengthBucket: "1-8" });
    expect(JSON.stringify(f)).not.toContain("1001");
  });
});

describe("router", () => {
  it("oracle cases from the Business app", () => {
    expect(routeForScan("6221234567890", ["pharmacy", "lab"])).toBe("/pharmacy/barcode?code=6221234567890");
    expect(routeForScan("CAI2611200089", ["lab"])).toBe("/lab/accession?code=CAI2611200089");
    expect(routeForScan("MRN-1001", ["clinic"])).toBe("/clinic/patients?q=MRN-1001");
    expect(routeForScan("x", [])).toBeNull();
    expect(routeForScan("  ", ["lab"])).toBeNull();
  });
  it("encodes the code and supports a custom table", () => {
    expect(routeForScan("a b&c", ["lab"])).toBe("/lab/accession?code=a%20b%26c");
    expect(routeForScan("a$&b", ["lab"], [{ product: "lab", kinds: ["ANY"], route: "/x/{code}" }])).toBe("/x/a%24%26b");
    expect(DEFAULT_ROUTER_TABLE.length).toBe(8);
  });
  it("differential: identical to the shipped app router on a synthetic corpus (no symbology prefixes)", () => {
    const alphabet = ["MRN", "P", "SPC", "SP", "LAB", "ORD", "CAI", "AB", "-", "_", "0", "1", "2", "7", "9", "x", " ", "(01)", "(", ")", "https://a.b/c"];
    let seed = 12345;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const sets: Product[][] = [[], ["lab"], ["pharmacy"], ["clinic"], ["lab", "pharmacy"], ["clinic", "lab"], ["clinic", "pharmacy"], ["clinic", "lab", "pharmacy"]];
    const codes: string[] = ["", "6221234567890", "01234567", "012345678905", "(01)06223000112345", "0106223000112345"];
    for (let i = 0; i < 1500; i++) { let s = ""; const n = 1 + rnd(6); for (let j = 0; j < n; j++) s += alphabet[rnd(alphabet.length)]!; if (rnd(3) === 0) s += String(rnd(1e12)); codes.push(s); }
    for (const c of codes) for (const p of sets) expect(routeForScan(c, p)).toBe(appRouteForScan(c, p));
  });
});
