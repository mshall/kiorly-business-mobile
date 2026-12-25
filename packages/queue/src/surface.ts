import { MAX_LIVE_SURFACE_BYTES } from "./flag";
import { unsupported } from "./errors";
import { QUEUE_STATES } from "./types";
import type { LiveSurfaceContent, LiveSurfacePort, QueueState, QueueView, SurfaceResult } from "./types";

const CONTENT_KEYS = ["ticketLabel", "position", "state"];

export function toLiveSurfaceContent(view: QueueView): LiveSurfaceContent {
  return Object.freeze({
    ticketLabel: view.ticketLabel,
    position: view.state === "WAITING" ? view.position : null,
    state: view.state,
  });
}

export function isValidLiveSurfaceContent(v: unknown): v is LiveSurfaceContent {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== 3 || !keys.every((k) => CONTENT_KEYS.includes(k))) return false;
  const rec = v as Record<string, unknown>;
  if (typeof rec.ticketLabel !== "string" || rec.ticketLabel.length < 1 || rec.ticketLabel.length > 5000) return false;
  if (typeof rec.state !== "string" || !(QUEUE_STATES as readonly string[]).includes(rec.state)) return false;
  const st = rec.state as QueueState;
  const pos = rec.position;
  if (st !== "WAITING") return pos === null;
  return pos === null || (Number.isInteger(pos) && (pos as number) >= 1);
}

export function utf8ByteLength(s: string): number {
  let bytes = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    bytes += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export function createLiveSurfaceController(
  port: LiveSurfacePort | null,
  cfg?: { readonly isEnabled?: () => boolean },
): {
  start(content: LiveSurfaceContent): Promise<SurfaceResult>;
  update(content: LiveSurfaceContent): Promise<SurfaceResult>;
  end(): Promise<SurfaceResult>;
  isActive(): boolean;
} {
  let active = false;

  const precheck = (content: LiveSurfaceContent): SurfaceResult | null => {
    if (!isValidLiveSurfaceContent(content)) return { status: "refused", reason: "invalid_content" };
    if (utf8ByteLength(JSON.stringify(content)) > MAX_LIVE_SURFACE_BYTES) return { status: "refused", reason: "payload_too_large" };
    if (cfg?.isEnabled && cfg.isEnabled() === false) return unsupported("kill_switch");
    if (!port) return unsupported("no_native_port");
    return null;
  };

  return {
    async start(content) {
      const bad = precheck(content);
      if (bad) return bad;
      if (active) return { status: "refused", reason: "already_active" };
      const p = port!;
      let avail: string;
      try {
        avail = await p.availability();
      } catch {
        return { status: "failed", reason: "native_failed" };
      }
      if (avail !== "available") return unsupported("platform", avail);
      try {
        await p.start(content);
      } catch {
        return { status: "failed", reason: "native_failed" };
      }
      active = true;
      return { status: "ok" };
    },
    async update(content) {
      const bad = precheck(content);
      if (bad) return bad;
      if (!active) return { status: "refused", reason: "not_started" };
      try {
        await port!.update(content);
      } catch {
        return { status: "failed", reason: "native_failed" };
      }
      return { status: "ok" };
    },
    async end() {
      if (!active) return { status: "ok" };
      try {
        await port!.end();
      } catch {
        return { status: "failed", reason: "native_failed" };
      }
      active = false;
      return { status: "ok" };
    },
    isActive() {
      return active;
    },
  };
}
