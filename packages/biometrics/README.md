# @kiorly/biometrics (v0.1.1, CAP-02)

Biometric screen lock and server-verified step-up, as two separate things that can never be mistaken for each other. Pure TypeScript, zero runtime dependencies, no React, no native import. Tests: `src/__tests__/biometrics/` (synthetic, fake ports, no device).

## The one rule

> A local biometric prompt is a **screen lock**. It is never authentication and never step-up. A step-up always needs a **server-verified** assertion (passkey/WebAuthn, or the existing privileged MFA pool).

How the code enforces it:

- Two result types that are not assignable to each other: `LocalUnlockResult` (assurance `DEVICE_LOCAL`, scope `SCREEN_LOCK`, from `lock`) and `StepUpGrant` (assurance `PASSKEY_UP` | `PASSKEY_UV` | `PRIVILEGED_MFA`, from `step-up`).
- A `StepUpGrant` can only be minted inside `runStepUp`, after the server's verdict matched the challenge, purpose, method and level. It is also registered in a private `WeakSet`: copies, JSON round trips, proxies and hand-built objects are not grants at runtime.
- `StepUpRequirement.minAssurance` cannot name `DEVICE_LOCAL`; `satisfiesStepUp` refuses a local result with the code `LOCAL_ONLY`.
- The step-up module has no biometric port, so a biometric cannot take part in it, not even as a fallback. No provider available means `NOT_AVAILABLE` (denied).
- `kuxf.biometrics` OFF switches the lock layer off. It is not read anywhere in step-up, so the kill switch can never relax a server requirement.

## Biometric data

The package never stores, transmits or logs biometric templates or raw biometric data, and has nowhere to put them: the port returns an enumerated code (`SUCCESS`, `CANCELLED`, `FAILED`, `LOCKOUT`, `NOT_AVAILABLE`, `NOT_ENROLLED`, `ERROR`), rebuilt from an allowlist (`sanitizePromptOutcome`), so an adapter that leaks an extra field is stripped. The only persisted values are the two lock preferences (`kw-lock-enabled`, `kw-lock-grace-s`), through your own `PrefsPort`. Events (`LockEvent`) are enumerations only. Nothing here logs.

## Entry points (import only what you need)

| Entry | Contents |
|---|---|
| `@kiorly/biometrics` | assurance levels, `BiometricPort` and outcome sanitising, `createLazyBiometricPort`, constants, strings (ar, en, fr, es) |
| `.../lock` | `LockController`, `shouldLock`, `normalizeGraceSeconds`, `LocalUnlockResult` |
| `.../step-up` | `runStepUp`, `ensureStepUp`, `satisfiesStepUp`, `requireStepUp`, `StepUpGrantStore`, parsers, `bindGrantsToLock` |
| `.../expo` | `createExpoBiometricPort(await import("expo-local-authentication"), resolveMessage, Platform.OS === "web")` |
| `.../strings` | the string table only |
| `.../testing` | fakes: `FakeBiometricPort`, `MemoryPrefs`, `ManualClock`, `FakeStepUpTransport`, `FakeProvider`, sample challenge and verdict |

## Lock

```ts
const lock = new LockController({ port: createLazyBiometricPort(async () => createExpoBiometricPort(await import("expo-local-authentication"), msg, Platform.OS === "web")), prefs });
lock.setKillSwitch(flags.get("kuxf.biometrics"));   // false turns the layer off; true or unknown keeps it on
await lock.init();                                   // enabled => LOCKED on cold start
AppState.addEventListener("change", (s) => (s === "active" ? lock.onForeground() : lock.onBackground()));
```

Fail closed: unreadable settings, biometrics that vanished while the lock is on (the current app unlocks silently here), lockout and a clock that moved backwards all keep the app LOCKED with `requiresReauth`; only a successful prompt or `resetAfterServerSignIn()` (after a genuine server sign-in) opens it.

## Step-up

```ts
const req = { purpose: "payout.change", minAssurance: "PASSKEY_UV", maxAgeSeconds: 300 } as const;
const r = await ensureStepUp(req, { transport, providers: [passkeyProvider, mfaProvider], now: Date.now }, store);
if (!r.ok) show(r.code);                        // every failure is a denial code
else await api.post("/payout", body, { headers: { "x-step-up-proof": requireStepUp(r.grant, req, Date.now()) } });
```

The server re-verifies the proof on every protected request; the client check is a convenience, not the control. Server contract: Clinic mailbox REQUEST from W370 (proposal, not adopted).

## Adoption (phase B, not part of 0.1.0)

1. `npm run pack:biometrics` (build, tests, `npm pack`, smoke install, checksum, copy to `vendor/` with a `.sha256` file; never a bare `npm pack`), then `"@kiorly/biometrics": "file:vendor/kiorly-biometrics-0.1.0.tgz"` in the consuming app.
2. Business app: replace the body of `src/auth/lock.tsx` with `LockController` behind the existing `useLock` context (same keys, same default, so settings carry over). Add the vanished-enrolment sign-in screen.
3. Kiorly app: lock wiring after the Business app is proven.
4. Step-up: wait for the backend endpoints (REQUEST), then add a passkey `AssertionProvider` (native client needs a development build and device evidence) and a privileged-MFA provider.
5. Register `kuxf.biometrics` (done in contracts by this increment) and read it through the flag snapshot.

## Device evidence (UNVERIFIED)

Nothing here was run on a device. Expo behaviour is mapped from the library's documented result codes. Before claiming a platform: iOS (Face ID usage string present, passcode fallback), Android (Class 2 and Class 3, `DEVICE_CREDENTIAL`), Huawei and HarmonyOS (no GMS; FIDO and biometric paths UNVERIFIED), lockout and enrolment-removal behaviour, background grace on real app switching.
