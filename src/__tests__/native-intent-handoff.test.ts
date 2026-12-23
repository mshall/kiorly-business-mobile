import fs from "node:fs";
import path from "node:path";
import { Linking } from "react-native";
import makeConfig, { patientLinkHost } from "../../app.config";
import { redirectSystemPath } from "../../app/+native-intent";
import { routeForNotification } from "@/lib/notifications";
import { peekPendingRoute, setPendingRoute } from "@/lib/pendingRoute";

jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { extra: { linkHosts: "app.test.kiorly.com", patientLinkHosts: "test.kiorly.com" } } } }));

const root = path.resolve(__dirname, "../..");
const app = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8")).expo;
const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true as never);
const go = (p: string) => redirectSystemPath({ path: p, initial: true });
beforeEach(() => { open.mockClear(); setPendingRoute(null); });

describe("V4-C native intent: app ownership (hosts from build configuration)", () => {
  it("a patient link is handed to the OS without query, and nothing is opened or held here", () => {
    expect(go("https://test.kiorly.com/appointment/apt_1?token=SECRET")).toBe("/");
    expect(open).toHaveBeenCalledWith("https://test.kiorly.com/appointment/apt_1");
    expect(peekPendingRoute()).toBeNull();
  });
  it("a business universal link resolves from `extra` hosts and is held for sign-in", () => {
    expect(go("https://app.test.kiorly.com/open/visit:apt_1")).toBe("/");
    expect(peekPendingRoute()).toBe("/clinic/visit/apt_1");
    expect(open).not.toHaveBeenCalled();
  });
  it("website pages, unknown hosts and look-alikes are never handed over", () => {
    for (const p of ["https://test.kiorly.com/pricing", "https://test.kiorly.com.evil.example/l/x", "https://test.kiorly.com@evil.example/l/x", "https://evil.example/r/AB12CD34"]) expect(go(p)).toBe("/");
    expect(open).not.toHaveBeenCalled();
  });
  it("patient pushes are not routed in this app", () => {
    expect(routeForNotification({ v: 1, i: "li_abcdefghijklmnopqrstuv" }, "clinic")).toBeNull();
    expect(routeForNotification({ app: "patient", template: "sos" }, "clinic")).toBeNull();
  });
  it("build config: each variant recognises its own patient host, never claims it, and the hosts reach `extra`", () => {
    expect(["test", "pilot", "prod", "dev"].map((v) => patientLinkHost(v, {} as never))).toEqual(["test.kiorly.com", "pilot.kiorly.com", "kiorly.com", null]);
    expect(() => patientLinkHost("test", { PATIENT_LINK_HOST: "https://x.example/a" } as never)).toThrow();
    const saved = { ...process.env };
    delete process.env.EAS_BUILD_PROFILE;
    Object.assign(process.env, { APP_ENV: "preview", STAFF_LINK_HOST: "app.test.kiorly.com", SKIP_FIREBASE_CHECK: "1" });
    try {
      const c = makeConfig({ config: app, projectRoot: root } as never);
      expect(c.extra).toMatchObject({ linkHosts: "app.test.kiorly.com", patientLinkHosts: "test.kiorly.com" });
      expect(JSON.stringify([c.ios?.associatedDomains, c.android?.intentFilters])).not.toContain('"test.kiorly.com"');
      expect(c.ios?.associatedDomains).toEqual(["applinks:app.test.kiorly.com"]);
    } finally { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); }
  });
});
