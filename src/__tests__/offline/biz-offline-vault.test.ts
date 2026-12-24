// PORTED UNCHANGED from src/__tests__/offline-vault.test.ts (Biz): the test bodies are the original ones; only the queue import changed (an @kiorly/offline instance wired with the Biz storage and Biz vault).
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { __forgetKeyForTests, SEALED, open, seal } from "@/offline/vault";
import { asyncStoragePort, bizQueueFacade } from "./fixtures/biz-ports";

const q = bizQueueFacade(asyncStoragePort(), { encryptsAtRest: true, isSealed: (s) => s.startsWith(SEALED), seal, open });

/** S14/§67 offline queue security: encrypted at rest, never written in the clear, never overwritten when it cannot be read, scoped to its owner and product. */
const KEY = "kw-offline-queue-v1";
const op = { product: "clinic" as const, owner: "nurse@x.test", method: "POST" as const, path: "/nurse/patients/p1/vitals", body: { systolic: 120 }, label: "Vitals · Test Patient", clinical: true };
const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const restart = () => { q.__unloadForTests(); __forgetKeyForTests(); };

beforeEach(async () => { await AsyncStorage.clear(); store.clear(); __forgetKeyForTests(); q.__resetForTests(); });

it("stores nothing readable and reads it back after a restart", async () => {
  await q.enqueue(op);
  const raw = (await AsyncStorage.getItem(KEY))!;
  expect(raw.startsWith(SEALED)).toBe(true);
  expect(raw).not.toContain("Test Patient");
  restart();
  expect((await q.loadQueue())[0]).toMatchObject({ label: op.label, body: { systolic: 120 } });
});

it("moves a queue written before encryption under encryption without losing it", async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify([{ ...op, id: "old", status: "pending", attempts: 0, idempotencyKey: "k", createdAt: "2026-12-01T00:00:00Z" }]));
  restart();
  expect(await q.loadQueue()).toHaveLength(1);
  expect((await AsyncStorage.getItem(KEY))!.startsWith(SEALED)).toBe(true);
});

it("keeps what is stored when the Keychain cannot be read, and refuses new writes until it can", async () => {
  await q.enqueue(op);
  const raw = await AsyncStorage.getItem(KEY);
  restart();
  jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error("locked"));
  await expect(q.enqueue({ ...op, label: "second" })).rejects.toThrow("OFFLINE_STORE_UNAVAILABLE");
  expect(await AsyncStorage.getItem(KEY)).toBe(raw);
  expect(await q.loadQueue()).toHaveLength(1);
});

it("does not report a write as queued when it cannot be encrypted", async () => {
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error("keystore"));
  await expect(q.enqueue(op)).rejects.toThrow("keystore");
  expect(q.getQueue()).toHaveLength(0);
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("shows only the signed-in person's records and deletes one product's without touching another's", async () => {
  await q.enqueue(op); await q.enqueue({ ...op, product: "lab" }); await q.enqueue({ ...op, owner: "other@x.test" });
  q.setActiveOwners(["nurse@x.test"]);
  expect(q.visibleQueue()).toHaveLength(2);
  expect(q.snapshot().total).toBe(2);
  expect(q.unsentCount("nurse@x.test", "clinic")).toBe(1);
  await q.clearOwner("nurse@x.test", "clinic");
  expect(q.getQueue().map((o) => `${o.owner}:${o.product}`)).toEqual(["nurse@x.test:lab", "other@x.test:clinic"]);
});
