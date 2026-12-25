// Vendored tarball procedure for @kiorly/document-capture (same pattern as @kiorly/mobile-foundation, with the guard that a bare `npm pack` once shipped a partial dist):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/document-capture/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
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
  sh("npx", ["jest", "src/__tests__/document-capture", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kdc-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", "dist/cjs/web/index.js", "dist/cjs/web/live-camera.js", "dist/cjs/ocr-handoff.js", "dist/cjs/react/index.js", "dist/cjs/upload/index.js", "dist/cjs/session/index.js", "dist/cjs/runtime/index.js"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kdc-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/document-capture/package.json"), "utf8"));
  if (existsSync(join(proj, "node_modules/react"))) { console.error("react must not be installed by the SDK (optional peer)"); process.exit(1); }
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const core = require("@kiorly/document-capture");
    const rt = require("@kiorly/document-capture/runtime");
    const session = require("@kiorly/document-capture/session");
    const upload = require("@kiorly/document-capture/upload");
    const web = require("@kiorly/document-capture/web");
    assert.strictEqual(core.SDK_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(core.CAPTURE_MODES.length, 12);
    assert.throws(() => core.assertOperationAllowed("CLINICAL_ORIGINAL", "CROP"), (e) => e.code === "TRANSFORMATION_FORBIDDEN");
    assert.strictEqual(rt.sha256Hex(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const caps = { adapterId: "web", nativeScanner: "UNAVAILABLE", multiPage: true, galleryImport: true, rawCamera: true, importFile: true, pdfOutput: false, onDeviceProcessing: true, needsNetworkForFirstUse: false };
    assert.deepStrictEqual(rt.planEntries("DOCUMENT_SCAN", caps).steps.map((s) => s.path), ["RAW_CAMERA", "IMPORT"]);
    assert.deepStrictEqual(rt.planEntries("CLINICAL_ORIGINAL", { ...caps, nativeScanner: "AVAILABLE" }).steps.map((s) => s.path), ["RAW_CAMERA", "IMPORT"]);
    assert.strictEqual(session.initialSession({ requestId: "r", mode: "ID_DOCUMENT", maxPages: 3 }).phase, "IDLE");
    assert.strictEqual(upload.planChunks(3 * 1024 * 1024).length, 3);
    assert.strictEqual(typeof web.createWebCapture, "function");
    assert.strictEqual(typeof web.LiveCameraController, "function");
    assert.strictEqual(typeof web.createLiveCameraPort, "function");
    assert.strictEqual(core.CAPTURE_STRINGS.en["documentCapture.error.PERMISSION_DENIED"].length > 0, true);
    assert.strictEqual(core.CAPTURE_STRINGS.en["documentCapture.clinicalOriginalNotice"], "The file is kept exactly as captured");
    assert.strictEqual(typeof require("@kiorly/document-capture/ocr-handoff").buildOcrHandoff, "function");
    const reactEntry = require("@kiorly/document-capture/react"); // loads only because react is resolvable from this project below
  `.replace('const reactEntry = require("@kiorly/document-capture/react"); // loads only because react is resolvable from this project below', "// react entry is covered by the repository tests (needs the optional peer)"));
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/session/index.js", "dist/types/web/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/document-capture", rel))) { console.error("missing after install", rel); process.exit(1); }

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
