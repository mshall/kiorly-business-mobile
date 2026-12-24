import * as fs from "fs";
import * as path from "path";
import {
  SEARCH_FLAG_KEY, SEARCH_VERSION, isSearchEnabled, queryLengthBucket, countBucket, latencyBucket, mergeProviderHits, rankItems, tokenize,
  type SearchProvider, type ProviderSearchRequest, type ProviderSearchResponse, type ProviderHit, type OpaqueHitId, type SearchTelemetryEvent, type FederatedSearchResult,
} from "../../../packages/search/src";

const oid = (s: string) => s as OpaqueHitId;
const hit = (product: string, id: string, title: string, score?: number): ProviderHit => ({ id: oid(id), product, group: "patients", title, target: { routeKey: "patient.open", params: { id: oid(id) } }, ...(score !== undefined ? { score } : {}) });

/** A fake product provider: searches only the rows the product handed it, nothing else. */
function localProvider(product: string, rows: readonly { id: string; name: string }[], allowed = true): SearchProvider {
  return {
    product, groups: ["patients"],
    availability: () => (allowed ? "ALLOWED" : "DENIED"),
    async search(req: ProviderSearchRequest): Promise<ProviderSearchResponse> {
      if (!allowed) return { product, status: "DENIED", hits: [] };
      const ranked = rankItems(req.rawQuery, rows.map((r) => ({ id: r.id, fields: [{ name: "name", text: r.name }] })), { limit: req.limit });
      return { product, status: "OK", hits: ranked.map((h) => hit(product, h.item.id, h.item.fields[0]!.text, h.score)) };
    },
  };
}

describe("kill switch", () => {
  test("key and default", () => {
    expect(SEARCH_FLAG_KEY).toBe("kuxf.search");
    expect(isSearchEnabled(undefined)).toBe(true);
    expect(isSearchEnabled(null)).toBe(true);
    expect(isSearchEnabled(true)).toBe(true);
    expect(isSearchEnabled(false)).toBe(false);
  });
  test("version constant matches package.json", () => {
    expect(SEARCH_VERSION).toBe(JSON.parse(fs.readFileSync(path.join(__dirname, "../../../packages/search/package.json"), "utf8")).version);
  });
});

describe("federation contract", () => {
  test("a provider searches only its own rows and returns opaque ids", async () => {
    const clinic = localProvider("clinic", [{ id: "c1", name: "Amal Samir" }, { id: "c2", name: "Omar Nabil" }]);
    const lab = localProvider("lab", [{ id: "l1", name: "Amal Samir" }]);
    const req: ProviderSearchRequest = { rawQuery: "amal", tokens: tokenize("amal"), locale: "en", limit: 10 };
    const [a, b] = await Promise.all([clinic.search(req, {}), lab.search(req, {})]);
    expect(a.hits.map((h) => h.id)).toEqual(["c1"]);
    expect(b.hits.map((h) => h.id)).toEqual(["l1"]);
    expect(a.hits.every((h) => h.product === "clinic")).toBe(true);
  });
  test("a denied provider returns nothing and does not affect another", async () => {
    const denied = localProvider("radiology", [{ id: "r1", name: "Amal" }], false);
    const ok = localProvider("clinic", [{ id: "c1", name: "Amal" }]);
    const req: ProviderSearchRequest = { rawQuery: "amal", tokens: ["amal"], locale: "ar", limit: 5 };
    const sections = await Promise.all([denied, ok].map(async (p) => ({ ...(await p.search(req, {})) })));
    const result: FederatedSearchResult = { sections: sections.map((s) => ({ product: s.product, status: s.status, hits: s.hits })) };
    expect(result.sections.map((s) => [s.product, s.status, s.hits.length])).toEqual([["radiology", "DENIED", 0], ["clinic", "OK", 1]]);
    expect(await denied.availability({})).toBe("DENIED");
  });
});

describe("merging local results", () => {
  const clinic = { product: "clinic", hits: [hit("clinic", "c1", "A", 0.9), hit("clinic", "c2", "B", 0.5)] };
  const lab = { product: "lab", hits: [hit("lab", "c1", "A", 0.7), hit("lab", "l2", "C", 0.6)] };
  const pharmacy = { product: "pharmacy", hits: [hit("pharmacy", "p1", "D", 0.95)] };
  test("interleave: round robin by product id, order of the lists is irrelevant", () => {
    const a = mergeProviderHits([lab, pharmacy, clinic]).map((m) => `${m.product}:${m.hit.id}`);
    const b = mergeProviderHits([clinic, lab, pharmacy]).map((m) => `${m.product}:${m.hit.id}`);
    expect(a).toEqual(["clinic:c1", "lab:c1", "pharmacy:p1", "clinic:c2", "lab:l2"]);
    expect(b).toEqual(a);
  });
  test("the same opaque id in two products stays two hits (no cross-product linking)", () => {
    expect(mergeProviderHits([clinic, lab]).filter((m) => m.hit.id === "c1").map((m) => m.product)).toEqual(["clinic", "lab"]);
  });
  test("score strategy: by score, ties by product then id", () => {
    expect(mergeProviderHits([clinic, lab, pharmacy], { strategy: "score" }).map((m) => `${m.product}:${m.hit.id}`)).toEqual(["pharmacy:p1", "clinic:c1", "lab:c1", "lab:l2", "clinic:c2"]);
    const tie = [{ product: "b", hits: [hit("b", "x", "t", 1)] }, { product: "a", hits: [hit("a", "y", "t", 1)] }];
    expect(mergeProviderHits(tie, { strategy: "score" }).map((m) => m.product)).toEqual(["a", "b"]);
  });
  test("per-product cap and limit", () => {
    expect(mergeProviderHits([clinic, lab], { perProductCap: 1 }).map((m) => m.hit.id)).toEqual(["c1", "c1"]);
    expect(mergeProviderHits([clinic, lab], { limit: 3 }).length).toBe(3);
    expect(mergeProviderHits([])).toEqual([]);
  });
});

describe("telemetry has no room for personal data", () => {
  test("buckets, not values", () => {
    expect([0, 1, 2, 3, 4, 7, 8, 100].map(queryLengthBucket)).toEqual(["1", "1", "2-3", "2-3", "4-7", "4-7", "8+", "8+"]);
    expect([0, 1, 3, 4, 10, 11].map(countBucket)).toEqual(["0", "1-3", "1-3", "4-10", "4-10", "11+"]);
    expect([0, 99, 100, 299, 300, 999, 1000].map(latencyBucket)).toEqual(["<100ms", "<100ms", "100-300ms", "100-300ms", "300-1000ms", "300-1000ms", ">1s"]);
  });
  test("an event type cannot carry a query, token, title or id (compile-time)", () => {
    const ok: SearchTelemetryEvent = { name: "search.completed", queryLength: "4-7", resultCount: "1-3", latency: "<100ms", locale: "ar" };
    // @ts-expect-error a query field is not part of the event
    const bad1: SearchTelemetryEvent = { ...ok, query: "amal" };
    // @ts-expect-error a title field is not part of the event
    const bad2: SearchTelemetryEvent = { ...ok, title: "Amal Samir" };
    // @ts-expect-error a raw count is not allowed, only a bucket
    const bad3: SearchTelemetryEvent = { ...ok, resultCount: 3 };
    // @ts-expect-error an id is not allowed
    const bad4: SearchTelemetryEvent = { ...ok, id: "c1" };
    expect([ok, bad1, bad2, bad3, bad4].length).toBe(5);
  });
  test("a plain string is not an OpaqueHitId (compile-time)", () => {
    // @ts-expect-error opaque ids must be minted explicitly by the product
    const h: ProviderHit = { id: "c1", product: "clinic", group: "g", title: "t", target: { routeKey: "r" } };
    expect(h.id).toBe("c1");
  });
});

describe("package hygiene", () => {
  const root = path.join(__dirname, "../../../packages/search");
  const files: string[] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".ts") && files.push(path.join(d, e.name))));
  walk(path.join(root, "src"));
  test("zero runtime dependencies and no peer dependencies", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(pkg.peerDependencies ?? {}).toEqual({});
  });
  test("source imports only from inside the package", () => {
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      for (const m of src.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)) expect({ f, spec: m[1]!.startsWith(".") }).toEqual({ f, spec: true });
    }
  });
  test("no clock, randomness, network, storage, console or timers in the source", () => {
    const banned = /\b(Date\.now|new Date|Math\.random|fetch\(|XMLHttpRequest|localStorage|AsyncStorage|console\.|setTimeout|setInterval|process\.env|require\()/;
    for (const f of files) {
      const code = fs.readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n");
      expect({ f, hit: banned.exec(code)?.[0] ?? null }).toEqual({ f, hit: null });
    }
  });
  test("no Marketplace, vendor-SDK or other Kiorly package import", () => {
    for (const f of files) for (const m of fs.readFileSync(f, "utf8").matchAll(/(?:from|import)\s+["']([^"']+)["']/g)) expect(m[1]).not.toMatch(/marketplace|@kiorly|expo|react/i);
  });
});
