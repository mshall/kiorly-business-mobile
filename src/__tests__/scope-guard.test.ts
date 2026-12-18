import { ScopeGuard, scopeKey, scoped, type Scope } from "@/lib/scopeGuard";

const a: Scope = { userId: "u1", product: "clinic", orgId: "o1", branchId: "b1" };
const b: Scope = { ...a, branchId: "b2" };

describe("V4-C workspace switch guard (M06)", () => {
  it("rejects late results from the old scope and aborts the in-flight request", () => {
    const g = new ScopeGuard(); g.switchTo(a);
    const t = g.begin();
    expect(g.accept(t, "A-data")).toBe("A-data");
    g.switchTo(b);
    expect(t.signal.aborted).toBe(true);
    expect(g.accept(t, "A-data")).toBeUndefined();
    expect(g.accept(g.begin(), "B-data")).toBe("B-data");
  });
  it("a switch back to the same key is a new epoch, old tickets stay dead", () => {
    const g = new ScopeGuard(); g.switchTo(a); const t = g.begin(); g.switchTo(b); g.switchTo(a);
    expect(g.isCurrent(t)).toBe(false);
  });
  it("runs cleaners with the old key (caches, drafts, badges) on switch and sign-out; same scope is a no-op", () => {
    const g = new ScopeGuard(); const seen: Array<string | null> = []; g.onSwitch((k) => seen.push(k));
    g.switchTo(a); g.switchTo({ ...a }); g.switchTo(b); g.switchTo(null);
    expect(seen).toEqual([null, scopeKey(a), scopeKey(b)]);
    expect(() => g.begin()).toThrow("no active scope");
  });
  it("scope differs by user, product, org and branch; keys cannot collide through separators", () => {
    const keys = new Set([a, b, { ...a, userId: "u2" }, { ...a, product: "dental" }, { ...a, orgId: "o2" }, { ...a, branchId: null }].map(scopeKey));
    expect(keys.size).toBe(6);
    expect(scopeKey({ userId: "a|b", product: "c", orgId: "d" })).not.toBe(scopeKey({ userId: "a", product: "b|c", orgId: "d" }));
    expect(scoped(a, "draft:x")).not.toBe(scoped(b, "draft:x"));
  });
  it("concurrent responses: only the response of the current scope is accepted", async () => {
    const g = new ScopeGuard(); g.switchTo(a);
    const slow = g.begin(); const p1 = new Promise<string>((r) => setTimeout(() => r("A"), 20));
    g.switchTo(b); const fast = g.begin();
    expect(g.accept(fast, "B")).toBe("B");
    expect(g.accept(slow, await p1)).toBeUndefined();
  });
});
