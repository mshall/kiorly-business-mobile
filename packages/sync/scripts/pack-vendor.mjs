// Vendored tarball procedure for @kiorly/sync (same pattern as @kiorly/mobile-foundation, with the guard that a bare `npm pack` once shipped a partial dist):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/offline/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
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
  sh("npx", ["jest", "src/__tests__/sync", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "ksync-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", "dist/cjs/testing.js", "dist/esm/testing.js", "dist/types/testing.d.ts", "dist/cjs/engine.js", "dist/cjs/contract.js", "dist/cjs/background.js", "dist/cjs/messages.js"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "ksync-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/sync/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  if (installed.peerDependencies && Object.keys(installed.peerDependencies).length) { console.error("peer dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    (async () => {
      const sync = require("@kiorly/sync");
      const t = require("@kiorly/sync/testing");
      assert.strictEqual(sync.SYNC_VERSION, ${JSON.stringify(pkg.version)});
      assert.strictEqual(sync.SYNC_FLAG_KEY, "kuxf.sync");
      assert.deepStrictEqual([...sync.ONLINE_ONLY_CATEGORIES].sort(), ["clinical_order", "dispensing", "identity_change", "payment", "prescription_send", "prescription_sign", "result_approval", "result_release"]);
      // a tiny in-memory queue with the shape of an offline queue: one class D op and one class E op that must never be sent
      const ops = [
        { id: "1", product: "clinic", owner: "a@x.test", method: "POST", path: "/x", idempotencyKey: "smoke-key-1234567890", createdAt: new Date().toISOString(), attempts: 0, status: "pending", opClass: "D" },
        { id: "2", product: "pharmacy", owner: "a@x.test", method: "POST", path: "/pay", idempotencyKey: "smoke-key-2234567890", createdAt: new Date().toISOString(), attempts: 0, status: "pending", opClass: "E" },
      ];
      const queue = { loadQueue: async () => ops, getQueue: () => ops, resolve: async () => true,
        flush: async ({ send }) => { let sent = 0, refused = 0; for (const o of ops) { try { await send(o); sent++; } catch (e) { if (e.message === "OFFLINE_CLASS_E_REFUSED") refused++; } } return { sent, conflicts: 0, failed: 0, offline: false, refused }; } };
      const server = t.createFakeServer(); const transport = t.createFakeTransport(server);
      const decideRetry = () => ({ action: "GIVE_UP", reason: "NOT_RETRYABLE" });
      const engine = sync.createSyncEngine({ lanes: [{ id: "main", queue }], owners: () => ["a@x.test"], transport, network: t.createFakeNetwork("FAST"), decideRetry });
      const r = await engine.drain();
      assert.strictEqual(r.sent, 1); assert.strictEqual(r.refused, 1);
      assert.deepStrictEqual(server.applied.map((a) => a.path), ["/x"]);
      assert.strictEqual(transport.log.length, 1, "class E must never reach the transport");
      assert.strictEqual(sync.buildSyncHeaders({ idempotencyKey: "k", baseRevision: "r1" })["X-Kiorly-Base-Revision"], "r1");
      for (const l of ["ar", "en", "fr", "es"]) assert.ok(sync.syncMessage("sync.state.idle", l).length > 5);
      console.log("smoke ok");
    })().catch((e) => { console.error(e); process.exit(1); });
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/testing.js", "dist/types/testing.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/sync", rel))) { console.error("missing after install", rel); process.exit(1); }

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
