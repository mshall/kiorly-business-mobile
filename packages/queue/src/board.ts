import { QUEUE_STATES } from "./types";
import type { Freshness, NotInQueueView, QueueBoard, QueueBoardItem, QueueState, QueueView } from "./types";

const LABEL_RE = /^[A-Za-z0-9-]{1,24}$/;
const MAX_BOARD_ITEMS = 500;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isState = (v: unknown): v is QueueState => typeof v === "string" && (QUEUE_STATES as readonly string[]).includes(v);

export function isValidQueueBoard(b: unknown): b is QueueBoard {
  if (!isRecord(b) || typeof b.asOf !== "string" || !Number.isFinite(Date.parse(b.asOf))) return false;
  if (!Array.isArray(b.items) || b.items.length > MAX_BOARD_ITEMS) return false;
  for (const item of b.items) {
    if (!isRecord(item)) return false;
    if (typeof item.id !== "string" || item.id.length < 1 || item.id.length > 64) return false;
    if (typeof item.label !== "string" || !LABEL_RE.test(item.label)) return false;
    if (!isState(item.state)) return false;
    if (item.position !== null && !(Number.isInteger(item.position) && (item.position as number) >= 1)) return false;
  }
  return true;
}

export function deriveView(
  board: QueueBoard,
  ticketId: string,
  nowIso: string,
  opts: { readonly staleAfterSeconds: number },
): QueueView | NotInQueueView {
  if (!isValidQueueBoard(board)) return { status: "not_in_queue" };
  let item: QueueBoardItem | undefined;
  for (const candidate of board.items) if (candidate.id === ticketId) { item = candidate; break; }
  if (!item) return { status: "not_in_queue" };

  const nowMs = Date.parse(nowIso);
  const asOfMs = Date.parse(board.asOf);
  const delta = nowMs - asOfMs;
  const freshness: Freshness = Number.isFinite(delta) && delta >= 0 && delta <= opts.staleAfterSeconds * 1000 ? "live" : "stale";

  let position: number | null = null;
  if (item.state === "WAITING") {
    if (item.position !== null) position = item.position;
    else {
      let seen = 0;
      for (const candidate of board.items) {
        if (candidate.state !== "WAITING") continue;
        seen += 1;
        if (candidate.id === item.id) { position = seen; break; }
      }
    }
  }

  const est = item.estimatedWaitMinutes;
  const estimatedWaitMinutes = item.state === "WAITING" && typeof est === "number" && Number.isFinite(est) && est >= 0 ? est : null;
  const station = typeof item.station === "string" && item.station.length > 0 ? item.station : null;

  return Object.freeze({
    ticketLabel: item.label,
    state: item.state,
    position,
    estimatedWaitMinutes,
    station,
    asOf: board.asOf,
    freshness,
  });
}

export function withFreshness(view: QueueView, freshness: Freshness): QueueView {
  return Object.freeze({ ...view, freshness });
}

export function adaptKvfQueueBoard(raw: unknown, asOf: string): QueueBoard | null {
  if (!isRecord(raw) || !Array.isArray(raw.waiting) || !Array.isArray(raw.now)) return null;
  const items: QueueBoardItem[] = [];
  for (const w of raw.waiting) {
    if (!isRecord(w) || typeof w.label !== "string") return null;
    const pos = typeof w.position === "number" && Number.isInteger(w.position) && w.position >= 1 ? w.position : items.length + 1;
    const est = typeof w.estimatedWaitMinutes === "number" && Number.isFinite(w.estimatedWaitMinutes) && w.estimatedWaitMinutes >= 0 ? w.estimatedWaitMinutes : null;
    items.push({ id: w.label, label: w.label, state: "WAITING", position: pos, estimatedWaitMinutes: est, station: null });
  }
  for (const n of raw.now) {
    if (!isRecord(n) || typeof n.label !== "string") return null;
    const state: QueueState = n.state === "IN_PROGRESS" ? "IN_PROGRESS" : "CALLED";
    const station = typeof n.station === "string" && n.station.length > 0 ? n.station : null;
    items.push({ id: n.label, label: n.label, state, position: null, estimatedWaitMinutes: null, station });
  }
  const board: QueueBoard = { asOf, items };
  return isValidQueueBoard(board) ? board : null;
}

export function adaptClinicQueueDisplay(
  lanes: readonly unknown[],
  asOf: string,
  labelFor: (ticketNumber: number) => string,
): QueueBoard | null {
  if (!Array.isArray(lanes)) return null;
  const items: QueueBoardItem[] = [];
  const seen = new Set<string>();
  for (const lane of lanes) {
    if (!isRecord(lane)) return null;
    const nowNum = lane.nowServing;
    if (typeof nowNum === "number" && Number.isInteger(nowNum) && nowNum > 0) {
      const label = labelFor(nowNum);
      if (!LABEL_RE.test(label)) return null;
      if (!seen.has(label)) {
        seen.add(label);
        items.push({ id: label, label, state: "CALLED", position: null, estimatedWaitMinutes: null, station: null });
      }
    }
    const rawWaiting = Array.isArray(lane.waitingTickets) ? lane.waitingTickets.filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0) : [];
    const sorted = [...rawWaiting].sort((a, b) => a - b);
    const estRaw = lane.estimatedWaitMinutes;
    const est = typeof estRaw === "number" && Number.isFinite(estRaw) && estRaw >= 0 ? Math.round(estRaw) : null;
    let pos = 0;
    for (const n of sorted) {
      const label = labelFor(n);
      if (!LABEL_RE.test(label)) return null;
      pos += 1;
      if (seen.has(label)) continue;
      seen.add(label);
      items.push({ id: label, label, state: "WAITING", position: pos, estimatedWaitMinutes: est, station: null });
    }
  }
  const board: QueueBoard = { asOf, items };
  return isValidQueueBoard(board) ? board : null;
}
