import * as QueuePkg from "../../../packages/queue/src";
import { deriveView, isValidQueueBoard, adaptKvfQueueBoard, adaptClinicQueueDisplay, withFreshness, computeBackoffDelay } from "../../../packages/queue/src";
import type { QueueBoard } from "../../../packages/queue/src";
import { backoffDelayMs } from "../../../packages/network-adaptation/src";
import type { BackoffPolicy } from "../../../packages/network-adaptation/src";

const T0 = Date.parse("2026-12-25T05:00:00.000Z");
const iso = (offsetMs: number) => new Date(T0 + offsetMs).toISOString();

// Fixture vectors derived from KVF 1.4 queue.ts rules (CODE-READ: rankWaiting priority then arrival then seq, aging routine>=45m as urgent,
// queuePosition 1-based WAITING only else null, release CALLED->WAITING keeps arrival). Embedded so CI needs no sibling checkout.
const kvfPolicy = { priorities: ["URGENT", "ROUTINE"], urgent: "URGENT", routine: "ROUTINE", agingMinutes: 45 } as const;

describe("KVF 1.4 differential fixture vectors (standalone, no cross-repo import)", () => {
  it("positions match KVF queuePosition fixture expectations across normal, urgent, aging, release and no-show", () => {
    const nowIso = iso(46 * 60_000); // t=46min: routine ticket joined at 0min has waited 46m -> aged to urgent
    const tickets = [
      { id: "A", label: "D-001", seq: 1, priority: "ROUTINE", joinedAt: iso(0), state: "WAITING", station: null },
      { id: "B", label: "D-002", seq: 2, priority: "URGENT", joinedAt: iso(20 * 60_000), state: "WAITING", station: null },
      { id: "C", label: "D-003", seq: 3, priority: "ROUTINE", joinedAt: iso(40 * 60_000), state: "WAITING", station: null },
      { id: "D", label: "D-004", seq: 4, priority: "ROUTINE", joinedAt: iso(5 * 60_000), state: "NO_SHOW", station: null },
    ];
    // KVF rankWaiting at t=46m: A (routine aged 46m >= 45m -> urgent band, joined 0) before B (urgent, joined 20m) before C (routine, joined 40m); D NO_SHOW.
    const expectedByKvfFormula = new Map<string, number | null>([["A", 1], ["B", 2], ["C", 3], ["D", null]]);
    const kvfPositions = new Map<string, number>([["A", 1], ["B", 2], ["C", 3]]);
    const boardWithServerPos: QueueBoard = {
      asOf: nowIso,
      items: tickets.map((t) => ({ id: t.id, label: t.label, state: t.state as QueueBoard["items"][number]["state"], position: kvfPositions.get(t.id) ?? null, estimatedWaitMinutes: t.state === "WAITING" ? 10 : null, station: null })),
    };
    for (const t of tickets) {
      const v = deriveView(boardWithServerPos, t.id, nowIso, { staleAfterSeconds: 60 });
      if (t.state === "WAITING") {
        expect(v).toMatchObject({ state: "WAITING", position: expectedByKvfFormula.get(t.id) });
      } else {
        expect(v).toMatchObject({ state: "NO_SHOW", position: null, estimatedWaitMinutes: null });
      }
    }
    // Missing ticket -> not_in_queue
    expect(deriveView(boardWithServerPos, "MISSING", nowIso, { staleAfterSeconds: 60 })).toEqual({ status: "not_in_queue" });
  });

  it("release back to WAITING keeps arrival place; non-WAITING states always force position null", () => {
    const board: QueueBoard = {
      asOf: iso(0),
      items: [
        { id: "r1", label: "D-101", state: "CALLED", position: 3, estimatedWaitMinutes: 9, station: "S1" },
        { id: "w1", label: "D-102", state: "WAITING", position: 1, estimatedWaitMinutes: 5, station: null },
      ],
    };
    expect(deriveView(board, "r1", iso(1000), { staleAfterSeconds: 30 })).toMatchObject({ state: "CALLED", position: null, estimatedWaitMinutes: null });
    const released: QueueBoard = { ...board, asOf: iso(2000), items: [{ ...board.items[0]!, state: "WAITING" }, board.items[1]!] };
    expect(deriveView(released, "r1", iso(3000), { staleAfterSeconds: 30 })?.position).toBe(3);
  });

  it("freshness boundaries: exact threshold live, +1ms stale, future skew stale; withFreshness offline preserves asOf", () => {
    const board: QueueBoard = { asOf: iso(0), items: [{ id: "x", label: "D-010", state: "WAITING", position: 1, estimatedWaitMinutes: 4, station: null }] };
    expect(deriveView(board, "x", iso(30_000), { staleAfterSeconds: 30 })).toMatchObject({ freshness: "live", asOf: iso(0) });
    expect(deriveView(board, "x", iso(30_001), { staleAfterSeconds: 30 })).toMatchObject({ freshness: "stale" });
    expect(deriveView(board, "x", iso(-1000), { staleAfterSeconds: 30 })).toMatchObject({ freshness: "stale" });
    const v = deriveView(board, "x", iso(0), { staleAfterSeconds: 30 });
    if ("status" in v) throw new Error("expected view");
    const off = withFreshness(v, "offline");
    expect(off).toMatchObject({ freshness: "offline", asOf: iso(0), position: 1 });
  });

  it("unsafe labels with spaces or free text are rejected by board validation and never surfaced", () => {
    const bad: QueueBoard = { asOf: iso(0), items: [{ id: "p", label: "Jane Doe patient", state: "WAITING", position: 1 }] };
    expect(isValidQueueBoard(bad)).toBe(false);
    expect(deriveView(bad, "p", iso(0), { staleAfterSeconds: 30 })).toEqual({ status: "not_in_queue" });
  });
});

describe("KVF and Clinic board adapters (labels/positions only; clinician and room dropped)", () => {
  it("adaptKvfQueueBoard maps KVF queueBoard shape and strips priority field", () => {
    const kvfRaw = {
      now: [{ label: "D-002", state: "CALLED", station: "S1" }],
      waiting: [{ label: "D-001", position: 1, priority: "URGENT", estimatedWaitMinutes: 10 }],
    };
    const b = adaptKvfQueueBoard(kvfRaw, iso(0));
    expect(b).not.toBeNull();
    expect(isValidQueueBoard(b)).toBe(true);
    expect(JSON.stringify(b)).not.toContain("priority");
    expect(deriveView(b!, "D-001", iso(0), { staleAfterSeconds: 30 })).toMatchObject({ position: 1, state: "WAITING" });
    expect(deriveView(b!, "D-002", iso(0), { staleAfterSeconds: 30 })).toMatchObject({ position: null, state: "CALLED" });
  });

  it("adaptClinicQueueDisplay NEVER carries clinicianName or roomLabel anywhere into board or view", () => {
    const lanes = [{
      clinicianName: "Dr. Secret Clinician Name",
      roomLabel: "Specialist Endoscopy Suite 7",
      nowServing: 5,
      waitingTickets: [8, 7, 6],
      estimatedWaitMinutes: 12,
    }];
    const b = adaptClinicQueueDisplay(lanes, iso(0), (n) => `T-${String(n).padStart(3, "0")}`);
    expect(b).not.toBeNull();
    expect(JSON.stringify(b)).not.toContain("Secret Clinician");
    expect(JSON.stringify(b)).not.toContain("Endoscopy");
    expect(JSON.stringify(b)).not.toContain("clinicianName");
    expect(JSON.stringify(b)).not.toContain("roomLabel");
    const v = deriveView(b!, "T-006", iso(0), { staleAfterSeconds: 30 });
    if ("status" in v) throw new Error("expected own ticket view");
    expect(v.position).toBe(1); // 6 before 7 before 8 in sorted waitingTickets
    expect(JSON.stringify(v)).not.toContain("Secret");
  });
});

describe("CAP-05 backoff parity oracle and offline class boundary", () => {
  it("computeBackoffDelay matches @kiorly/network-adaptation backoffDelayMs across jitter modes and attempts", () => {
    const policies: BackoffPolicy[] = [
      { baseMs: 100, maxMs: 2000, factor: 2, jitter: "NONE", maxAttempts: 5 },
      { baseMs: 150, maxMs: 1000, factor: 1.5, jitter: "FULL", maxAttempts: 5 },
      { baseMs: 200, maxMs: 5000, factor: 3, jitter: "EQUAL", maxAttempts: 5 },
    ];
    for (const p of policies) for (const r of [0, 0.37, 0.99]) {
      for (let a = 1; a <= 10; a++) {
        expect(computeBackoffDelay(a, p, () => r)).toBe(backoffDelayMs(a, p, () => r));
      }
    }
  });

  it("check-in is class E online-only and package exposes NO check-in creation function", () => {
    expect(QueuePkg.CHECK_IN_OFFLINE_CLASS).toBe("E");
    expect(typeof (QueuePkg as Record<string, unknown>).checkIn).toBe("undefined");
    expect(typeof (QueuePkg as Record<string, unknown>).createCheckIn).toBe("undefined");
  });
});
