import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { MEDICAL_DEVICES_VERSION, parseMeasurement } from "../../../packages/medical-devices/src";
import { bytesOf } from "../../../packages/medical-devices/src/testing";

const root = join(__dirname, "../../../packages/medical-devices");
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("@kiorly/medical-devices package hygiene and pure boundary", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));

  it("modular sources (>=8 .ts files) and relative-only imports (zero runtime deps)", () => {
    expect(sources.length).toBeGreaterThanOrEqual(8);
    for (const f of sources) {
      for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
        expect({ f, dep: m[1], relative: m[1]!.startsWith(".") }).toEqual({ f, dep: m[1], relative: true });
      }
    }
  });

  it("no clock, random, timer, storage, network, console, RN/Expo or DOM access directly in src", () => {
    const rx = /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|console\.|Date\.now|new Date|Math\.random|require\(|react-native|expo-|document\.|setTimeout|clearTimeout|setInterval|structuredClone/;
    for (const f of sources) {
      const clean = readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
      expect({ f, hit: rx.test(clean) }).toEqual({ f, hit: false });
    }
  });

  it("package.json metadata and exports exact", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.name).toBe("@kiorly/medical-devices");
    expect(pkg.version).toBe(MEDICAL_DEVICES_VERSION);
    expect(pkg.version).toBe("0.1.0");
    expect(pkg.private).toBe(true);
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toBeUndefined();
    expect(Object.keys(pkg.exports)).toEqual([".", "./testing", "./package.json"]);
    expect(pkg.scripts.build).toBe("node scripts/build.mjs");
    expect(pkg.scripts["pack:vendor"]).toBe("node scripts/pack-vendor.mjs");
    expect(existsSync(join(root, "README.md")) && existsSync(join(root, "CHANGELOG.md"))).toBe(true);
  });

  it("parseMeasurement on arbitrary byte slices and bad input never throws or logs", () => {
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (let len = 0; len < 32; len += 1) {
        const bytes = new Uint8Array(len).fill(len * 7);
        for (const kind of ["glucose", "blood_pressure", "pulse_oximeter", "thermometer", "weight_scale"] as const) {
          const out = parseMeasurement(kind, bytes);
          expect(["parsed", "special", "malformed"]).toContain(out.status);
          const s = JSON.stringify(out);
          expect(s).not.toContain('"NaN"');
        }
      }
      expect(parseMeasurement("glucose", null as unknown as Uint8Array)).toEqual({ status: "malformed", kind: "glucose", field: "bytes" });
      expect(parseMeasurement("unknown" as never, bytesOf(1, 2))).toMatchObject({ status: "malformed", field: "kind" });
      expect(logSpy.mock.calls.length + errSpy.mock.calls.length).toBe(0);
    } finally {
      logSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});
