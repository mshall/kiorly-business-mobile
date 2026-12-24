import { SHARE_POLICY, ShareError, buildShareLink, buildSharePayload, createShareSender, createMessages, validateMintRequest, SHARE_ROUTE, SHARE_LOCALES, isShareError } from "../../../packages/secure-sharing/src";
import { CODE, HOSTS, SHARE_ID, baseReq, clinicalReq, fakeTransport, linkOptions, okMint, resolver } from "./helpers";

const mk = (over: Parameters<typeof fakeTransport>[0] = {}, enabled = true) => {
  const f = fakeTransport(over);
  return { ...f, sender: createShareSender({ transport: f.t, buildLink: resolver.build, linkOptions, isEnabled: () => enabled }) };
};
const code = (e: unknown) => (isShareError(e) ? e.code : "NOT_SHARE_ERROR");
const fails = async (p: Promise<unknown>) => { try { await p; return "no error"; } catch (e) { return code(e); } };

describe("link shape goes only through the deep-links builder", () => {
  it("builds https and scheme links that carry only the opaque handle", () => {
    expect(buildShareLink(resolver.build, SHARE_ID, linkOptions)).toBe(`https://app.test.kiorly.com/s/${SHARE_ID}`);
    expect(buildShareLink(resolver.build, SHARE_ID, { via: "scheme" })).toBe(`kiorly://s/${SHARE_ID}`);
  });
  it("round trip: the resolver turns the link back into the in-app route, signed-out friendly, and rejects smuggled parts", () => {
    const web = buildShareLink(resolver.build, SHARE_ID, linkOptions);
    expect(resolver.resolve(web, { hosts: HOSTS })).toMatchObject({ kind: "share", route: `/shared/${SHARE_ID}`, requiresSignIn: false });
    // a query is never read, so nothing in it can reach the route
    expect(JSON.stringify(resolver.resolve(`${web}?code=${CODE}`, { hosts: HOSTS }))).not.toContain(CODE);
    expect(resolver.resolve(`https://evil.example/s/${SHARE_ID}`, { hosts: HOSTS }).route).toBe("/");
    expect(resolver.resolve(`https://app.test.kiorly.com/s/${CODE}`, { hosts: HOSTS }).route).toBe("/");
    expect(resolver.resolve("https://app.test.kiorly.com/s/shr_../../etc", { hosts: HOSTS }).route).toBe("/");
  });
  it("refuses a bad handle, a null builder result and any builder output that is not a plain handle link", () => {
    const err = (b: Parameters<typeof buildShareLink>[0], id = SHARE_ID) => { try { buildShareLink(b, id, linkOptions); return "built"; } catch (e) { return code(e); } };
    expect(err(resolver.build, "not-an-id")).toBe("SHARE_LINK_INVALID");
    expect(err(resolver.build, CODE)).toBe("SHARE_LINK_INVALID");
    expect(err(() => null)).toBe("SHARE_LINK_INVALID");
    expect(err(() => { throw new Error("x"); })).toBe("SHARE_LINK_INVALID");
    expect(err(() => `https://h.test/s/${SHARE_ID}?c=1`)).toBe("SHARE_LINK_INVALID");
    expect(err(() => `https://h.test/s/${SHARE_ID}#c`)).toBe("SHARE_LINK_INVALID");
    expect(err(() => `https://u:p@h.test/s/${SHARE_ID}`)).toBe("SHARE_LINK_INVALID");
    expect(err(() => `https://h.test/other/${SHARE_ID}`)).toBe("SHARE_LINK_INVALID");
    expect(err(() => `https://h.test/s/${SHARE_ID} `)).toBe("SHARE_LINK_INVALID");
    expect(err(() => `https://h.test/s/${SHARE_ID}`)).toBe("built");
  });
  it("SHARE_ROUTE is an id route of the deep-links model and the build uses its first head", () => {
    expect(SHARE_ROUTE.heads[0]).toBe("s");
    expect(resolver.kinds).toContain("share");
    expect(resolver.build("share", { id: CODE }, linkOptions)).toBeNull();
  });
});

describe("create", () => {
  it("returns the link, the one-time code (grouped), generic share-sheet content, and sends the request body as given", async () => {
    const { sender, calls } = mk();
    const s = await sender.create(baseReq);
    expect(calls.mint).toEqual([baseReq]);
    expect(s.link).toBe(`https://app.test.kiorly.com/s/${SHARE_ID}`);
    expect(s.link.toUpperCase()).not.toContain(CODE);
    const shown = s.code.reveal();
    expect(shown.replace(/-/g, "")).toBe(CODE);
    expect(shown).toMatch(/^(\w{4}-){6}\w{2}$/);
    expect(() => s.code.reveal()).toThrow("SHARE_SECRET_CONSUMED");
    expect(s.code.consumed).toBe(true);
  });
  it("the code never appears when the share object or the secret is printed, serialised or inspected", async () => {
    const { sender } = mk(); const s = await sender.create(baseReq);
    const text = [String(s.code), `${s.code}`, JSON.stringify(s), JSON.stringify({ s }), require("util").inspect(s, { depth: 5 })].join("|");
    expect(text).not.toContain(CODE); expect(text).not.toContain(CODE.slice(0, 8)); expect(text).toContain("[secret]");
  });
  it("share sheet content is a fixed sentence plus the link, in all four languages, with no code, category or expiry", async () => {
    const { sender } = mk(); const s = await sender.create(baseReq);
    for (const l of SHARE_LOCALES) {
      const p = s.sharePayload(l);
      expect(p.url).toBe(s.link);
      expect(p.message).toBe(createMessages(l)("share.sheet_message"));
      expect(JSON.stringify(p)).not.toContain(CODE);
    }
    expect(buildSharePayload(s.link, "en").message).toMatch(/access code/);
  });
  it("refuses early: ttl and access bounds, recipient for clinical, bad ids and enums (same limits as the server)", async () => {
    const { sender, calls } = mk();
    expect(await fails(sender.create({ ...baseReq, ttlSeconds: SHARE_POLICY.general.maxTtlSeconds + 1 }))).toBe("SHARE_TTL_INVALID");
    expect(await fails(sender.create({ ...baseReq, ttlSeconds: 59 }))).toBe("SHARE_TTL_INVALID");
    expect(await fails(sender.create({ ...baseReq, maxAccesses: 21 }))).toBe("SHARE_ACCESS_LIMIT_INVALID");
    expect(await fails(sender.create({ ...clinicalReq, ttlSeconds: SHARE_POLICY.clinical.maxTtlSeconds + 1 }))).toBe("SHARE_TTL_INVALID");
    expect(await fails(sender.create({ ...clinicalReq, maxAccesses: 6 }))).toBe("SHARE_ACCESS_LIMIT_INVALID");
    expect(await fails(sender.create({ ...clinicalReq, recipientRef: undefined }))).toBe("SHARE_RECIPIENT_REQUIRED");
    expect(await fails(sender.create({ ...baseReq, resourceRef: "a b" }))).toBe("SHARE_INVALID_REQUEST");
    expect(await fails(sender.create({ ...baseReq, recipientRef: "+201000000000" }))).toBe("SHARE_INVALID_REQUEST");
    expect(await fails(sender.create({ ...baseReq, category: "lab" as never }))).toBe("SHARE_INVALID_REQUEST");
    expect(await fails(sender.create(null as never))).toBe("SHARE_INVALID_REQUEST");
    expect(calls.mint).toHaveLength(0);
    expect(() => validateMintRequest({ ...baseReq, ttlSeconds: 3600, maxAccesses: 2 })).not.toThrow();
  });
  it("refuses a response that breaks the contract: unknown key, clinical without verification, wrong id or code, too many accesses", async () => {
    for (const bad of [okMint({ extra: "name" }), okMint({ shareId: "x" }), okMint({ secret: "short" }), okMint({ maxAccesses: 99 }), okMint({ expiresAt: -1 }), null, [], "text"]) {
      const { sender } = mk({ mint: () => bad as never });
      expect(await fails(sender.create(baseReq))).toBe("SHARE_BAD_RESPONSE");
    }
    const { sender } = mk({ mint: () => okMint({ requiresRecipientVerification: false }) });
    expect(await fails(sender.create(clinicalReq))).toBe("SHARE_BAD_RESPONSE");
    const ok = mk({ mint: () => okMint({ requiresRecipientVerification: true, maxAccesses: 3 }) });
    expect((await ok.sender.create(clinicalReq)).requiresRecipientVerification).toBe(true);
  });
  it("a builder that would put the code into the link is refused", async () => {
    const f = fakeTransport();
    const sender = createShareSender({ transport: f.t, buildLink: (_k, a) => `https://${CODE.toLowerCase()}.test/s/${a!.id}`, linkOptions, isEnabled: () => true });
    expect(await fails(sender.create(baseReq))).toBe("SHARE_LINK_INVALID");
  });
  it("a transport failure carries no detail", async () => {
    const { sender } = mk({ mint: () => { throw new Error("PHI in server message: Jane Doe 0100000000"); } });
    try { await sender.create(baseReq); throw new Error("no"); } catch (e) { expect(code(e)).toBe("SHARE_TRANSPORT_FAILED"); expect(String((e as Error).message)).not.toMatch(/Jane|0100/); }
  });
  it("kill switch off refuses create but never revoke", async () => {
    const { sender, calls } = mk({}, false);
    expect(await fails(sender.create(baseReq))).toBe("SHARE_DISABLED");
    expect(calls.mint).toHaveLength(0);
    expect(await sender.revoke(SHARE_ID)).toBe(true);
    expect(calls.revoke).toEqual([SHARE_ID]);
  });
});

describe("revoke", () => {
  it("validates the handle and the answer; the package has no way to bring a share back", async () => {
    const { sender, calls } = mk();
    expect(await fails(sender.revoke("nope"))).toBe("SHARE_INVALID_REQUEST");
    expect(calls.revoke).toHaveLength(0);
    for (const bad of [{ v: 1, revoked: false }, { v: 1 }, { v: 1, revoked: true, extra: 1 }, null]) {
      expect(await fails(mk({ revoke: () => bad as never }).sender.revoke(SHARE_ID))).toBe("SHARE_BAD_RESPONSE");
    }
    expect(await fails(mk({ revoke: () => { throw new Error("x"); } }).sender.revoke(SHARE_ID))).toBe("SHARE_TRANSPORT_FAILED");
    expect("unrevoke" in sender || "restore" in sender).toBe(false);
  });
});

it("ShareError carries only a code", () => { const e = new ShareError("SHARE_BAD_RESPONSE"); expect(e.message).toBe("SHARE_BAD_RESPONSE"); expect(e.messageKey).toBe("share.error_generic"); });
