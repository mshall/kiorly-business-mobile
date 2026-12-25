import type { Unsupported, UnsupportedReason } from "./types";

export const UNSUPPORTED_REASONS: readonly UnsupportedReason[] = [
  "platform",
  "no_native_port",
  "kill_switch",
  "transport_unavailable",
];

const MESSAGE_KEYS: Record<UnsupportedReason, string> = {
  platform: "queue.unsupported.platform",
  no_native_port: "queue.unsupported.no_native_port",
  kill_switch: "queue.unsupported.kill_switch",
  transport_unavailable: "queue.unsupported.transport_unavailable",
};

export function unsupported(reason: UnsupportedReason, detail?: string): Unsupported {
  return detail === undefined
    ? { supported: false, status: "unsupported", reason, messageKey: MESSAGE_KEYS[reason] }
    : { supported: false, status: "unsupported", reason, messageKey: MESSAGE_KEYS[reason], detail };
}
