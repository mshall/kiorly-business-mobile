// Vendored tarball procedure for @kiorly/biometrics (same pattern as @kiorly/document-capture and @kiorly/mobile-foundation; a bare `npm pack` once shipped a partial dist):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/biometrics/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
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
  sh("npx", ["jest", "src/__tests__/biometrics", "--ci", "--maxWorkers=2"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kbio-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", ...["index", "lock/index", "stepup/index", "expo/index", "strings", "testing/index"].flatMap((e) => [`dist/cjs/${e}.js`, `dist/esm/${e}.js`, `dist/types/${e}.d.ts`])]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kbio-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/biometrics/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  if (existsSync(join(proj, "node_modules/react")) || existsSync(join(proj, "node_modules/expo-local-authentication"))) { console.error("the package must not pull react or expo"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const core = require("@kiorly/biometrics");
    const lock = require("@kiorly/biometrics/lock");
    const su = require("@kiorly/biometrics/step-up");
    const expo = require("@kiorly/biometrics/expo");
    const strings = require("@kiorly/biometrics/strings");
    const t = require("@kiorly/biometrics/testing");
    assert.strictEqual(core.BIOMETRICS_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(core.KILL_SWITCH_FLAG, "kuxf.biometrics");
    assert.strictEqual(core.meetsAssurance("DEVICE_LOCAL", "PASSKEY_UP"), false);
    assert.deepStrictEqual(core.sanitizePromptOutcome({ code: "SUCCESS", template: "x" }), { code: "SUCCESS" });
    assert.strictEqual(core.biometricsText("ar", "biometrics.lock.title").length > 0, true);
    assert.strictEqual(strings.BIOMETRICS_STRINGS.fr["biometrics.lock.title"], core.BIOMETRICS_STRINGS.fr["biometrics.lock.title"]);
    assert.strictEqual(lock.shouldLock(true, 0, 30000, 30), true);
    assert.strictEqual(typeof expo.createExpoBiometricPort, "function");
    (async () => {
      const prefs = new t.MemoryPrefs(); prefs.data.set("kw-lock-enabled", "1");
      const ctl = new lock.LockController({ port: new t.FakeBiometricPort(), prefs });
      await ctl.init(); assert.strictEqual(ctl.getState().status, "LOCKED");
      const u = await ctl.unlock(); assert.strictEqual(u.ok, true);
      // the load-bearing guarantee, on the packed build: a local unlock never satisfies a step-up
      const req = { purpose: "payout.change", minAssurance: "PASSKEY_UP", maxAgeSeconds: 60 };
      assert.deepStrictEqual(su.satisfiesStepUp(u.unlock, req, 1), { ok: false, code: "LOCAL_ONLY" });
      assert.strictEqual(su.isStepUpGrant({ kind: "STEP_UP_GRANT", purpose: "payout.change", assurance: "PRIVILEGED_MFA", receivedAt: 0, validUntil: 9e15, proof: "p" }), false);
      const tr = new t.FakeStepUpTransport({ challenge: t.sampleChallenge(), verdict: t.sampleVerdict() });
      const r = await su.runStepUp({ purpose: "payout.change", minAssurance: "PASSKEY_UV", maxAgeSeconds: 120 }, { transport: tr, providers: [new t.FakeProvider("PASSKEY")], now: () => 1000 });
      assert.strictEqual(r.ok, true); assert.strictEqual(su.isStepUpGrant(r.grant), true);
      console.log("smoke ok");
    })().catch((e) => { console.error(e); process.exit(1); });
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/stepup/index.js", "dist/types/lock/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/biometrics", rel))) { console.error("missing after install", rel); process.exit(1); }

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
