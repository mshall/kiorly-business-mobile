// Vendored tarball procedure for @kiorly/printing (same procedure as @kiorly/document-capture; a bare `npm pack` once shipped a partial dist):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/printing/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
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
  sh("npx", ["jest", "src/__tests__/printing", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kpr-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", "dist/cjs/testing/index.js", "dist/cjs/web/index.js", "dist/cjs/node/index.js", "dist/cjs/pdf/builder.js", "dist/cjs/job/queue.js"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kpr-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/printing/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  if (installed.peerDependencies && Object.keys(installed.peerDependencies).length) { console.error("peer dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const fs = require("node:fs");
    const core = require("@kiorly/printing");
    const testing = require("@kiorly/printing/testing");
    const web = require("@kiorly/printing/web");
    const node = require("@kiorly/printing/node");
    assert.strictEqual(core.PRINTING_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(core.KUXF_PRINTING_FLAG, "kuxf.printing");
    assert.strictEqual(core.sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.strictEqual(core.thermalColumns("58mm"), 32);
    assert.strictEqual(core.thermalColumns("80mm"), 48);
    assert.strictEqual(typeof web.createWebPrinter, "function");
    assert.strictEqual(typeof node.nodeDeflate, "function");
    // the core entry must stay free of Node built-ins (it runs on Hermes and in browsers)
    const root = require.resolve("@kiorly/printing").replace(/index\\.js$/, "");
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === "node" ? [] : walk(d + "/" + e.name)) : [d + "/" + e.name]);
    for (const f of walk(root).filter((x) => x.endsWith(".js"))) assert.ok(!/require\\(["']node:/.test(fs.readFileSync(f, "utf8")), "node built-in in core file " + f);
    // the headline guarantee: a failed print is retried without calling the transaction again
    (async () => {
      const printer = testing.createFakePrinter(["PRINTER_OFFLINE", "ok"]);
      const tx = testing.createCountingTransaction("R-1", { clinicNameEn: "C", clinicNameAr: "", receiptNumber: "R-1", patientName: "P", lines: [], total: "1.00", currency: "EGP" });
      const queue = core.createPrintQueue({ printer, pdfPorts: node.createNodePdfPorts() });
      const first = await queue.commitAndPrint({ idempotencyKey: "smoke-1", transaction: tx, print: { templateId: "thermal.payment-receipt", locale: "en", paper: "thermal-58" } });
      assert.strictEqual(first.print, "FAILED");
      const done = await queue.retry(first.job.id);
      assert.strictEqual(done.state, "DONE");
      assert.strictEqual(tx.calls.length, 1);
      assert.strictEqual(printer.paper.length, 1);
      assert.strictEqual(core.pdfMediaBoxWidth(printer.paper[0].document.bytes), 164.41);
      const font = testing.createSyntheticArabicFont();
      const ar = core.createPdfRenderer({ arabicFont: font, deflate: node.nodeDeflate }).build([{ direction: "rtl", rows: [{ kind: "text", text: "مرحبا" }] }], { format: "THERMAL_80" });
      assert.strictEqual(core.countPdfPages(ar), 1);
      console.log("smoke ok");
    })().catch((e) => { console.error(e); process.exit(1); });
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/job/queue.js", "dist/types/web/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/printing", rel))) { console.error("missing after install", rel); process.exit(1); }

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
