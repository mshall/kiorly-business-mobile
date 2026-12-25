import type { Unsupported, UnsupportedReason } from "./types";

export const UNSUPPORTED_REASONS: readonly UnsupportedReason[] = [
  "platform",
  "no_native_port",
  "store_not_declared",
  "kill_switch",
  "source_unavailable",
];

export function unsupported(reason: UnsupportedReason): Unsupported {
  return Object.freeze({ status: "unsupported", reason });
}
