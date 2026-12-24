// Vendored tarball procedure for @kiorly/search (same pattern as @kiorly/document-capture; a bare `npm pack` once shipped a partial dist elsewhere):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/search/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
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
  sh("npx", ["jest", "src/__tests__/search", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "ksearch-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", "dist/cjs/normalize/index.js", "dist/cjs/rank/index.js", "dist/cjs/federation/index.js", "dist/types/federation/index.d.ts"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "ksearch-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/search/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  if (installed.peerDependencies && Object.keys(installed.peerDependencies).length) { console.error("peer dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const core = require("@kiorly/search");
    const norm = require("@kiorly/search/normalize");
    const rank = require("@kiorly/search/rank");
    const fed = require("@kiorly/search/federation");
    assert.strictEqual(core.SEARCH_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(norm.normalizeText("\u0623\u062D\u0645\u062F \u0645\u064F\u062D\u064E\u0645\u064E\u0651\u062F"), "\u0627\u062D\u0645\u062F \u0645\u062D\u0645\u062F");
    assert.strictEqual(norm.normalizeText("Jos\u00E9 N\u00FA\u00F1ez"), "jose nunez");
    assert.strictEqual(norm.toAsciiDigits("\u0661\u0662\u06F3"), "123");
    assert.deepStrictEqual(norm.tokenize("MRN-\u0660\u0660\u0664\u0662"), ["mrn", "0042"]);
    assert.strictEqual(rank.boundedEditDistance("ahmed", "ahmde", 2), 1);
    const items = [{ id: "b", fields: [{ name: "n", text: "Ahmed Hassan" }] }, { id: "a", fields: [{ name: "n", text: "Ahmed Hassan" }] }];
    assert.deepStrictEqual(rank.rankItems("ahmde", items).map((h) => h.item.id), ["a", "b"]);
    assert.deepStrictEqual(rank.mergeProviderHits([{ product: "lab", hits: [{ id: "1" }] }, { product: "clinic", hits: [{ id: "1" }] }]).map((m) => m.product), ["clinic", "lab"]);
    assert.strictEqual(fed.SEARCH_FLAG_KEY, "kuxf.search");
    assert.strictEqual(fed.isSearchEnabled(false), false);
    assert.strictEqual(fed.countBucket(5), "4-10");
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  writeFileSync(join(proj, "smoke.mjs"), `import { normalizeText, rankItems, SEARCH_VERSION } from "@kiorly/search"; if (SEARCH_VERSION !== ${JSON.stringify(pkg.version)} || normalizeText("A\u00E9") !== "ae" || rankItems("a", []).length !== 0) process.exit(1);`);
  sh(process.execPath, [join(proj, "smoke.mjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/rank/index.js", "dist/types/federation/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/search", rel))) { console.error("missing after install", rel); process.exit(1); }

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
