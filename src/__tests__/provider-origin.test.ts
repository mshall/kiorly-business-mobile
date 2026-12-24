/** AH-C2.b S8 / G10: Business workspace calls reach Provider Services with the Marketplace absent. FIXTURE_TESTED, no network. */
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

describe("originFor", () => {
  it("sends Business paths to the provider origin and Marketplace paths to the Marketplace origin", () => {
    const m = load({ provider: PROVIDER, market: MARKET });
    expect(m.originFor("/professional/me/roles")).toBe(PROVIDER);
    expect(m.originFor("/professional/organizations")).toBe(PROVIDER);
    expect(m.originFor("/medical-travel/agencies")).toBe(MARKET);
    expect(m.originFor("/revenue-assurance/agency/a1/x")).toBe(MARKET);
  });
  it("keeps today's behaviour when no provider origin is set", () => {
    const m = load({ market: MARKET });
    expect(m.originFor("/professional/me/roles")).toBe(MARKET);
    expect(m.WORKSPACE_API_CONFIGURED).toBe(true);
  });
  it("never sends a Marketplace path to the provider origin", () => {
    const m = load({ provider: PROVIDER });
    expect(m.originFor("/medical-travel/agencies")).toBe("");
    expect(m.WORKSPACE_API_CONFIGURED).toBe(true);
  });
  it("is unconfigured only when neither origin exists", () => {
    expect(load({}).WORKSPACE_API_CONFIGURED).toBe(false);
  });
});

describe("platform() with the Marketplace absent", () => {
  const urls: string[] = [];
  const installFetch = () => {
    // after load(): re-requiring the react-native modules re-installs its own fetch polyfill
    global.fetch = (async (url: string) => { urls.push(url); return { ok: true, status: 200, statusText: "ok", text: async () => JSON.stringify({ roles: [] }) }; }) as never;
  };
  beforeEach(() => { urls.length = 0; });
  it("reads roles from the provider origin and makes no Marketplace request", async () => {
    const m = load({ provider: PROVIDER }); installFetch();
    m.lendProductToken({ product: "clinic", token: () => "t" });
    await expect(m.platform("GET", "/professional/me/roles")).resolves.toEqual({ roles: [] });
    expect(urls).toEqual([`${PROVIDER}/professional/me/roles`]);
  });
  it("fails a Marketplace-only path locally, without any request", async () => {
    const m = load({ provider: PROVIDER }); installFetch();
    m.lendProductToken({ product: "clinic", token: () => "t" });
    await expect(m.platform("GET", "/medical-travel/agencies")).rejects.toMatchObject({ code: "PLATFORM_NOT_CONNECTED" });
    expect(urls).toEqual([]);
  });
});
