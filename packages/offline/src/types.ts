/** Shared types and ports of @kiorly/offline. Pure TypeScript: no React Native, DOM, storage or crypto import anywhere in this package. */

/** Offline safety classes (ratified 25 Dec 2026). A read cache, B idempotent acknowledgement, C local draft, D queued write with conflict parking, E online only. */
export type OfflineClass = "A" | "B" | "C" | "D" | "E";
/** Classes the write queue itself accepts. A is a cache (see read-cache), E is refused. */
export type QueueClass = "B" | "C" | "D";

/** What makes an operation class E, whatever the caller labelled it. Extending this list is a safety review item, never a convenience. */
export type OnlineOnlyCategory =
  | "payment"
  | "dispensing"
  | "prescription_sign"
  | "prescription_send"
  | "clinical_order"
  | "identity_change"
  | "result_approval"
  | "result_release";

/** Same union the staff apps use. A queued GET is refused (OFFLINE_NOT_A_WRITE). */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type OpStatus = "pending" | "failed" | "conflict";

export interface Precondition {
  /** GET path that returns the current server copy (for example `/encounters/<id>`). */
  path: string;
  /** Field holding the server revision (default `updatedAt`). */
  field?: string;
  /** Value of that field when the user started editing (the base revision). null = no check (a new record: the server validates and the idempotency key de-duplicates). */
  base: string | null;
}

export interface QueuedOp<P extends string = string> {
  id: string;
  product: P;
  /** Owner (for example the e-mail) so a different staff member never replays someone else's queue. */
  owner: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
  /** Present on every queued write; sent with the replay so the server can de-duplicate. */
  idempotencyKey: string;
  label: string;
  createdAt: string;
  attempts: number;
  status: OpStatus;
  error?: string;
  /** Server copy captured when a conflict was detected, shown in the resolution sheet. */
  serverState?: unknown;
  precondition?: Precondition;
  /** This op replays only after the op with this id has gone through (a queued sign-off never signs before its queued record edit). */
  after?: string;
  /** A clinical write (vitals, visit record, sign-off). Discarding one needs an explicit confirmation; a discarded record takes its dependants with it. */
  clinical?: boolean;
  /** Safety class of the write. Ops stored before this package existed have none and are read as `legacyClass` (default D). */
  opClass?: QueueClass;
  /** Registered operation kind (see the operation registry). */
  kind?: string;
  /** Set when the operation is of an online-only category: the queue then refuses it. */
  category?: string;
  /** Ops of one owner with the same resource key replay in order and never overtake a parked, failed or pending earlier op (no second edit lands on a record whose first edit is parked). */
  resourceKey?: string;
  /** Class C only: a person reviewed and submitted the draft. A draft is never submitted automatically. */
  reviewedByHuman?: boolean;
}

export type EnqueueInput<P extends string = string> = Omit<QueuedOp<P>, "id" | "createdAt" | "attempts" | "status" | "idempotencyKey" | "opClass"> & {
  idempotencyKey?: string;
  /** Explicit class. An online-only class (E) is refused with a typed error; it is accepted here so the refusal is testable and visible. */
  opClass?: OfflineClass;
};

export type Transport<P extends string = string> = (op: QueuedOp<P>) => Promise<unknown>;
export type Reader<P extends string = string> = (product: P, path: string) => Promise<Record<string, unknown>>;

/** How a transport failure is read by the queue. */
export interface ErrorClassification {
  kind: "network" | "conflict" | "retryable" | "rejected";
  code?: string;
  message?: string;
  details?: unknown;
}

/** Key value storage. May throw: a storage error is never read as "empty". */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}
/** Storage whose keys can be listed (needed by the class A cache). */
export interface ListableStore extends KeyValueStore {
  keys(): Promise<string[]>;
  removeMany(keys: string[]): Promise<void>;
}

/**
 * Encryption at rest is the vault port's job. The package holds no key, no algorithm and no key material.
 * `seal` must throw when it cannot encrypt: the caller never falls back to writing the data in the clear.
 * `open` returns null when the data can never be read again (key gone, tampered) and THROWS when it cannot be read right now (Keychain locked): a throw keeps what is stored.
 */
export interface VaultPort {
  /** true when `seal` really encrypts. A vault that does not (web development) must say so; the queue then refuses to store anything unless the config opts in. */
  readonly encryptsAtRest: boolean;
  seal(text: string): Promise<string>;
  open(stored: string): Promise<string | null>;
  /** true when `stored` was produced by `seal` (a plain-text queue written before encryption is moved under encryption on load). */
  isSealed(stored: string): boolean;
}

export type OfflineLocale = "ar" | "en" | "fr" | "es";
