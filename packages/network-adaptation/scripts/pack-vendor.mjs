// Vendored tarball procedure for @kiorly/network-adaptation (same pattern as @kiorly/document-capture; a bare `npm pack` once shipped a partial dist):
//   1. build dist/ from a clean state   2. run the package tests   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/network-adaptation/scripts/pack-vendor.mjs [--skip-tests]   (skip only when CI already ran the tests for the same commit)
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
  sh("npx", ["jest", "src/__tests__/network-adaptation", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kna-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  const entries = Object.keys(pkg.exports).filter((k) => k !== "./package.json");
  const must = ["package.json", "README.md", "CHANGELOG.md", ...entries.flatMap((k) => { const f = k === "." ? "index" : k.slice(2); return [`dist/cjs/${f}.js`, `dist/esm/${f}.js`, `dist/types/${f}.d.ts`]; })];
  for (const m of must) if (!names.includes(m)) { console.error("tarball is missing", m, "(partial build)"); process.exit(1); }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kna-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/network-adaptation/package.json"), "utf8"));
  if ((installed.dependencies && Object.keys(installed.dependencies).length) || (installed.peerDependencies && Object.keys(installed.peerDependencies).length)) { console.error("runtime or peer dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const core = require("@kiorly/network-adaptation");
    const classify = require("@kiorly/network-adaptation/classify");
    const backoff = require("@kiorly/network-adaptation/backoff");
    const budgets = require("@kiorly/network-adaptation/budgets");
    const ports = require("@kiorly/network-adaptation/ports");
    const controller = require("@kiorly/network-adaptation/controller");
    const strings = require("@kiorly/network-adaptation/strings");
    const flag = require("@kiorly/network-adaptation/flag");
    assert.strictEqual(core.SDK_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(flag.NETWORK_ADAPTATION_FLAG, "kuxf.network_adaptation");
    assert.strictEqual(classify.classifyConnection({ connected: null }), "UNKNOWN");
    assert.strictEqual(classify.classifyConnection({ connected: true }), "UNKNOWN");
    assert.strictEqual(classify.classifyConnection({ connected: false }), "OFFLINE");
    assert.strictEqual(backoff.backoffDelayMs(3, { baseMs: 100, maxMs: 1000, factor: 2, jitter: "NONE", maxAttempts: 5 }), 400);
    assert.strictEqual(budgets.budgetFor({ connection: "OFFLINE" }).transfersAllowed, false);
    const web = ports.createWebNetworkPort({});
    const adaptation = controller.createNetworkAdaptation({ port: web });
    assert.strictEqual(adaptation.snapshot().connection, "UNKNOWN");
    assert.strictEqual(adaptation.snapshot().source, "NO_SIGNAL");
    adaptation.dispose();
    for (const l of ["ar", "en", "fr", "es"]) assert.ok(strings.NETWORK_STRINGS[l]["network.offline"].length > 0);
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/ports.js", "dist/types/controller.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/network-adaptation", rel))) { console.error("missing after install", rel); process.exit(1); }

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
