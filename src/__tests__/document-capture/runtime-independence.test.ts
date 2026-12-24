import * as fs from "fs";
import * as path from "path";

const root = path.join(__dirname, "../../../packages/document-capture");
const walk = (d: string): string[] => fs.readdirSync(d).flatMap((f) => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (p: string) => path.relative(path.join(root, "src"), p);
const files = walk(path.join(root, "src")).filter((f) => f.endsWith(".ts"));
const code = (f: string) => fs.readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("*") && !l.trim().startsWith("//") && !l.trim().startsWith("/**")).join("\n");

const FORBIDDEN = [
  /from\s+["'](react-native|expo)/, /require\(["'](react-native|expo)/,
  /@google-mlkit|@react-native-ml-kit|react-native-mlkit|play-services|com\.google\.|firebase/i,
  /@huawei|hms-core|@hmscore|com\.huawei/i,
  /@aws-sdk|aws-sdk|\.amazonaws\./i, /kiorly-marketplace|@kiorly\/marketplace|@kiorly\/(ui-components|contracts|field-visit|mobile-foundation)/,
  /from\s+["'](fs|path|crypto|child_process|net|http|https)["']/, /console\.(log|info|debug|warn|error)/, /\bfetch\(/, /XMLHttpRequest/, /\blocalStorage\b|\bAsyncStorage\b/,
];

describe("package independence, whole tree (contract, runtime, upload, web, react)", () => {
  it("sees the runtime folders (guards against the scan silently matching nothing)", () => {
    const dirs = new Set(files.map((f) => rel(f).split(path.sep)[0]));
    for (const d of ["runtime", "session", "upload", "web", "react"]) expect(dirs.has(d)).toBe(true);
    expect(files.length).toBeGreaterThan(30);
  });
  it.each(files.map((f) => [rel(f)]))("%s: no native, vendor, cloud, Marketplace, network, storage or logging import", (f) => {
    const src = code(path.join(root, "src", f));
    for (const re of FORBIDDEN) expect(src).not.toMatch(re);
  });
  it("only src/react imports react, and nothing else imports another package at all", () => {
    for (const f of files) {
      const imports = [...code(f).matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
      for (const i of imports) {
        if (i.startsWith(".")) continue;
        expect(rel(f).startsWith("react" + path.sep) && i === "react").toBe(true);
      }
    }
  });
  it("the core entry never imports the react folder, the web folder, the session folder or the upload folder (tree-shakable entry points)", () => {
    const top = files.filter((f) => !rel(f).includes(path.sep));
    for (const f of top) expect(code(f)).not.toMatch(/from\s+["']\.\/(react|web|session|upload|runtime)/);
  });
  it("the web entry does not import the react entry and the react entry only imports session code", () => {
    for (const f of files.filter((x) => rel(x).startsWith("web" + path.sep))) expect(code(f)).not.toMatch(/\.\.\/react/);
    for (const f of files.filter((x) => rel(x).startsWith("react" + path.sep))) for (const m of code(f).matchAll(/from\s+["'](\.[^"']+)["']/g)) expect(m[1]).toMatch(/^\.\.\/(session|types)/);
  });
  it("package.json: zero runtime dependencies, react only as an optional peer, one export per entry point, version bumped", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(pkg.peerDependencies).toEqual({ react: ">=18" }); expect(pkg.peerDependenciesMeta.react.optional).toBe(true);
    expect(Object.keys(pkg.exports).sort()).toEqual([".", "./ocr-handoff", "./package.json", "./react", "./runtime", "./session", "./upload", "./web"]);
    expect(pkg.version).toBe("0.3.1"); expect(pkg.sideEffects).toBe(false);
    expect(fs.readFileSync(path.join(root, "src/index.ts"), "utf8")).toContain('SDK_VERSION = "0.3.1"');
  });
  it("CHANGELOG records 0.3.0 and 0.2.0 as minor, additive releases", () => {
    const log = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
    expect(log).toMatch(/## 0\.3\.0/); expect(log).toMatch(/## 0\.2\.0/); expect(log).toMatch(/minor/i); expect(log).toMatch(/## 0\.1\.0/);
  });
});
