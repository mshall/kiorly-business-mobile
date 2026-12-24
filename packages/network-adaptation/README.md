# @kiorly/network-adaptation 0.1.0

KUXF capability CAP-05. Tells the app how good the connection is and what a transfer may cost, so media, sync and document upload adapt instead of failing. Pure TypeScript, zero runtime dependencies, no Marketplace dependency. Status labels: BUILT and FIXTURE_TESTED (fake ports). No device claim: nothing here has run on a phone or in a browser matrix (UNVERIFIED).

## Use

```ts
import NetInfo from "@react-native-community/netinfo";
import { createNetInfoPort, createNetworkAdaptation, isNetworkAdaptationEnabled, decideRetry } from "@kiorly/network-adaptation";

const adaptation = createNetworkAdaptation({
  port: createNetInfoPort(NetInfo),               // web: createWebNetworkPort()
  isEnabled: () => isNetworkAdaptationEnabled(readFlag),   // kuxf.network_adaptation, default ON
  preference: () => userChoice,                    // "AUTO" | "DATA_SAVER" | "FULL"
});
const { connection, budget, dataSaver } = adaptation.snapshot();
adaptation.subscribe((s) => rerender(s));
adaptation.recordTransfer({ bytes, ms, ok });      // refines UNKNOWN into SLOW or FAST after 3 real transfers
```

Selective imports: `@kiorly/network-adaptation/classify`, `/backoff`, `/budgets`, `/ports`, `/controller`, `/strings`, `/flag`.

## Rules the package enforces (all tested)

- Absence of the API or of a signal is `UNKNOWN`, and `UNKNOWN` budgets are never larger than `MODERATE`. Nothing reaches `FAST` without evidence. Wi-Fi alone is not evidence of speed.
- Offline: `transfersAllowed` is false and `decideRetry` answers `WAIT_FOR_NETWORK`; attempts are not spent while offline.
- A request that may already have been applied is never retried unless `idempotent: true` (payments, prints, clinical writes are the caller's `false`).
- Clinical originals, DICOM, wound, dermatology, dental and aesthetics photographs and calibrated inputs are never resized or recompressed because of the network (`imageTreatment`). They go slower or later.
- No identifiers: the ports copy only the whitelisted fields; telemetry is enums and booleans.
- Kill switch off: the package behaves like the apps did before it (`STATIC_BUDGET`).

## Adopting it (for the owners of these packages; this package changes none of them)

1. Document Capture `runUpload`: pass `chunkBytes: budget.chunkBytes` into `planChunks`, `maxAttempts: budget.retry.maxAttempts`, `baseDelayMs: budget.retry.baseMs`, and `sleep: createJitteredSleep(realSleep)` (the runner's computed delay becomes the upper bound). Check `shouldDeferUpload(budget, { bytes, urgent })` before starting; call `adaptation.recordTransfer` from `putChunk`.
2. Business `src/offline/network.ts`: keep `isOnline` as is; build the adaptation controller beside it with `createNetInfoPort(NetInfo)` and use `decideRetry` in the replay path (`idempotent` is true only for items carrying an idempotency key).
3. Media (KUXF-04): read `imageTreatment(kind, budget)` for delivery and preview copies.
4. Server outbox and resilience code (backend-components `outbox-resilience`): `backoffDelayMs` and `applyJitter` are pure and can replace the per-repo copies; owner decision.

## Not included

Failure-streak based downgrade, background reachability probes, and any UI component. Web Network Information support is limited (Chromium family; Safari and Firefox UNVERIFIED), so on web the class is often `UNKNOWN` until real transfers are measured.
