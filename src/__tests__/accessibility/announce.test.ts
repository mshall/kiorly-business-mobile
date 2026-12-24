import { createAnnouncementQueue, flushAnnouncements, noopAnnouncePort, type AnnouncePort } from "../../../packages/accessibility/src";

describe("announcement queue (SC 4.1.3 status messages)", () => {
  it("is FIFO within a politeness class and assertive goes first", () => {
    const q = createAnnouncementQueue();
    q.enqueue("one"); q.enqueue("two"); q.enqueue("urgent", "assertive"); q.enqueue("three");
    expect([q.next()?.message, q.next()?.message, q.next()?.message, q.next()?.message, q.next()]).toEqual(["urgent", "one", "two", "three", undefined]);
  });
  it("rejects empty and whitespace-only messages and trims the rest", () => {
    const q = createAnnouncementQueue();
    expect(q.enqueue("")).toBe(false); expect(q.enqueue("   ")).toBe(false); expect(q.enqueue(undefined as unknown as string)).toBe(false);
    expect(q.enqueue("  saved  ")).toBe(true); expect(q.next()?.message).toBe("saved");
  });
  it("coalesces a pending duplicate and upgrades it to assertive", () => {
    const q = createAnnouncementQueue();
    q.enqueue("sync failed"); q.enqueue("other"); q.enqueue("sync failed", "assertive");
    expect(q.size()).toBe(2);
    expect(q.next()).toEqual({ message: "sync failed", politeness: "assertive" });
  });
  it("drops the oldest polite message when full and keeps assertive ones", () => {
    const q = createAnnouncementQueue({ maxPending: 3 });
    q.enqueue("a", "assertive"); q.enqueue("b"); q.enqueue("c"); q.enqueue("d");
    const out: string[] = []; for (let m = q.next(); m; m = q.next()) out.push(m.message);
    expect(out).toEqual(["a", "c", "d"]);
  });
  it("when everything pending is assertive a new polite one is refused, a new assertive one replaces the oldest", () => {
    const q = createAnnouncementQueue({ maxPending: 2 });
    q.enqueue("a", "assertive"); q.enqueue("b", "assertive");
    expect(q.enqueue("p")).toBe(false);
    expect(q.enqueue("c", "assertive")).toBe(true);
    const out: string[] = []; for (let m = q.next(); m; m = q.next()) out.push(m.message);
    expect(out).toEqual(["b", "c"]);
  });
  it("cuts a message at maxLength on a code point boundary", () => {
    const q = createAnnouncementQueue({ maxLength: 3 });
    q.enqueue("a\u{1F600}b\u{1F600}"); expect(q.next()?.message).toBe("a\u{1F600}b");
  });
  it("clear empties and size counts", () => { const q = createAnnouncementQueue(); q.enqueue("x"); expect(q.size()).toBe(1); q.clear(); expect(q.size()).toBe(0); expect(q.next()).toBeUndefined(); });
  it("flush drains in order into a port and survives a throwing port", () => {
    const seen: Array<[string, string]> = []; const port: AnnouncePort = { announce: (m, p) => { seen.push([m, p]); if (m === "boom") throw new Error("native failure"); } };
    const q = createAnnouncementQueue(); q.enqueue("a"); q.enqueue("boom", "assertive"); q.enqueue("b");
    expect(flushAnnouncements(q, port)).toEqual({ delivered: 2, failed: 1 });
    expect(seen).toEqual([["boom", "assertive"], ["a", "polite"], ["b", "polite"]]);
    expect(q.size()).toBe(0);
  });
  it("the no-op port is a safe fallback", () => { expect(() => noopAnnouncePort.announce("x", "polite")).not.toThrow(); });
});
