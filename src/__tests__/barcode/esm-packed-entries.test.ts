// W394 (0.2.1): every public entry of the PACKED tarball must load in a native Node ESM process (no bundler, no transpiler).
// 0.2.0 shipped extensionless relative imports in dist/esm, so `import "@kiorly/barcode/qr"` failed with ERR_MODULE_NOT_FOUND.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repo = join(__dirname, "../../..");
const pkgDir = join(repo, "packages/barcode");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")) as { version: string; exports: Record<string, unknown> };
const entries = Object.keys(pkg.exports).filter((k) => k !== "./package.json");

describe("packed @kiorly/barcode loads in native Node ESM and CJS", () => {
  let work = "";
  let proj = "";
  beforeAll(() => {
    const build = spawnSync(process.execPath, [join(pkgDir, "scripts/build.mjs")], { cwd: repo, encoding: "utf8" });
    if (build.status !== 0) throw new Error(`build failed: ${build.stderr}`);
    work = mkdtempSync(join(tmpdir(), "kbc-esm-"));
    const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
    if (packed.status !== 0) throw new Error(`pack failed: ${packed.stderr}`);
    const tgz = join(work, (JSON.parse(packed.stdout) as { filename: string }[])[0]!.filename);
    proj = join(work, "esm-smoke");
    mkdirSync(proj);
    writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kbc-esm-smoke", version: "0.0.0", private: true, type: "module" }));
    const inst = spawnSync("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], { cwd: proj, encoding: "utf8" });
    if (inst.status !== 0) throw new Error(`install failed: ${inst.stderr}`);
  }, 180_000);
  afterAll(() => { if (work) rmSync(work, { recursive: true, force: true }); });

  const node = (args: string[]) => spawnSync(process.execPath, args, { cwd: proj, encoding: "utf8" });

  it("lists the entries of the exports map", () => {
    expect(entries).toEqual(expect.arrayContaining([".", "./gs1", "./classify", "./router", "./scan", "./qr", "./i18n", "./flag"]));
  });

  it.each(entries)("native ESM import of %s", (entry) => {
    const spec = entry === "." ? "@kiorly/barcode" : `@kiorly/barcode/${entry.slice(2)}`;
    const r = node(["--input-type=module", "-e", `const m = await import(${JSON.stringify(spec)}); if (Object.keys(m).length === 0) throw new Error("empty module");`]);
    expect({ spec, status: r.status, stderr: r.stderr.split("\n")[0] }).toEqual({ spec, status: 0, stderr: "" });
  });

  it("native ESM qr entry encodes the same SVG as the CJS build", () => {
    const text = "https://kiorly.example/l/esm-parity";
    const esm = node(["--input-type=module", "-e", `import { qrSvg } from "@kiorly/barcode/qr"; process.stdout.write(qrSvg(${JSON.stringify(text)}, { compat: "qrcode" }));`]);
    const cjs = node(["-e", `process.stdout.write(require("@kiorly/barcode/qr").qrSvg(${JSON.stringify(text)}, { compat: "qrcode" }));`]);
    expect(esm.status).toBe(0);
    expect(cjs.status).toBe(0);
    expect(esm.stdout.startsWith("<svg ")).toBe(true);
    expect(esm.stdout).toBe(cjs.stdout);
  });

  it.each(entries)("CJS require of %s", (entry) => {
    const spec = entry === "." ? "@kiorly/barcode" : `@kiorly/barcode/${entry.slice(2)}`;
    const r = node(["-e", `require(${JSON.stringify(spec)})`]);
    expect(r.status).toBe(0);
  });

  it("package.json is exported and versioned", () => {
    const r = node(["-e", `process.stdout.write(require("@kiorly/barcode/package.json").version)`]);
    expect(r.stdout).toBe(pkg.version);
  });
});
