import * as nodeCrypto from "crypto";
import { canonicalJson, canonicalText, contentHash, sha256Hex, sha256OfString, utf8, SignatureError } from "../../../packages/signature/src";

const ref = (s: string) => nodeCrypto.createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as SignatureError).code; } return null; };

describe("pure SHA-256 and UTF-8", () => {
  it("matches the FIPS vectors and node:crypto, including multi-block and multi-byte input", () => {
    expect(sha256OfString("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256OfString("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256OfString("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    for (const s of ["a".repeat(55), "a".repeat(56), "a".repeat(64), "x".repeat(1000), "موافقة على مشاركة السجل", "Éléphant 🙂 ñ"]) expect(sha256OfString(s)).toBe(ref(s));
  });
  it("encodes UTF-8 like node, with surrogate pairs", () => {
    for (const s of ["é", "€", "𝄞", "العربية"]) expect(Buffer.from(utf8(s)).equals(Buffer.from(s, "utf8"))).toBe(true);
    expect(sha256Hex(Uint8Array.from([]))).toBe(ref(""));
  });
});

describe("canonical consent text", () => {
  const base = "I agree to share my record with the clinic.\nYou may withdraw at any time.";
  it("gives the same hash for line endings, BOM, trailing blanks and Unicode normalisation forms", () => {
    const h = contentHash(base);
    expect(contentHash(base.replace(/\n/g, "\r\n"))).toBe(h);
    expect(contentHash(base.replace(/\n/g, "\r"))).toBe(h);
    expect(contentHash("\uFEFF" + base)).toBe(h);
    expect(contentHash(base.split("\n").map((l) => l + "  \t").join("\n") + "\n\n\n")).toBe(h);
    expect(contentHash("Caf\u00e9")).toBe(contentHash("Cafe\u0301"));
  });
  it("changes when one character, one word or one line changes", () => {
    const h = contentHash(base);
    expect(contentHash(base.replace("agree", "agrees"))).not.toBe(h);
    expect(contentHash(base + "\nExtra line")).not.toBe(h);
    expect(contentHash(base.replace("any time", "any  time"))).not.toBe(h); // inner spacing is content
  });
  it("is domain separated: it is not the plain SHA-256 of the text", () => {
    expect(contentHash(base)).not.toBe(ref(base));
  });
  it("keeps Arabic text and its direction marks, and distinguishes them", () => {
    const ar = "أوافق على مشاركة سجلي الطبي مع العيادة.";
    expect(canonicalText(ar)).toBe(ar);
    expect(contentHash("\u200F" + ar)).not.toBe(contentHash(ar));
  });
  it("rejects control characters, lone surrogates and empty text", () => {
    expect(code(() => canonicalText("a\u0000b"))).toBe("CONTENT_INVALID");
    expect(code(() => canonicalText("a\u007Fb"))).toBe("CONTENT_INVALID");
    expect(code(() => canonicalText("a\uD800b"))).toBe("CONTENT_INVALID");
    expect(code(() => canonicalText("  \n\n"))).toBe("CONTENT_INVALID");
    expect(code(() => canonicalText(5 as unknown as string))).toBe("CONTENT_INVALID");
  });
  it("fails closed when the engine cannot normalise (a silent skip would split hashes across devices)", () => {
    const original = String.prototype.normalize;
    try {
      // @ts-expect-error simulating an engine without normalize
      String.prototype.normalize = undefined;
      expect(code(() => canonicalText("abc"))).toBe("CANONICALIZATION_UNAVAILABLE");
    } finally { String.prototype.normalize = original; }
  });
});

describe("canonical JSON", () => {
  it("sorts keys, drops whitespace and is stable across insertion order", () => {
    expect(canonicalJson({ b: 1, a: [true, null, "x"], c: { z: 1, y: 2 } })).toBe('{"a":[true,null,"x"],"b":1,"c":{"y":2,"z":1}}');
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
  });
  it("refuses values with no single representation", () => {
    expect(code(() => canonicalJson({ a: undefined }))).toBe("FIELD_INVALID");
    expect(code(() => canonicalJson({ a: NaN }))).toBe("FIELD_INVALID");
    expect(code(() => canonicalJson({ a: Infinity }))).toBe("FIELD_INVALID");
    expect(code(() => canonicalJson({ a: new Date(0) }))).toBe("FIELD_INVALID");
    expect(code(() => canonicalJson({ a: () => 1 }))).toBe("FIELD_INVALID");
    expect(canonicalJson({ a: -0 })).toBe('{"a":0}');
  });
});
