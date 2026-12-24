import { rankItems, scoreItem, prepareQuery, MATCH_SCORES, type RankableItem } from "../../../packages/search/src";
import { buildHits } from "@/lib/search";

const person = (id: string, name: string, extra: Record<string, string> = {}, signals?: RankableItem["signals"]): RankableItem => ({
  id, fields: [{ name: "name", text: name }, ...Object.entries(extra).map(([k, v]) => ({ name: k, text: v }))], ...(signals ? { signals } : {}),
});
const ids = (r: { item: { id: string } }[]) => r.map((x) => x.item.id);

// Synthetic fixtures only: invented names and numbers, opaque ids.
const PEOPLE: RankableItem[] = [
  person("a1", "أحمد محمد علي", { mrn: "MRN-0001", phone: "+20 100 000 0001" }),
  person("a2", "احمد حسن", { mrn: "MRN-0002" }),
  person("a3", "Ahmed Hassan", { mrn: "MRN-0003" }),
  person("a4", "Mohamed Ali", { mrn: "MRN-0004" }),
  person("a5", "محمد على", { mrn: "MRN-0005" }),
  person("a6", "José Núñez", { mrn: "MRN-0006" }),
  person("a7", "Hélène Dubois", { mrn: "MRN-0007" }),
  person("a8", "Fatma Elzahraa", { mrn: "MRN-0008" }),
];

describe("matching tiers", () => {
  test("exact beats prefix beats fuzzy beats substring", () => {
    const items = [person("sub", "xxmohamedxx"), person("fz", "mohamad"), person("pf", "mohamedali"), person("ex", "mohamed")];
    const r = rankItems("mohamed", items, { explain: true });
    expect(ids(r)).toEqual(["ex", "pf", "fz", "sub"]);
    expect(r.map((h) => h.matches?.[0]?.kind)).toEqual(["EXACT", "PREFIX", "FUZZY", "SUBSTRING"]);
  });
  test("a shorter candidate token ranks higher for the same prefix", () => {
    expect(ids(rankItems("moh", [person("long", "mohammed-abdelrahman"), person("short", "mohab")]))).toEqual(["short", "long"]);
  });
  test("score bands never overlap", () => {
    const { PREFIX_BASE, PREFIX_SPAN, FUZZY_D1, FUZZY_D2, FUZZY_PREFIX_D1, FUZZY_PREFIX_D2, SUBSTRING, EXACT } = MATCH_SCORES;
    expect(PREFIX_BASE + PREFIX_SPAN).toBeLessThan(EXACT);
    expect(PREFIX_BASE).toBeGreaterThan(FUZZY_D1);
    expect(FUZZY_D1).toBeGreaterThan(FUZZY_PREFIX_D1);
    expect(FUZZY_PREFIX_D1).toBeGreaterThan(FUZZY_D2);
    expect(FUZZY_D2).toBeGreaterThan(FUZZY_PREFIX_D2);
    expect(FUZZY_PREFIX_D2).toBeGreaterThan(SUBSTRING);
  });
  test("prefix works as you type (one letter)", () => {
    expect(ids(rankItems("ah", PEOPLE))).toEqual(["a3", "a8"]); // a8 only through the weakest substring tier
    expect(ids(rankItems("ا", PEOPLE))).toEqual(expect.arrayContaining(["a1", "a2"]));
  });
  test("no match returns nothing; empty query returns nothing", () => {
    expect(rankItems("zzzzzz", PEOPLE)).toEqual([]);
    expect(rankItems("", PEOPLE)).toEqual([]);
    expect(rankItems("   ", PEOPLE)).toEqual([]);
  });
});

describe("Arabic and mixed-script behaviour", () => {
  test("variant spellings find the same person", () => {
    expect(ids(rankItems("احمد", PEOPLE)).slice(0, 2).sort()).toEqual(["a1", "a2"]);
    expect(ids(rankItems("أحمد", PEOPLE)).slice(0, 2).sort()).toEqual(["a1", "a2"]);
    expect(ids(rankItems("محمد علي", PEOPLE))).toEqual(expect.arrayContaining(["a1", "a5"]));
  });
  test("diacritics and digits in the query", () => {
    expect(ids(rankItems("مُحَمَّد", PEOPLE))).toContain("a5");
    expect(ids(rankItems("MRN-٠٠٠٤", PEOPLE))[0]).toBe("a4");
    expect(ids(rankItems("٠٠٠٦", PEOPLE))).toContain("a6");
  });
  test("accent-insensitive Latin", () => {
    expect(ids(rankItems("jose nunez", PEOPLE))).toEqual(["a6"]);
    expect(ids(rankItems("helene", PEOPLE))).toEqual(["a7"]);
  });
  test("typos: transposition, missing letter, wrong letter", () => {
    expect(ids(rankItems("ahmde", PEOPLE))).toContain("a3");
    expect(ids(rankItems("mohmed", PEOPLE))).toContain("a4");
    expect(ids(rankItems("hasan", PEOPLE))).toContain("a3");
  });
  test("short tokens get no typo tolerance", () => {
    expect(rankItems("ahd", [person("x", "ahmed")])).toEqual([]);
    expect(rankItems("ahd", [person("x", "ahd")]).length).toBe(1);
  });
  test("fuzzy can be switched off", () => {
    expect(rankItems("ahmde", PEOPLE, { fuzzy: false })).toEqual([]);
    expect(rankItems("ahmde", PEOPLE, { maxEdits: 0 })).toEqual([]);
  });
  test("a query typed in one script does not match the other script (no transliteration claim)", () => {
    expect(rankItems("zzz", [person("x", "أحمد")])).toEqual([]);
    expect(rankItems("ahmed", [person("x", "أحمد")])).toEqual([]);
  });
});

describe("multi-token queries", () => {
  test("all tokens must match by default, any with mode any", () => {
    expect(ids(rankItems("ahmed hassan", PEOPLE))).toEqual(["a3"]);
    expect(ids(rankItems("ahmed ali", PEOPLE))).toEqual([]);
    expect(ids(rankItems("ahmed ali", PEOPLE, { mode: "any" }))).toEqual(expect.arrayContaining(["a3", "a4"]));
  });
  test("token order does not matter", () => {
    expect(ids(rankItems("hassan ahmed", PEOPLE))).toEqual(["a3"]);
  });
  test("a query spanning two tokens falls back to substring", () => {
    expect(ids(rankItems("ed has", PEOPLE))).toEqual(["a3"]);
  });
  test("field weights shift ordering", () => {
    const items = [person("byname", "gamma", { code: "x" }), person("bycode", "delta", { code: "gamma" })];
    expect(ids(rankItems("gamma", items))).toEqual(["bycode", "byname"]); // equal scores: title order
    expect(ids(rankItems("gamma", items, { fieldWeights: { name: 1.5 } }))).toEqual(["byname", "bycode"]);
    expect(ids(rankItems("gamma", items, { fieldWeights: { code: 0.5 } }))).toEqual(["byname", "bycode"]);
  });
  test("a zero weight disables a field", () => {
    expect(rankItems("gamma", [person("i", "delta", { code: "gamma" })], { fieldWeights: { code: 0 } }).length).toBe(1);
    expect(rankItems("gamma", [person("i", "delta", { code: "gamma" })], { fieldWeights: { code: 0 } })[0]!.score).toBe(0);
  });
});

describe("recency and frequency boosts (caller-supplied inputs)", () => {
  const NOW = 1_800_000_000_000;
  const day = 86_400_000;
  const base = [person("old", "Sara Ahmed", {}, { lastUsedAt: NOW - 90 * day, useCount: 1 }), person("new", "Sara Ahmed", {}, { lastUsedAt: NOW - day, useCount: 15 }), person("none", "Sara Ahmed")];
  test("recent and frequent items rise among equal text matches", () => {
    expect(ids(rankItems("sara", base, { now: NOW }))).toEqual(["new", "old", "none"]);
  });
  test("without now there is no recency (no hidden clock); frequency still counts", () => {
    const r = rankItems("sara", [person("a", "Sara", {}, { lastUsedAt: NOW, useCount: 0 }), person("b", "Sara", {}, { useCount: 10 })]);
    expect(ids(r)).toEqual(["b", "a"]);
  });
  test("boost is bounded by maxBoost and never creates a match", () => {
    const r = rankItems("sara", base, { now: NOW, maxBoost: 0.15 });
    for (const h of r) expect(h.score / h.textScore).toBeLessThanOrEqual(1.15 + 1e-6);
    expect(rankItems("qqqqqq", base, { now: NOW, maxBoost: 5 })).toEqual([]);
  });
  test("maxBoost 0 disables boosts and ties fall back to id", () => {
    expect(ids(rankItems("sara", base, { now: NOW, maxBoost: 0 }))).toEqual(["new", "none", "old"]);
  });
  test("ignores non-finite signals", () => {
    const r = rankItems("sara", [person("x", "Sara", {}, { lastUsedAt: NaN, useCount: Infinity })], { now: NOW });
    expect(Number.isFinite(r[0]!.score)).toBe(true);
  });
  test("a huge boost cannot lift a prefix above an exact match by more than the cap", () => {
    const exact = person("exact", "sara"), prefix = person("prefix", "sarahanan", {}, { lastUsedAt: NOW, useCount: 100 });
    const r = rankItems("sara", [exact, prefix], { now: NOW, maxBoost: 0 });
    expect(ids(r)).toEqual(["exact", "prefix"]);
  });
});

describe("deterministic ordering", () => {
  const dupes = [person("b", "Same Name"), person("a", "Same Name"), person("c", "Same Name"), person("0", "Same Name")];
  test("ties break by normalised title, then opaque id", () => {
    expect(ids(rankItems("same", dupes))).toEqual(["0", "a", "b", "c"]);
    const mixed = [person("z", "Zed Same"), person("y", "Abe Same")];
    expect(ids(rankItems("same", mixed))).toEqual(["y", "z"]);
  });
  test("result is independent of input order (200 random permutations)", () => {
    const expected = ids(rankItems("ahmed", PEOPLE));
    let seed = 99;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    for (let n = 0; n < 200; n++) {
      const shuffled = [...PEOPLE].sort(() => rnd() - 0.5);
      expect(ids(rankItems("ahmed", shuffled))).toEqual(expected);
    }
  });
  test("identical id and title keep input position", () => {
    const twin = [person("t", "Twin", { k: "1" }), person("t", "Twin", { k: "2" })];
    expect(rankItems("twin", twin).map((h) => h.item.fields[1]!.text)).toEqual(["1", "2"]);
  });
  test("ordering does not use the locale", () => {
    const orig = String.prototype.localeCompare;
    String.prototype.localeCompare = () => { throw new Error("localeCompare must not be used"); };
    try { expect(ids(rankItems("same", dupes))).toEqual(["0", "a", "b", "c"]); } finally { String.prototype.localeCompare = orig; }
  });
  test("limit applies after ordering", () => {
    expect(ids(rankItems("same", dupes, { limit: 2 }))).toEqual(["0", "a"]);
    expect(rankItems("same", dupes, { limit: 0 })).toEqual([]);
  });
  test("scores are rounded to 9 decimals", () => {
    for (const h of rankItems("ahmed", PEOPLE)) expect(Math.round(h.score * 1e9) / 1e9).toBe(h.score);
  });
});

describe("explanations carry no text", () => {
  test("only indexes, field names and kinds", () => {
    const r = rankItems("ahmed hassan", PEOPLE, { explain: true });
    const json = JSON.stringify(r[0]!.matches);
    expect(json).not.toMatch(/ahmed|hassan/i);
    expect(r[0]!.matches![0]).toEqual(expect.objectContaining({ queryIndex: expect.any(Number), field: "name", kind: "EXACT" }));
  });
});

describe("prepared query", () => {
  test("scoreItem equals rankItems text score", () => {
    const q = prepareQuery("hassan");
    const s = scoreItem(q, PEOPLE[2]!);
    expect(s).not.toBeNull();
    expect(rankItems("hassan", [PEOPLE[2]!])[0]!.textScore).toBe(Math.round(s!.score * 1e9) / 1e9);
  });
});

// ORACLE: the Clinic web pick-list filter (`apps/web/src/lib/pick-list-utils.ts` `filterPickListItems`, case-insensitive contains on label, hint and value),
// copied verbatim as a reference. Every row it accepts must still be found by `rankItems` (recall is not allowed to regress when a product adopts the package).
describe("oracle: Clinic pick-list contains filter", () => {
  interface PickListItem { value: string; label: string; hint?: string }
  const oracleFilter = (items: PickListItem[], query: string) => {
    const t = query.trim().toLowerCase();
    if (!t) return items;
    return items.filter((i) => i.label.toLowerCase().includes(t) || (i.hint?.toLowerCase().includes(t) ?? false) || i.value.toLowerCase().includes(t));
  };
  const ITEMS: PickListItem[] = [
    { value: "c1", label: "Al Nour Clinic", hint: "Cairo" }, { value: "c2", label: "عيادة النور", hint: "القاهرة" }, { value: "c3", label: "Dental Care Plus", hint: "Giza" },
    { value: "c4", label: "Clinique Étoile", hint: "Alexandria" }, { value: "c5", label: "Clínica Sol", hint: "Madrid" }, { value: "x9", label: "Radiology Hub" }, { value: "C-77", label: "Lab-West" },
  ];
  const QUERIES = ["al nour", "nour", "AL", "clinic", "care p", "giza", "cairo", "عيادة", "النور", "القاهرة", "dent", "x9", "c-77", "lab", "west", "hub", "sol", "nic", "ex", "radiology hub"];
  const toRankable = (i: PickListItem): RankableItem => ({ id: i.value, fields: [{ name: "label", text: i.label }, ...(i.hint ? [{ name: "hint", text: i.hint }] : []), { name: "value", text: i.value }] });
  test.each(QUERIES)("recall superset for %p", (q) => {
    const want = oracleFilter(ITEMS, q).map((i) => i.value);
    const got = ids(rankItems(q, ITEMS.map(toRankable), { fuzzy: false, mode: "all" }));
    for (const v of want) expect(got).toContain(v);
  });
  test("accent and variant queries the oracle MISSES are found (intentional improvement)", () => {
    expect(oracleFilter(ITEMS, "etoile")).toEqual([]);
    expect(ids(rankItems("etoile", ITEMS.map(toRankable)))).toEqual(["c4"]);
    expect(oracleFilter(ITEMS, "عياده")).toEqual([]);
    expect(ids(rankItems("عياده", ITEMS.map(toRankable)))).toEqual(["c2"]);
  });
});

// ORACLE: the Biz global-search mapping (`src/lib/search.ts` `buildHits`, tested in core-logic.test.ts). Hits it produces become rankable items and
// the ids/routes it assigns are untouched: the package ranks them, it does not replace the mapping.
describe("oracle: Biz buildHits payloads", () => {
  test("the three product payloads rank by title, ids stay opaque and unchanged", () => {
    const clinic = buildHits("clinic", { patients: [{ id: "p1", name: "Amal Samir", mrn: "M1" }, { id: "p2", name: "أمل سمير", mrn: "M2" }, { id: "p3", name: "Omar Nabil", mrn: "M3" }] });
    const pharmacy = buildHits("pharmacy", { drugs: [{ id: "d1", brandName: "Panadol", strength: "500mg", gtin: "123" }, { id: "d2", brandName: "Panadol Extra", strength: "500mg" }], customers: [], prescriptions: [{ id: "r1", patientName: "Amal Samir", status: "RECEIVED" }] });
    const lab = buildHits("lab", { orders: [{ id: "o1", orderNumber: "ORD-1", status: "X" }], specimens: [{ id: "s1", accessionNumber: "A1" }] });
    const all = [...clinic, ...pharmacy, ...lab];
    const toItem = (h: (typeof all)[number]): RankableItem => ({ id: h.id, fields: [{ name: "title", text: h.title }, { name: "subtitle", text: h.subtitle ?? "" }] });
    expect(ids(rankItems("amal", all.map(toItem)))).toEqual(["p1", "r1"].sort());
    expect(ids(rankItems("امل", all.map(toItem)))).toEqual(["p2"]);
    expect(ids(rankItems("أمل سمير", all.map(toItem)))).toEqual(["p2"]);
    expect(ids(rankItems("panadol", all.map(toItem)))).toEqual(["d1", "d2"]);
    expect(ids(rankItems("pandol", all.map(toItem)))).toEqual(["d1", "d2"]);
    expect(ids(rankItems("ord 1", all.map(toItem)))).toEqual(["o1"]);
    expect(clinic[0]).toMatchObject({ route: "/clinic/patient/p1", group: "patients" });
  });
});
