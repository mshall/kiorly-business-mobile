// Vendored tarball procedure for @kiorly/accessibility (same pattern as @kiorly/document-capture; a bare `npm pack` once shipped a partial dist elsewhere):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/accessibility/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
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
  sh("npx", ["jest", "src/__tests__/accessibility", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kaccessibility-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json","README.md","CHANGELOG.md","dist/cjs/index.js","dist/esm/index.js","dist/types/index.d.ts","dist/cjs/contrast/index.js","dist/types/contrast/index.d.ts","dist/cjs/target/index.js","dist/types/target/index.d.ts","dist/cjs/text-scale/index.js","dist/types/text-scale/index.d.ts","dist/cjs/announce/index.js","dist/types/announce/index.d.ts","dist/cjs/focus/index.js","dist/types/focus/index.d.ts","dist/cjs/prefs/index.js","dist/types/prefs/index.d.ts","dist/cjs/images/index.js","dist/types/images/index.d.ts","dist/cjs/i18n/index.js","dist/types/i18n/index.d.ts","dist/cjs/flag/index.js","dist/types/flag/index.d.ts"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kaccessibility-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/accessibility/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  if (installed.peerDependencies && Object.keys(installed.peerDependencies).length) { console.error("peer dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const core = require("@kiorly/accessibility");
    const c = require("@kiorly/accessibility/contrast"); const t = require("@kiorly/accessibility/target"); const ts = require("@kiorly/accessibility/text-scale");
    const an = require("@kiorly/accessibility/announce"); const f = require("@kiorly/accessibility/focus"); const p = require("@kiorly/accessibility/prefs");
    const im = require("@kiorly/accessibility/images"); const i = require("@kiorly/accessibility/i18n"); const fl = require("@kiorly/accessibility/flag");
    assert.strictEqual(core.ACCESSIBILITY_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(Math.round(c.contrastRatio("#000", "#fff")), 21);
    assert.strictEqual(c.meetsContrast("#777777", "#ffffff").pass, false);
    assert.strictEqual(t.checkTargetSize({ width: 24, height: 24 }).pass, true);
    assert.strictEqual(ts.clampTextScale(3, "title"), 1.5);
    const q = an.createAnnouncementQueue(); q.enqueue("a"); q.enqueue("b", "assertive"); assert.strictEqual(q.next().message, "b");
    assert.strictEqual(f.nextFocusIndex(2, 3, "next"), 0);
    assert.strictEqual(p.motionDuration(200, { reduceMotion: true }), 0);
    assert.deepStrictEqual(im.resolveImageTreatment("clinical", ["invert"]).allowed, []);
    assert.strictEqual(i.a11yString("ar", "progress", { current: 1, total: 2 }).includes("1"), true);
    assert.strictEqual(fl.ACCESSIBILITY_FLAG_KEY, "kuxf.accessibility");
    assert.strictEqual(fl.isAccessibilityEnabled(false), false);
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  writeFileSync(join(proj, "smoke.mjs"), `import { contrastRatio, a11yString, ACCESSIBILITY_VERSION } from "@kiorly/accessibility"; import { nextFocusIndex } from "@kiorly/accessibility/focus"; if (ACCESSIBILITY_VERSION !== ${JSON.stringify(pkg.version)} || Math.round(contrastRatio("#000", "#fff")) !== 21 || nextFocusIndex(0, 2, "next") !== 1 || !a11yString("en", "loading")) process.exit(1);`);
  sh(process.execPath, [join(proj, "smoke.mjs")], proj);

  for (const rel of ["dist/esm/index.js","dist/esm/contrast/index.js","dist/types/flag/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/accessibility", rel))) { console.error("missing after install", rel); process.exit(1); }

  console.log("== 5. vendor copy and checksum");
  const sum = createHash("sha256").update(readFileSync(tgz)).digest("hex");
  mkdirSync(join(repo, "vendor"), { recursive: true });
  const dest = join(repo, "vendor", info.filename);
  copyFileSync(tgz, dest);
  writeFileSync(`${dest}.sha256`, `${sum}  ${info.filename}\n`);
  console.log(`   ${dest}\n   sha256 ${sum}`);
} finally { rmSync(work, { recursive: true, force: true }); }
