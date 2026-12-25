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
  sh("npx", ["jest", "src/__tests__/health-data", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "hdata-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", "dist/cjs/testing.js", "dist/esm/testing.js", "dist/types/testing.d.ts"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "hdata-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/health-data/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const m = require("@kiorly/health-data");
    const t = require("@kiorly/health-data/testing");
    void (async () => {
      assert.strictEqual(m.HEALTH_VERSION, ${JSON.stringify(pkg.version)});
      assert.strictEqual(m.HEALTH_DATA_FLAG_KEY, "kuxf.health_data");
      assert.strictEqual(m.HEALTH_TYPES.length, 10);
      const port = t.createHealthPortFake("healthkit", { samples: { steps: [{ value: 1200, unit: "count", start: "2026-12-24T08:00:00.000Z", end: "2026-12-24T08:01:00.000Z" }] } });
      const cache = t.createHealthCacheFake();
      const consent = t.createConsentStoreFake();
      let off = false;
      const hd = m.createHealthData({ ports: [port], killSwitch: () => off, consent, cache, nowIso: () => "2026-12-25T08:00:00.000Z" });
      const c = await hd.connect(["steps"], "self_tracking");
      assert.strictEqual(c.status, "connected");
      const r = await hd.readSamples("steps", { from: "2026-12-24T00:00:00.000Z", to: "2026-12-25T00:00:00.000Z" });
      assert.strictEqual(r.status, "samples");
      assert.strictEqual(r.items[0].assurance, "consumer_wellness");
      assert.strictEqual(r.items[0].confirmedByHuman, false);
      off = true;
      const kr = await hd.readSamples("steps", { from: "2026-12-24T00:00:00.000Z", to: "2026-12-25T00:00:00.000Z" });
      assert.deepStrictEqual(kr, { status: "unsupported", reason: "kill_switch" });
      assert.strictEqual(cache.data.length, 0);
      for (const l of m.HEALTH_LOCALES) assert.ok(m.consentPurposeText(l, "steps", "self_tracking").length > 10 && !m.consentPurposeText(l, "steps", "self_tracking").includes("{"));
    })().then(() => { process.stdout.write("packed health-data smoke ok\\n"); }).catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);

  esmEntriesSmoke(proj, JSON.parse(readFileSync(join(proj, "node_modules", pkg.name, "package.json"), "utf8")));

  console.log("== 5. vendor copy and checksum");
  const sum = createHash("sha256").update(readFileSync(tgz)).digest("hex");
  mkdirSync(join(repo, "vendor"), { recursive: true });
  const dest = join(repo, "vendor", info.filename);
  copyFileSync(tgz, dest);
  writeFileSync(`${dest}.sha256`, `${sum}  ${info.filename}\n`);
  console.log(`   ${dest}\n   sha256 ${sum}`);
} finally { rmSync(work, { recursive: true, force: true }); }
