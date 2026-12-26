/** W592-K5: Marketplace-only handles never fall back to the Provider origin when Marketplace is absent, and client errors stay typed. FIXTURE_TESTED, no network. */
const PROVIDER = "https://provider.example.test/api/v1";
const MARKET = "https://market.example.test/api/v1";

function load(env: { provider?: string; market?: string }) {
  jest.resetModules();
  process.env.EXPO_PUBLIC_PROVIDER_API = env.provider ?? "";
  process.env.EXPO_PUBLIC_PLATFORM_API = env.market ?? "";
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("@/workspace/platform") as typeof import("@/workspace/platform");
}
afterEach(() => { delete process.env.EXPO_PUBLIC_PROVIDER_API; delete process.env.EXPO_PUBLIC_PLATFORM_API; });

const MP_PATHS = [
  "/medical-travel/agencies",
  "/revenue-assurance/agency/a1/actions",
  "/surgical/partners",
  "/surgical-care/partners/hospital/f1/cases",
];

describe("Marketplace handle origin classification (W592-K5)", () => {
  it("routes every Marketplace handle (including surgical-care) to Marketplace origin only, never Provider origin", () => {
    const m = load({ provider: PROVIDER, market: MARKET });
    for (const p of MP_PATHS) {
      expect(m.isMarketplacePath(p)).toBe(true);
      expect(m.originFor(p)).toBe(MARKET);
    }
    for (const b of ["/professional/me/roles", "/professional/organizations", "/professional/me/home"]) {
      expect(m.isMarketplacePath(b)).toBe(false);
      expect(m.originFor(b)).toBe(PROVIDER);
    }
  });

  it("never sends a Marketplace handle to Provider origin when Marketplace origin is unset", () => {
    const m = load({ provider: PROVIDER, market: "" });
    for (const p of MP_PATHS) expect(m.originFor(p)).toBe("");
  });

  it("refuses surgical-care locally with PLATFORM_NOT_CONNECTED and zero fetch calls when Marketplace is absent", async () => {
    const urls: string[] = [];
    const m = load({ provider: PROVIDER, market: "" });
    global.fetch = (async (url: string) => { urls.push(url); return { ok: true, status: 200, statusText: "ok", text: async () => "{}" }; }) as never;
    m.lendProductToken({ product: "clinic", token: () => "local-borrowed-token" });
    await expect(m.platform("GET", "/surgical-care/partners/hospital/f1/cases")).rejects.toMatchObject({ code: "PLATFORM_NOT_CONNECTED" });
    expect(urls).toEqual([]);
  });

  it("wraps a Marketplace handle timeout-abort in typed NETWORK ApiError without leaking the bearer token", async () => {
    const m = load({ provider: PROVIDER, market: MARKET });
    global.fetch = (async () => { throw Object.assign(new Error("request aborted after 20s timeout"), { name: "AbortError" }); }) as never;
    m.lendProductToken({ product: "clinic", token: () => "super-secret-bearer-value" });
    const err = await m.platform("GET", "/medical-travel/agencies").catch((e: unknown) => e) as { code?: string; status?: number; message: string };
    expect(err.code).toBe("NETWORK");
    expect(err.status).toBe(0);
    expect(JSON.stringify({ message: err.message })).not.toContain("super-secret-bearer-value");
  });

  it("preserves 404 FEATURE_DISABLED and 404 NOT_FOUND distinction so UI picks unavailable vs error state", async () => {
    let status = 404; let body: unknown = { code: "FEATURE_DISABLED" };
    const m = load({ provider: PROVIDER, market: MARKET });
    global.fetch = (async () => ({ ok: false, status, statusText: "Not Found", text: async () => JSON.stringify(body) })) as never;
    m.lendProductToken({ product: "clinic", token: () => "t" });
    await expect(m.platform("GET", "/medical-travel/agencies")).rejects.toMatchObject({ status: 404, code: "FEATURE_DISABLED" });
    body = { code: "NOT_FOUND" };
    await expect(m.platform("GET", "/medical-travel/agencies")).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    expect(status).toBe(404);
  });
});
