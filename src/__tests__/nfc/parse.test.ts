import { parseRecords, NFC_MIME_TYPE, MAX_RECORDS, MAX_PAYLOAD_BYTES } from "../../../packages/nfc/src";
import { HANDLE, ascii, uriRec, mimeRec, textRec } from "./helpers";

const link = (u: string) => { const m = /^https:\/\/app\.test\.kiorly\.com\/t\/([A-Za-z0-9_-]+)$/.exec(u); return m ? m[1]! : null; };
const run = (records: unknown) => parseRecords(records, link);

describe("NDEF record parsing: only a Kiorly handle is ever accepted", () => {
  it("MIME record with the Kiorly type carries the handle", () => { expect(NFC_MIME_TYPE).toBe("application/vnd.kiorly.handle"); expect(run([mimeRec(HANDLE)])).toEqual({ ok: true, handle: HANDLE, source: "mime" }); });
  it("URI record: https prefix 0x04, resolved through the link port", () => {
    expect(run([uriRec(4, `app.test.kiorly.com/t/${HANDLE}`)])).toEqual({ ok: true, handle: HANDLE, source: "uri" });
    expect(run([uriRec(0, `https://app.test.kiorly.com/t/${HANDLE}`)])).toEqual({ ok: true, handle: HANDLE, source: "uri" });
  });
  it("unknown prefix codes, http prefixes and foreign links are refused", () => {
    expect(run([uriRec(0x05, "x")])).toEqual({ ok: false, code: "NO_HANDLE" });
    expect(run([uriRec(3, `app.test.kiorly.com/t/${HANDLE}`)])).toEqual({ ok: false, code: "NO_HANDLE" });
    expect(run([uriRec(4, `evil.example.com/t/${HANDLE}`)])).toEqual({ ok: false, code: "NO_HANDLE" });
  });
  it("only the https prefix and the bare form reach the link port, even for a permissive port; a throwing port is no handle", () => {
    const any = (u: string) => { const m = /\/t\/([A-Za-z0-9_-]+)$/.exec(u); return m ? m[1]! : null; };
    for (const code of [1, 2, 3, 5, 0x23]) expect(parseRecords([uriRec(code, `app.test.kiorly.com/t/${HANDLE}`)], any)).toEqual({ ok: false, code: "NO_HANDLE" });
    expect(parseRecords([uriRec(4, `app.test.kiorly.com/t/${HANDLE}`)], any).ok).toBe(true);
    expect(parseRecords([uriRec(4, `app.test.kiorly.com/t/${HANDLE}`)], () => { throw new Error("x " + HANDLE); })).toEqual({ ok: false, code: "NO_HANDLE" });
    expect(parseRecords([{ tnf: 1, type: "U", payload: new Uint8Array(0) }], any)).toEqual({ ok: false, code: "NO_HANDLE" });
  });
  it("without a link port URI records give nothing", () => { expect(parseRecords([uriRec(4, `app.test.kiorly.com/t/${HANDLE}`)], undefined)).toEqual({ ok: false, code: "NO_HANDLE" }); });
  it("text, unknown MIME types and other record kinds are ignored, never exposed", () => {
    expect(run([textRec("Patient Jane Doe"), mimeRec(HANDLE)])).toEqual({ ok: true, handle: HANDLE, source: "mime" });
    expect(run([textRec("Patient Jane Doe")])).toEqual({ ok: false, code: "NO_HANDLE" });
    expect(run([mimeRec(HANDLE, "text/plain")])).toEqual({ ok: false, code: "NO_HANDLE" });
    expect(run([{ tnf: 4, type: "x", payload: ascii(HANDLE) }])).toEqual({ ok: false, code: "NO_HANDLE" });
    expect(run([{ tnf: 3, type: NFC_MIME_TYPE, payload: ascii(HANDLE) }])).toEqual({ ok: false, code: "NO_HANDLE" });
  });
  it("handle shape: 20 to 64 handle characters, never digits only, ASCII only", () => {
    for (const bad of ["short", "a".repeat(19), "a".repeat(65), "01234567890123456789", "has space aaaaaaaaaaaaaaaa", "ünicode_aaaaaaaaaaaaaaaaa"]) expect(run([mimeRec(bad)])).toEqual({ ok: false, code: "NO_HANDLE" });
    for (const ok of ["a".repeat(20), "Z".repeat(64), "a-b_c".repeat(8)]) expect(run([mimeRec(ok)]).ok).toBe(true);
    expect(run([{ tnf: 2, type: NFC_MIME_TYPE, payload: Uint8Array.from([0xc3, 0xbc, ...ascii("a".repeat(20))]) }])).toEqual({ ok: false, code: "NO_HANDLE" });
  });
  it("two different handles are ambiguous; the same handle twice is fine", () => {
    expect(run([mimeRec(HANDLE), mimeRec("tag_ZZZZZZZZZZZZZZZZZZZZ")])).toEqual({ ok: false, code: "AMBIGUOUS" });
    expect(run([mimeRec(HANDLE), uriRec(4, `app.test.kiorly.com/t/${HANDLE}`)])).toEqual({ ok: true, handle: HANDLE, source: "mime" });
    expect(run([mimeRec(HANDLE), mimeRec(HANDLE)]).ok).toBe(true);
  });
  it("size caps: records, payload bytes", () => {
    expect(MAX_RECORDS).toBe(4); expect(MAX_PAYLOAD_BYTES).toBe(512);
    expect(run([mimeRec(HANDLE), textRec("a"), textRec("b"), textRec("c")]).ok).toBe(true);
    expect(run([mimeRec(HANDLE), textRec("a"), textRec("b"), textRec("c"), textRec("d")])).toEqual({ ok: false, code: "TOO_LARGE" });
    expect(run([{ tnf: 1, type: "T", payload: new Uint8Array(513) }, mimeRec(HANDLE)])).toEqual({ ok: false, code: "TOO_LARGE" });
    expect(run([{ tnf: 1, type: "T", payload: new Uint8Array(512) }, mimeRec(HANDLE)]).ok).toBe(true);
  });
  it("malformed input is refused with a code", () => {
    for (const v of [null, undefined, "x", 5, {}]) expect(run(v)).toEqual({ ok: false, code: "BAD_SHAPE" });
    expect(run([])).toEqual({ ok: false, code: "NO_HANDLE" });
    for (const r of [null, "x", { tnf: 2 }, { tnf: "2", type: NFC_MIME_TYPE, payload: ascii(HANDLE) }, { tnf: 2, type: NFC_MIME_TYPE, payload: "abc" }]) expect(run([r])).toEqual({ ok: false, code: "BAD_SHAPE" });
  });
  it("results carry a code, never tag content", () => {
    expect(JSON.stringify(run([textRec("Patient Jane Doe"), mimeRec("john@example.com")]))).not.toMatch(/Jane|john|example/);
  });
});
