import * as fs from "fs";
import * as path from "path";
import { createOfflineQueue, ONLINE_ONLY_CATEGORIES as OFFLINE_E } from "../../../packages/offline/src";
import { createMemoryStorage, createTestVault } from "../../../packages/offline/src/testing";
import { createNetworkAdaptation, decideRetry } from "../../../packages/network-adaptation/src";
import type { NetworkSignalPort } from "../../../packages/network-adaptation/src";
import {
  ONLINE_ONLY_CATEGORIES, SYNC_FLAG_KEY, SYNC_LOCALES, SYNC_MESSAGES, SYNC_MESSAGE_KEYS, SYNC_VERSION, createBackgroundSync, createSyncEngine, isRtlLocale, isSyncEnabled, stateMessageKey, syncMessage,
} from "../../../packages/sync/src";
import type { SyncLane } from "../../../packages/sync/src";
import { createFakeBackgroundPort, createFakeServer, createFakeTransport } from "../../../packages/sync/src/testing";
import { OWNER, op, settle } from "./helpers";

const pkgDir = path.join(__dirname, "../../../packages/sync");
const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"));
const walk = (d: string): string[] => fs.readdirSync(d).flatMap((f) => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p) : [p]; });

describe("messages (ar, en, fr, es)", () => {
  test("every key exists in every locale and the key sets are identical", () => {
    expect([...SYNC_LOCALES]).toEqual(["ar", "en", "fr", "es"]);
    for (const l of SYNC_LOCALES) { expect(Object.keys(SYNC_MESSAGES[l]).sort()).toEqual([...SYNC_MESSAGE_KEYS].sort()); for (const k of SYNC_MESSAGE_KEYS) expect(SYNC_MESSAGES[l][k].trim().length).toBeGreaterThan(10); }
  });
  test("Arabic is Arabic, the others are not, nothing has a placeholder or a technical word", () => {
    for (const k of SYNC_MESSAGE_KEYS) {
      expect(SYNC_MESSAGES.ar[k]).toMatch(/[\u0600-\u06FF]/);
      for (const l of ["en", "fr", "es"] as const) expect(SYNC_MESSAGES[l][k]).not.toMatch(/[\u0600-\u06FF]/);
      for (const l of SYNC_LOCALES) expect(SYNC_MESSAGES[l][k]).not.toMatch(/[{}<>]|undefined|null|Error|SYNC_|OFFLINE_|HTTP/);
    }
    expect(isRtlLocale("ar")).toBe(true); expect(isRtlLocale("fr")).toBe(false);
  });
  test("every engine state has text; an unknown locale or key falls back, never to an empty string", () => {
    for (const s of ["idle", "draining", "waiting_for_network", "backing_off", "needs_sign_in", "disabled", "error"] as const) for (const l of SYNC_LOCALES) expect(syncMessage(stateMessageKey(s), l).length).toBeGreaterThan(10);
    expect(syncMessage("sync.state.idle", "xx")).toBe(SYNC_MESSAGES.en["sync.state.idle"]); expect(syncMessage("nope").length).toBeGreaterThan(10);
  });
});

describe("package fitness", () => {
  test("zero runtime and peer dependencies, own semver, kill switch key", () => {
    expect(pkg.name).toBe("@kiorly/sync"); expect(pkg.version).toBe(SYNC_VERSION); expect(SYNC_VERSION).toBe("0.1.0");
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined(); expect(SYNC_FLAG_KEY).toBe("kuxf.sync");
  });
  test("source imports only its own files", () => {
    const files = walk(path.join(pkgDir, "src")).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(6);
    for (const f of files) for (const m of fs.readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect(m[1].startsWith(".")).toBe(true);
  });
  test("the kill switch reads only an explicit false as off", () => {
    expect(isSyncEnabled(() => false)).toBe(false); expect(isSyncEnabled(() => true)).toBe(true); expect(isSyncEnabled(() => undefined)).toBe(true); expect(isSyncEnabled(() => null)).toBe(true);
    expect(isSyncEnabled(() => { throw new Error("x"); })).toBe(true);
  });
  test("the online-only list cannot drift from @kiorly/offline's", () => { expect([...ONLINE_ONLY_CATEGORIES].sort()).toEqual([...OFFLINE_E].sort()); });
});

describe("the real packages fit together (queue, network adaptation, engine, background port)", () => {
  test("a real offline queue and a real network-adaptation controller drive the engine end to end (types and behaviour)", async () => {
    const signal: NetworkSignalPort = { read: () => ({ connected: true, internetReachable: true, linkType: "wifi", effectiveType: "4g", downlinkMbps: 12, rttMs: 60 }), subscribe: () => () => {} };
    const network = createNetworkAdaptation({ port: signal });
    const queue = createOfflineQueue<string>({ storage: createMemoryStorage(), vault: createTestVault(), defaultClass: "D" });
    const lane: SyncLane = { id: "biz", queue }; // compile-time: the real queue satisfies the structural port
    const server = createFakeServer(); const transport = createFakeTransport(server, { fault: (_r, n) => (n === 1 ? { respond: { status: "retry", httpStatus: 503 } } : undefined) });
    const timers: { fn: () => void; ms: number }[] = [];
    const engine = createSyncEngine({ lanes: [lane], owners: () => [OWNER], transport, network, decideRetry, timer: { setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {} } });
    await queue.enqueue(op("/a")); await queue.enqueue(op("/b"));
    const r = await engine.drain(); await settle();
    expect(r).toMatchObject({ retried: 1, state: "backing_off" });
    expect(timers[0].ms).toBeGreaterThan(0); expect(timers[0].ms).toBeLessThanOrEqual(network.snapshot().budget.retry.maxMs);
    timers[0].fn(); await settle();
    expect(server.applied.map((a) => a.path).sort()).toEqual(["/a", "/b"]); expect(queue.getQueue()).toHaveLength(0);
    const bg = createBackgroundSync({ port: createFakeBackgroundPort(), engine }); expect(await bg.reconcile()).toBe("registered");
    engine.dispose(); network.dispose();
  });
  test("the real queue's default error classifier reads the engine's signals: a conflict parks, a rejected request fails, offline stops", async () => {
    const queue = createOfflineQueue<string>({ storage: createMemoryStorage(), vault: createTestVault(), defaultClass: "D" });
    const server = createFakeServer(); server.finalise("/fin");
    const transport = createFakeTransport(server, { fault: (r) => (r.path === "/rej" ? { respond: { status: "rejected", code: "HTTP_403" } } : undefined) });
    const network = createNetworkAdaptation({ port: { read: () => ({ connected: true }), subscribe: () => () => {} } });
    const engine = createSyncEngine({ lanes: [{ id: "x", queue }], owners: () => [OWNER], transport, network, decideRetry });
    for (const p of ["/fin", "/rej", "/ok"]) await queue.enqueue(op(p));
    await engine.drain();
    expect(queue.getQueue().map((o) => [o.path, o.status])).toEqual([["/fin", "conflict"], ["/rej", "failed"]]); expect(server.applied.map((a) => a.path)).toEqual(["/ok"]);
    engine.dispose(); network.dispose();
  });
});
