// W410: every vendored @kiorly/* package under packages/* (with a scripts/build.mjs) must load every exports-map entry from the PACKED tarball
// in a native Node ESM process (no bundler) and in CJS. Generalises W394's barcode test. 0.2.0 barcode shipped extensionless relative
// imports in dist/esm (ERR_MODULE_NOT_FOUND); the other packages used the same build script.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repo = join(__dirname, "../../..");
const packagesDir = join(repo, "packages");
const names = readdirSync(packagesDir).filter((n) => existsSync(join(packagesDir, n, "scripts/build.mjs"))).sort();

type Manifest = { name: string; version: string; exports: Record<string, unknown>; peerDependencies?: Record<string, string> };
const manifest = (n: string): Manifest => JSON.parse(readFileSync(join(packagesDir, n, "package.json"), "utf8")) as Manifest;
const specOf = (pkg: string, entry: string) => (entry === "." ? pkg : `${pkg}/${entry.slice(2)}`);

describe("package set", () => {
  it("covers every KUXF package that has a build script", () => {
    expect(names).toEqual(expect.arrayContaining(["barcode", "biometrics", "deep-links", "document-capture", "network-adaptation", "offline", "printing", "search", "secure-sharing", "signature", "sync"]));
  });
});

describe.each(names)("packed @kiorly/%s loads in native Node ESM and CJS", (name) => {
  const pkgDir = join(packagesDir, name);
  const m = manifest(name);
  const entries = Object.keys(m.exports).filter((k) => k !== "./package.json");
  let work = "";
  let proj = "";
  beforeAll(() => {
    const build = spawnSync(process.execPath, [join(pkgDir, "scripts/build.mjs")], { cwd: repo, encoding: "utf8" });
    if (build.status !== 0) throw new Error(`build failed: ${build.stderr}`);
    work = mkdtempSync(join(tmpdir(), `kpe-${name}-`));
    const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
    if (packed.status !== 0) throw new Error(`pack failed: ${packed.stderr}`);
    const tgz = join(work, (JSON.parse(packed.stdout) as { filename: string }[])[0]!.filename);
    proj = join(work, "smoke");
    mkdirSync(proj);
    writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kpe-smoke", version: "0.0.0", private: true, type: "module" }));
    const inst = spawnSync("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock", "--legacy-peer-deps"], { cwd: proj, encoding: "utf8" });
    if (inst.status !== 0) throw new Error(`install failed: ${inst.stderr}`);
    // Peer dependencies are the host app's; link the repo copy so a peer-only import does not mask a real specifier defect.
    for (const peer of Object.keys(m.peerDependencies ?? {})) {
      const src = join(repo, "node_modules", peer);
      if (existsSync(src)) symlinkSync(src, join(proj, "node_modules", peer), "dir");
    }
  }, 240_000);
  afterAll(() => { if (work) rmSync(work, { recursive: true, force: true }); });

  const node = (args: string[]) => spawnSync(process.execPath, args, { cwd: proj, encoding: "utf8" });

  it("exports map lists at least one entry", () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it.each(entries)("native ESM import of %s", (entry) => {
    const spec = specOf(m.name, entry);
    const r = node(["--input-type=module", "-e", `const m = await import(${JSON.stringify(spec)}); if (Object.keys(m).length === 0) throw new Error("empty module");`]);
    expect({ spec, status: r.status, stderr: r.stderr.split("\n")[0] }).toEqual({ spec, status: 0, stderr: "" });
  });

  it.each(entries)("CJS require of %s", (entry) => {
    const spec = specOf(m.name, entry);
    const r = node(["-e", `require(${JSON.stringify(spec)})`]);
    expect({ spec, status: r.status, stderr: r.stderr.split("\n")[0] }).toEqual({ spec, status: 0, stderr: "" });
  });

  it("package.json is exported and versioned", () => {
    const r = node(["-e", `process.stdout.write(require(${JSON.stringify(`${m.name}/package.json`)}).version)`]);
    expect(r.stdout).toBe(m.version);
  });

  if (name === "barcode") {
    it("native ESM qr entry encodes the same SVG as the CJS build", () => {
      const text = "https://kiorly.example/l/esm-parity";
      const esm = node(["--input-type=module", "-e", `import { qrSvg } from "@kiorly/barcode/qr"; process.stdout.write(qrSvg(${JSON.stringify(text)}, { compat: "qrcode" }));`]);
      const cjs = node(["-e", `process.stdout.write(require("@kiorly/barcode/qr").qrSvg(${JSON.stringify(text)}, { compat: "qrcode" }));`]);
      expect(esm.status).toBe(0);
      expect(cjs.status).toBe(0);
      expect(esm.stdout.startsWith("<svg ")).toBe(true);
      expect(esm.stdout).toBe(cjs.stdout);
    });
  }
});
