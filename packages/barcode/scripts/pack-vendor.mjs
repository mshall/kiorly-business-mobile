// Vendored tarball procedure for @kiorly/barcode (same pattern as @kiorly/document-capture and @kiorly/mobile-foundation; a bare `npm pack` once shipped a partial dist):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/barcode/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { esmEntriesSmoke } from "../../../scripts/esm-pack-smoke.mjs";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(pkgDir, "../..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
const skipTests = process.argv.includes("--skip-tests");
const sh = (cmd, args, cwd, extra = {}) => { const r = spawnSync(cmd, args, { cwd, stdio: "inherit", ...extra }); if (r.status !== 0) { console.error(`FAILED: ${cmd} ${args.join(" ")}`); process.exit(r.status ?? 1); } return r; };

console.log(`== 1. build ${pkg.name}@${pkg.version}`);
sh(process.execPath, [join(pkgDir, "scripts/build.mjs")], repo);
if (!skipTests) {
  console.log("== 2. tests");
  sh("npx", ["jest", "src/__tests__/barcode", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kbc-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", ...["gs1", "classify", "router", "scan", "qr", "i18n", "flag"].map((s) => `dist/cjs/${s}/index.js`), "dist/cjs/qr/segments.js"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kbc-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/barcode/package.json"), "utf8"));
    if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const core = require("@kiorly/barcode");
    const qr = require("@kiorly/barcode/qr");
    const gs1 = require("@kiorly/barcode/gs1");
    const router = require("@kiorly/barcode/router");
    const scan = require("@kiorly/barcode/scan");
    const i18n = require("@kiorly/barcode/i18n");
    const flag = require("@kiorly/barcode/flag");
    require("@kiorly/barcode/classify");
    assert.strictEqual(core.BARCODE_VERSION, ${JSON.stringify(pkg.version)});
    assert.deepStrictEqual(gs1.parseGs1("(01)06223000112345(17)281231(10)BATCH77"), { gtin: "06223000112345", expiry: "2028-12-31", lot: "BATCH77" });
    assert.strictEqual(router.routeForScan("CAI2611200089", ["lab"]), "/lab/accession?code=CAI2611200089");
    assert.strictEqual(core.classifyCode("MRN-1001").kind, "PATIENT_REF");
    const svg = qr.qrSvg("https://kiorly.example/l/smoke");
    assert.ok(svg.startsWith("<svg ") && svg.includes('shape-rendering="crispEdges"'));
    assert.strictEqual(qr.encodeQr("a").version, 1);
    // 0.2.0: compat modes. A digit string uses numeric segments (smaller than byte mode); an empty text is refused like the qrcode library.
    const digits = "0123456789".repeat(12);
    assert.deepStrictEqual(qr.encodeQr(digits, { compat: "qrcode" }).segments, [{ mode: "numeric", length: 120 }]);
    assert.deepStrictEqual(qr.encodeQr(digits).segments, [{ mode: "byte", length: 120 }]);
    assert.ok(qr.encodeQr("https://kiorly.example/l/abc123", { compat: "dental" }).size >= 21);
    assert.throws(() => qr.encodeQr("", { compat: "qrcode" }), (e) => e.code === "INVALID_PAYLOAD");
    assert.ok(qr.qrSvg("https://kiorly.example/l/smoke", { compat: "qrcode" }).startsWith("<svg "));
    assert.strictEqual(scan.createScanDebouncer({ now: () => 0 }).accept("a"), true);
    assert.strictEqual(flag.isBarcodeEnabled({ "kuxf.barcode": false }), false);
    assert.strictEqual(i18n.barcodeLabel("fr", "barcode.close"), "Fermer");
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  // 0.2.1: native Node ESM (no bundler) must load every public entry; 0.2.0 failed with ERR_MODULE_NOT_FOUND on extensionless imports.
  writeFileSync(join(proj, "smoke.mjs"), `
    import assert from "node:assert";
    const entries = ["", "/gs1", "/classify", "/router", "/scan", "/qr", "/i18n", "/flag"];
    for (const e of entries) assert.ok(Object.keys(await import("@kiorly/barcode" + e)).length > 0, e);
    const { qrSvg } = await import("@kiorly/barcode/qr");
    assert.ok(qrSvg("https://kiorly.example/l/smoke", { compat: "qrcode" }).startsWith("<svg "));
  `);
  sh(process.execPath, [join(proj, "smoke.mjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/qr/index.js", "dist/types/gs1/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/barcode", rel))) { console.error("missing after install", rel); process.exit(1); }

  // Native Node ESM and CJS import of every exports-map entry (W410, shared helper).
  esmEntriesSmoke(proj, JSON.parse(readFileSync(join(proj, "node_modules", pkg.name, "package.json"), "utf8")));

  console.log("== 5. vendor copy and checksum");
  const sum = createHash("sha256").update(readFileSync(tgz)).digest("hex");
  mkdirSync(join(repo, "vendor"), { recursive: true });
  const dest = join(repo, "vendor", info.filename);
  copyFileSync(tgz, dest);
  writeFileSync(`${dest}.sha256`, `${sum}  ${info.filename}\n`);
  console.log(`   ${dest}\n   sha256 ${sum}`);
} finally { rmSync(work, { recursive: true, force: true }); }
