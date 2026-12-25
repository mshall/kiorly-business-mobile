# Changelog

## 0.1.0

- Initial pure TypeScript CAP-25 patient live-position client (`@kiorly/queue` 0.1.0): `deriveView` with non-WAITING null position/estimate and `live`/`stale`/`offline` freshness; KVF and Clinic display board adapters (clinician/room fields dropped); transport fallback push->sse->poll with injected CAP-05 backoff port, monotonic `asOf` and generation guards, bounded offline reconnect rounds and single-view class A cache; closed 3-key `LiveSurfaceContent` with pure UTF-8 4KB bound check and lifecycle controller; kill switch `kuxf.queue` + `Unsupported` union; ar/en/fr/es estimate ('about'), position-ahead (non-ordinal) and rate-limited announcement helpers; `./testing` manual timer, transport, cache and surface fakes.
