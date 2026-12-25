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
  sh("npx", ["jest", "src/__tests__/queue", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kqueue-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", "dist/cjs/testing.js", "dist/esm/testing.js", "dist/types/testing.d.ts"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kqueue-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/queue/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const m = require("@kiorly/queue");
    const t = require("@kiorly/queue/testing");
    void (async () => {
      assert.strictEqual(m.QUEUE_VERSION, ${JSON.stringify(pkg.version)});
      assert.strictEqual(m.QUEUE_FLAG_KEY, "kuxf.queue");
      assert.strictEqual(m.isQueueEnabled(undefined), true);
      const nowIso = "2026-12-25T05:00:00.000Z";
      const board = { asOf: nowIso, items: [{ id: "t1", label: "D-001", state: "WAITING", position: 2, estimatedWaitMinutes: 20, station: null }] };
      const v = m.deriveView(board, "t1", nowIso, { staleAfterSeconds: 30 });
      assert.strictEqual(v.position, 2);
      assert.strictEqual(v.freshness, "live");
      const content = m.toLiveSurfaceContent(v);
      assert.deepStrictEqual(Object.keys(content).sort(), ["position", "state", "ticketLabel"]);
      const ctrl = m.createLiveSurfaceController(t.createSurfacePortFake("available"));
      const sr = await ctrl.start(content);
      assert.strictEqual(sr.status, "ok");
      const kt = () => true;
      const client = m.createQueueClient({ transports: [], killSwitch: kt, backoff: { baseMs: 100, maxMs: 1000, factor: 2, jitter: "NONE", maxAttempts: 3 }, timer: t.createFakeTimerPort() });
      const w = client.watch("t1");
      assert.strictEqual(w.reason, "kill_switch");
      const bad = m.toLiveSurfaceContent({ ...v, state: "WAITING" });
      const badCtrl = m.createLiveSurfaceController(null);
      const br = await badCtrl.start(bad);
      assert.strictEqual(br.reason, "no_native_port");
      for (const l of m.QUEUE_LOCALES) for (const k of m.QUEUE_MESSAGE_KEYS) assert.ok(m.queueMessage(l, k).length >= 2);
    })().catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/types/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/queue", rel))) { console.error("missing after install", rel); process.exit(1); }

  esmEntriesSmoke(proj, JSON.parse(readFileSync(join(proj, "node_modules", pkg.name, "package.json"), "utf8")));

  console.log("== 5. vendor copy and checksum");
  const sum = createHash("sha256").update(readFileSync(tgz)).digest("hex");
  mkdirSync(join(repo, "vendor"), { recursive: true });
  const dest = join(repo, "vendor", info.filename);
  copyFileSync(tgz, dest);
  writeFileSync(`${dest}.sha256`, `${sum}  ${info.filename}\n`);
  console.log(`   ${dest}\n   sha256 ${sum}`);
} finally { rmSync(work, { recursive: true, force: true }); }
