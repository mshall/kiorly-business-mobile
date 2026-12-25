import fs from "node:fs";
import path from "node:path";

/**
 * W484 D2 (Business without Marketplace): the TEST build profile names the Provider Services origin, so `/professional/*` and workspace discovery
 * never depend on the Marketplace origin being set. FIXTURE_TESTED, no network.
 *
 * Repo evidence for the value: on TEST the edge (Caddy, `KX_PROVIDER_SPLIT=on`, kiorly-workspace `infra/tofu/deploy/compose`) routes the provider-owned API paths
 * (`/api/v1/professional/*` among them) on the host `api.test.kiorly.com` to the independent `platform-provider` service; everything else stays on the Marketplace.
 * So the Provider Services TEST origin is the same host, path-routed. There is no separate provider host in the repos.
 */
const root = path.resolve(__dirname, "..", "..");
type Profile = { env?: Record<string, string>; extends?: string };
const eas = JSON.parse(fs.readFileSync(path.join(root, "eas.json"), "utf8")) as { build: Record<string, Profile> };
const resolved = (name: string): Record<string, string> => {
  const p = eas.build[name]; const base = p.extends ? resolved(p.extends) : {};
  return { ...base, ...(p.env ?? {}) };
};
const PROVIDER = "https://api.test.kiorly.com/api/v1";

function load(env: Record<string, string>) {
  jest.resetModules();
  process.env.EXPO_PUBLIC_PROVIDER_API = env.EXPO_PUBLIC_PROVIDER_API ?? "";
  process.env.EXPO_PUBLIC_PLATFORM_API = env.EXPO_PUBLIC_PLATFORM_API ?? "";
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("@/workspace/platform") as typeof import("@/workspace/platform");
}
afterEach(() => { delete process.env.EXPO_PUBLIC_PROVIDER_API; delete process.env.EXPO_PUBLIC_PLATFORM_API; });

describe("EAS TEST profiles name the Provider Services origin", () => {
  it.each(["preview", "kx-test", "kx-test-simulator"])("%s sets EXPO_PUBLIC_PROVIDER_API to the TEST provider origin", (name) => {
    expect(resolved(name).EXPO_PUBLIC_PROVIDER_API).toBe(PROVIDER);
  });
  it("the Marketplace origin stays its own variable", () => {
    expect(resolved("preview").EXPO_PUBLIC_PLATFORM_API).toBeTruthy();
    expect(Object.keys(resolved("preview"))).toEqual(expect.arrayContaining(["EXPO_PUBLIC_PLATFORM_API", "EXPO_PUBLIC_PROVIDER_API"]));
  });
  it("pilot and production set neither origin (the workspace feature stays hidden there)", () => {
    for (const n of ["pilot", "production"]) { expect(resolved(n).EXPO_PUBLIC_PROVIDER_API).toBeUndefined(); expect(resolved(n).EXPO_PUBLIC_PLATFORM_API).toBeUndefined(); }
  });
  it("with the TEST profile's provider origin and NO Marketplace origin, every Business path goes to Provider Services", () => {
    const m = load({ EXPO_PUBLIC_PROVIDER_API: resolved("preview").EXPO_PUBLIC_PROVIDER_API });
    for (const p of ["/professional/me/roles", "/professional/organizations", "/professional/me/home", "/professional/finance/summary", "/professional/calendar"]) expect(m.originFor(p)).toBe(PROVIDER);
    expect(m.WORKSPACE_API_CONFIGURED).toBe(true);
  });
  it("with both origins set, Marketplace-only paths never reach the provider origin", () => {
    const m = load({ ...resolved("preview"), EXPO_PUBLIC_PLATFORM_API: "https://market.example.test/api/v1" });
    expect(m.originFor("/professional/me/roles")).toBe(PROVIDER);
    expect(m.originFor("/medical-travel/agencies")).toBe("https://market.example.test/api/v1");
  });
});
