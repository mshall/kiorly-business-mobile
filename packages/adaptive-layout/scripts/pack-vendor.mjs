// Vendored tarball procedure for @kiorly/adaptive-layout (same pattern as @kiorly/document-capture; a bare `npm pack` once shipped a partial dist elsewhere):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/adaptive-layout/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(pkgDir, "../..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
const skipTests = process.argv.includes("--skip-tests");
const sh = (cmd, args, cwd, extra = {}) => { const r = spawnSync(cmd, args, { cwd, stdio: "inherit", ...extra }); if (r.status !== 0) { console.error(`FAILED: ${cmd} ${args.join(" ")}`); process.exit(r.status ?? 1); } return r; };

console.log(`== 1. build ${pkg.name}@${pkg.version}`);
sh(process.execPath, [join(pkgDir, "scripts/build.mjs")], repo);
if (!skipTests) {
  console.log("== 2. tests");
  sh("npx", ["jest", "src/__tests__/adaptive-layout", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kadaptivelayout-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json","README.md","CHANGELOG.md","dist/cjs/index.js","dist/esm/index.js","dist/types/index.d.ts","dist/cjs/breakpoints/index.js","dist/types/breakpoints/index.d.ts","dist/cjs/window/index.js","dist/types/window/index.d.ts","dist/cjs/grid/index.js","dist/types/grid/index.d.ts","dist/cjs/rtl/index.js","dist/types/rtl/index.d.ts","dist/cjs/fold/index.js","dist/types/fold/index.d.ts","dist/cjs/layout/index.js","dist/types/layout/index.d.ts","dist/cjs/i18n/index.js","dist/types/i18n/index.d.ts","dist/cjs/flag/index.js","dist/types/flag/index.d.ts"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kadaptivelayout-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/adaptive-layout/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  if (installed.peerDependencies && Object.keys(installed.peerDependencies).length) { console.error("peer dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const core = require("@kiorly/adaptive-layout");
    const b = require("@kiorly/adaptive-layout/breakpoints"); const w = require("@kiorly/adaptive-layout/window"); const g = require("@kiorly/adaptive-layout/grid");
    const r = require("@kiorly/adaptive-layout/rtl"); const f = require("@kiorly/adaptive-layout/fold"); const l = require("@kiorly/adaptive-layout/layout");
    const i = require("@kiorly/adaptive-layout/i18n"); const fl = require("@kiorly/adaptive-layout/flag");
    assert.strictEqual(core.ADAPTIVE_LAYOUT_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(b.widthClass(600), "medium");
    assert.strictEqual(w.normalizeMetrics(null).width, 360);
    assert.strictEqual(g.gridColumns({ width: 390, minItemWidth: 160 }).columns, 2);
    assert.strictEqual(r.directionFor("ar"), "rtl"); assert.strictEqual(r.shouldMirror("imaging", "rtl"), false);
    assert.strictEqual(f.splitAtHinge({ width: 1000, height: 700 }, { x: 480, y: 0, width: 40, height: 700, orientation: "vertical" }).second.x, 520);
    assert.strictEqual(l.resolveLayout({ window: { width: 1024, height: 768 } }).mode, "two-pane");
    assert.strictEqual(l.resolveLayout({ window: { width: 1024, height: 768 }, enabled: false }).mode, "single");
    assert.strictEqual(i.layoutString("ar", "navigation").length > 0, true);
    assert.strictEqual(fl.ADAPTIVE_LAYOUT_FLAG_KEY, "kuxf.adaptive_layout");
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  writeFileSync(join(proj, "smoke.mjs"), `import { resolveLayout, ADAPTIVE_LAYOUT_VERSION } from "@kiorly/adaptive-layout"; import { widthClass } from "@kiorly/adaptive-layout/breakpoints"; if (ADAPTIVE_LAYOUT_VERSION !== ${JSON.stringify(pkg.version)} || widthClass(840) !== "expanded" || resolveLayout({ window: { width: 390, height: 844 } }).mode !== "single") process.exit(1);`);
  sh(process.execPath, [join(proj, "smoke.mjs")], proj);

  for (const rel of ["dist/esm/index.js","dist/esm/breakpoints/index.js","dist/types/flag/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/adaptive-layout", rel))) { console.error("missing after install", rel); process.exit(1); }

  console.log("== 5. vendor copy and checksum");
  const sum = createHash("sha256").update(readFileSync(tgz)).digest("hex");
  mkdirSync(join(repo, "vendor"), { recursive: true });
  const dest = join(repo, "vendor", info.filename);
  copyFileSync(tgz, dest);
  writeFileSync(`${dest}.sha256`, `${sum}  ${info.filename}\n`);
  console.log(`   ${dest}\n   sha256 ${sum}`);
} finally { rmSync(work, { recursive: true, force: true }); }
