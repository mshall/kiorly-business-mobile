import { OfflineError } from "./errors";
import type { OfflineClass, OnlineOnlyCategory, QueueClass } from "./types";

export const OFFLINE_CLASSES: readonly OfflineClass[] = ["A", "B", "C", "D", "E"];

/** What the five classes mean and which rules the package enforces for each (ratified 25 Dec 2026). */
export interface ClassRule {
  readonly meaning: string;
  /** The write queue accepts it. */
  readonly queueable: boolean;
  /** Needs the vault (encryption at rest by the vault port). */
  readonly encrypted: boolean;
  /** A precondition (base revision) must be present. */
  readonly basePrecondition: boolean;
  /** A person must have reviewed and submitted it. */
  readonly humanReview: boolean;
  /** A server conflict parks the op for a human; the queue never overwrites. */
  readonly conflictParking: boolean;
  /** Purged when the person signs out (class A caches). */
  readonly purgeAtSignOut: boolean;
}
export const CLASS_RULES: Readonly<Record<OfflineClass, ClassRule>> = Object.freeze({
  A: { meaning: "Read-only cache", queueable: false, encrypted: true, basePrecondition: false, humanReview: false, conflictParking: false, purgeAtSignOut: true },
  B: { meaning: "Idempotent low-risk acknowledgement", queueable: true, encrypted: true, basePrecondition: false, humanReview: false, conflictParking: true, purgeAtSignOut: false },
  C: { meaning: "Local draft, not a record until the user submits and the server validates", queueable: true, encrypted: true, basePrecondition: true, humanReview: true, conflictParking: true, purgeAtSignOut: false },
  D: { meaning: "Queued write with server re-validation and conflict parking", queueable: true, encrypted: true, basePrecondition: false, humanReview: false, conflictParking: true, purgeAtSignOut: false },
  E: { meaning: "Online only", queueable: false, encrypted: false, basePrecondition: false, humanReview: false, conflictParking: false, purgeAtSignOut: false },
});

/** The online-only list of the founder rule: no offline payments, dispensing, prescriptions, clinical orders, identity changes, result approval or release. */
export const ONLINE_ONLY_CATEGORIES: readonly OnlineOnlyCategory[] = Object.freeze([
  "payment", "dispensing", "prescription_sign", "prescription_send", "clinical_order", "identity_change", "result_approval", "result_release",
]);
export const isOnlineOnlyCategory = (c: unknown): c is OnlineOnlyCategory => typeof c === "string" && (ONLINE_ONLY_CATEGORIES as readonly string[]).includes(c);

export interface OperationEntry {
  /** Stable operation kind, for example `home-visit.status`. */
  kind: string;
  opClass: OfflineClass;
  /** Required for class E entries so the refusal names what it protects. */
  category?: OnlineOnlyCategory;
}

/** Registry of operation kinds. A queue built with a registry refuses any kind that is not in it (fail closed). */
export interface OperationRegistry {
  has(kind: string): boolean;
  classOf(kind: string): OfflineClass | undefined;
  entry(kind: string): OperationEntry | undefined;
  list(): OperationEntry[];
}
export function createOperationRegistry(entries: readonly OperationEntry[]): OperationRegistry {
  const map = new Map<string, OperationEntry>();
  for (const e of entries) {
    if (!e.kind) throw new Error("operation kind is required");
    if (map.has(e.kind)) throw new Error(`duplicate operation kind ${e.kind}`);
    if (e.opClass === "E" && !e.category) throw new Error(`class E operation ${e.kind} must name its online-only category`);
    if (e.category && !isOnlineOnlyCategory(e.category)) throw new Error(`unknown online-only category ${e.category}`);
    if (e.category && e.opClass !== "E") throw new Error(`operation ${e.kind} has an online-only category but class ${e.opClass}`);
    map.set(e.kind, Object.freeze({ ...e }));
  }
  return { has: (k) => map.has(k), classOf: (k) => map.get(k)?.opClass, entry: (k) => map.get(k), list: () => [...map.values()] };
}

/** The examples that are ratified in the wave plan. Products add their own kinds; they never move a kind from E to a queueable class. */
export const DEFAULT_OPERATIONS: readonly OperationEntry[] = Object.freeze([
  { kind: "alert.acknowledge", opClass: "B" },
  { kind: "inbox.read-mark", opClass: "B" },
  { kind: "visit-note.draft-save", opClass: "C" },
  { kind: "patient.registration-draft", opClass: "C" },
  { kind: "home-visit.status", opClass: "D" },
  { kind: "vitals.quick", opClass: "D" },
  { kind: "specimen.collect", opClass: "D" },
  { kind: "payment.take", opClass: "E", category: "payment" },
  { kind: "dispense.complete", opClass: "E", category: "dispensing" },
  { kind: "prescription.sign", opClass: "E", category: "prescription_sign" },
  { kind: "prescription.send", opClass: "E", category: "prescription_send" },
  { kind: "order.place", opClass: "E", category: "clinical_order" },
  { kind: "identity.change", opClass: "E", category: "identity_change" },
  { kind: "result.approve", opClass: "E", category: "result_approval" },
  { kind: "result.release", opClass: "E", category: "result_release" },
] as OperationEntry[]);

/**
 * Decides whether an operation may enter the queue and returns its queue class.
 * Class E, an online-only category, a class that is not a queue class and a class that contradicts the registry all throw a typed OfflineError.
 */
export function resolveQueueClass(i: { opClass?: OfflineClass; kind?: string; category?: string }, o: { registry?: OperationRegistry; defaultClass?: QueueClass }): QueueClass {
  let cls: OfflineClass | undefined = i.opClass;
  let category = i.category;
  if (i.kind !== undefined) {
    const entry = o.registry?.entry(i.kind);
    if (o.registry && !entry) throw new OfflineError("OFFLINE_CLASS_UNKNOWN");
    if (entry) {
      if (cls !== undefined && cls !== entry.opClass) throw new OfflineError("OFFLINE_CLASS_MISMATCH");
      cls = entry.opClass;
      category = category ?? entry.category;
    }
  }
  if (category !== undefined && isOnlineOnlyCategory(category)) throw new OfflineError("OFFLINE_CLASS_E_REFUSED", category);
  if (cls === undefined) cls = o.defaultClass;
  if (cls === undefined) throw new OfflineError("OFFLINE_CLASS_REQUIRED");
  if (cls === "E") throw new OfflineError("OFFLINE_CLASS_E_REFUSED", category);
  if (!CLASS_RULES[cls].queueable) throw new OfflineError("OFFLINE_CLASS_NOT_QUEUEABLE");
  return cls as QueueClass;
}
