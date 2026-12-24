import * as nodeCrypto from "crypto";
import { Sha256, sha256Hex, sha256OfFile } from "../../../packages/document-capture/src/runtime/sha256";
import { randomId, toHex } from "../../../packages/document-capture/src/runtime/ports";
import { bytes, CounterRandom, MemoryStore } from "./runtime-fixtures";

const enc = (s: string) => Uint8Array.from(Buffer.from(s, "utf8"));
const ref = (b: Uint8Array) => nodeCrypto.createHash("sha256").update(b).digest("hex");

describe("pure TypeScript SHA-256", () => {
  it("matches the FIPS 180-4 test vectors", () => {
    expect(sha256Hex(enc(""))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex(enc("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex(enc("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"))).toBe("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
  });
  it("matches the platform implementation at every block boundary length", () => {
    for (const n of [1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1000, 65537]) expect(sha256Hex(bytes(n, n))).toBe(ref(bytes(n, n)));
  });
  it("streaming in uneven pieces gives the same digest as one shot", () => {
    const all = bytes(5000, 3);
    const h = new Sha256();
    for (let i = 0; i < all.length;) { const step = (i % 97) + 1; h.update(all.subarray(i, i + step)); i += step; }
    expect(h.digestHex()).toBe(ref(all));
  });
  it("refuses updates after the digest is taken and gives the same digest twice", () => {
    const h = new Sha256().update(enc("abc"));
    const d = h.digestHex();
    expect(h.digestHex()).toBe(d);
    expect(() => h.update(enc("x"))).toThrow();
  });
  it("hashes a stored file in bounded chunks", async () => {
    const store = new MemoryStore();
    const data = bytes(700_000, 5);
    const r = store.add("r", data);
    const spy = jest.spyOn(store, "read");
    expect(await sha256OfFile(store, r, data.length, 100_000)).toBe(ref(data));
    expect(spy).toHaveBeenCalledTimes(7);
    expect(Math.max(...spy.mock.calls.map((c) => c[2] as number))).toBeLessThanOrEqual(100_000);
  });
});

describe("ports helpers", () => {
  it("toHex and randomId", () => {
    expect(toHex(Uint8Array.of(0, 15, 16, 255))).toBe("000f10ff");
    expect(randomId(new CounterRandom())).toMatch(/^[0-9a-f]{32}$/);
    expect(() => randomId({ bytes: () => new Uint8Array(3) }, 16)).toThrow();
  });
});
