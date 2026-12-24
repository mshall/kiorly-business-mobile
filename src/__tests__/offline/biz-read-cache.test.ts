// PORTED UNCHANGED from src/__tests__/read-cache.test.ts (Biz): the test bodies are the original ones; the cache is now an @kiorly/offline instance (class A) with the same fake vault.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { cacheKey } from "../../../packages/offline/src";
import { asyncStoragePort, bizReadCacheFacade } from "./fixtures/biz-ports";

const seal = async (t: string) => `sealed:${Buffer.from(t).toString("base64")}`;
const open = async (s: string) => (s.startsWith("sealed:") ? Buffer.from(s.slice(7), "base64").toString() : null);
const { clearReadCache, readCache, writeCache } = bizReadCacheFacade(asyncStoragePort(), { encryptsAtRest: true, isSealed: (s) => s.startsWith("sealed:"), seal, open });

beforeEach(async () => { await AsyncStorage.clear(); });

it("stores nothing readable and gives the copy back within a day", async () => {
  const key = cacheKey("clinic", "/patients");
  await writeCache(key, { name: "Synthetic Person" });
  expect(await AsyncStorage.getItem(key)).not.toContain("Synthetic");
  expect((await readCache<{ name: string }>(key))?.data.name).toBe("Synthetic Person");
  expect(await readCache(key, Date.now() + 25 * 3600 * 1000)).toBeNull();
});

it("wipes one product's copies and leaves the rest", async () => {
  await writeCache(cacheKey("clinic", "/a"), 1);
  await writeCache(cacheKey("lab", "/b"), 2);
  await AsyncStorage.setItem("kw-theme", "dark");
  await clearReadCache("clinic");
  expect([...(await AsyncStorage.getAllKeys())].sort()).toEqual([cacheKey("lab", "/b"), "kw-theme"].sort());
});
