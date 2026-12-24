import type { AdaptationSnapshot, SnapshotSource } from "./controller";
import type { ConnectionClass } from "./types";

/** The only shape this package offers for analytics: enums and booleans. No names, addresses, URLs, sizes of a specific file or timestamps. */
export interface NetworkTelemetry {
  readonly enabled: boolean;
  readonly connection: ConnectionClass;
  readonly dataSaver: boolean;
  readonly metered: boolean | null;
  readonly source: SnapshotSource;
}

export function networkTelemetry(s: AdaptationSnapshot): NetworkTelemetry {
  return { enabled: s.enabled, connection: s.connection, dataSaver: s.dataSaver, metered: s.metered, source: s.source };
}
