export const QUEUE_STATES = ["WAITING", "CALLED", "IN_PROGRESS", "DONE", "NO_SHOW", "CANCELLED"] as const;
export type QueueState = (typeof QUEUE_STATES)[number];

export interface QueueBoardItem {
  readonly id: string;
  readonly label: string;
  readonly state: QueueState;
  readonly position: number | null;
  readonly estimatedWaitMinutes?: number | null;
  readonly station?: string | null;
}

export interface QueueBoard {
  readonly asOf: string;
  readonly items: readonly QueueBoardItem[];
}

export type Freshness = "live" | "stale" | "offline";

export interface QueueView {
  readonly ticketLabel: string;
  readonly state: QueueState;
  readonly position: number | null;
  readonly estimatedWaitMinutes: number | null;
  readonly station: string | null;
  readonly asOf: string;
  readonly freshness: Freshness;
}

export interface NotInQueueView {
  readonly status: "not_in_queue";
  readonly position?: undefined;
}

export type UnsupportedReason = "platform" | "no_native_port" | "kill_switch" | "transport_unavailable";

export interface Unsupported {
  readonly supported: false;
  readonly status: "unsupported";
  readonly reason: UnsupportedReason;
  readonly messageKey: string;
  readonly detail?: string;
}

export type ChannelKind = "push" | "sse" | "poll";
export type JitterMode = "FULL" | "EQUAL" | "NONE";

export interface BackoffPolicy {
  readonly baseMs: number;
  readonly maxMs: number;
  readonly factor: number;
  readonly jitter: JitterMode;
  readonly maxAttempts: number;
}

export type ConnectionState = "connecting" | "live" | "reconnecting" | "offline" | "front_desk";

export interface QueueSnapshot {
  readonly ticketId: string;
  readonly view: QueueView | null;
  readonly connection: ConnectionState;
  readonly channel: ChannelKind | null;
  readonly asOf: string | null;
  readonly frontDeskNotice: boolean;
}

export interface QueueTransport {
  readonly kind: string;
  subscribe(ticketId: string, onUpdate: (board: QueueBoard) => void, onFailure: () => void): () => void;
}

export interface TimerPort {
  now(): number;
  setTimer(fn: () => void, delayMs: number): unknown;
  clearTimer(handle: unknown): void;
}

export interface QueueCachePort {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove?(key: string): void;
}

export interface QueueClientConfig {
  readonly transports: readonly QueueTransport[];
  readonly killSwitch: () => boolean;
  readonly backoff: BackoffPolicy;
  readonly timer: TimerPort;
  readonly cache?: QueueCachePort;
  readonly staleAfterSeconds?: number;
}

export interface Watch {
  readonly ticketId: string;
  getSnapshot(): QueueSnapshot;
  onChange(fn: () => void): () => void;
  stop(): void;
  checkKillSwitch(): void;
  retryNow(): void;
}

export type LiveSurfaceAvailability = "available" | "disabled_by_user" | "unsupported";

export interface LiveSurfaceContent {
  readonly ticketLabel: string;
  readonly position: number | null;
  readonly state: QueueState;
}

export interface LiveSurfacePort {
  availability(): Promise<LiveSurfaceAvailability>;
  start(content: LiveSurfaceContent): Promise<void>;
  update(content: LiveSurfaceContent): Promise<void>;
  end(): Promise<void>;
}

export interface SurfaceResult {
  readonly status: "ok" | "refused" | "failed" | "unsupported";
  readonly reason?: string;
  readonly messageKey?: string;
  readonly detail?: string;
  readonly supported?: false;
}
