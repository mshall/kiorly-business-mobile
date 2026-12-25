// Vendored tarball procedure for @kiorly/offline (same pattern as @kiorly/mobile-foundation, with the guard that a bare `npm pack` once shipped a partial dist):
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
  sh("npx", ["jest", "src/__tests__/offline", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "koff-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", "dist/cjs/testing.js", "dist/esm/testing.js", "dist/types/testing.d.ts", "dist/cjs/queue.js", "dist/cjs/classes.js", "dist/cjs/messages.js", "dist/cjs/cash/index.js", "dist/esm/cash/index.js", "dist/types/cash/index.d.ts"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "koff-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/offline/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  if (installed.peerDependencies && Object.keys(installed.peerDependencies).length) { console.error("peer dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    (async () => {
      const off = require("@kiorly/offline");
      const t = require("@kiorly/offline/testing");
      assert.strictEqual(off.OFFLINE_VERSION, ${JSON.stringify(pkg.version)});
      assert.strictEqual(off.OFFLINE_FLAG_KEY, "kuxf.offline");
      assert.deepStrictEqual([...off.OFFLINE_CLASSES], ["A", "B", "C", "D", "E"]);
      const storage = t.createMemoryStorage();
      const q = off.createOfflineQueue({ storage, vault: t.createTestVault(), defaultClass: "D" });
      const op = await q.enqueue({ product: "clinic", owner: "a@x.test", method: "POST", path: "/x", body: { n: 1 }, label: "smoke" });
      assert.ok(op.idempotencyKey.length > 10);
      assert.ok(Object.values(storage.dump())[0].startsWith("enc-test:"), "stored value must come from the vault");
      await assert.rejects(() => q.enqueue({ product: "clinic", owner: "a@x.test", method: "POST", path: "/pay", label: "pay", category: "payment" }), (e) => e.code === "OFFLINE_CLASS_E_REFUSED" && e.messageKey === "offline.refused.online_only");
      const r = await q.flush({ owner: "a@x.test", send: async () => ({}) });
      assert.strictEqual(r.sent, 1);
      for (const l of ["ar", "en", "fr", "es"]) assert.ok(off.offlineMessage("offline.refused.online_only", l).length > 5);
      const cash = require("@kiorly/offline/cash");
      assert.strictEqual(cash.CASH_MOVEMENT_KIND, "CASH_RECEIVED");
      assert.strictEqual(cash.cashOfflineFlagOn({}), true);
      assert.strictEqual(cash.cashOfflineFlagOn({ "kuxf.offline": false }), false);
      const cs = t.createMemoryStorage();
      const cc = cash.createOfflineCashClient({ storage: cs, vault: t.createTestVault() });
      const auth = { actorId: "u1", tenantId: "t1", permissions: [cash.CASH_SALE_PERMISSION], activeShiftId: "sh1" };
      const sale = { tenantId: "t1", branchId: "b1", shiftId: "sh1", deviceId: "d1", localSaleId: "s1", createdAtIso: "2026-12-26T00:00:00.000Z", currency: "EGP", lines: [{ itemId: "i1", quantity: 1, unitPriceMinor: 1250 }], payments: [{ method: "CASH", amountMinor: 2000 }] };
      const en = await cc.enqueue({ auth, sale, offlineBundleIds: new Set(["i1"]) });
      assert.strictEqual(en.receipt.cashRetainedMinor, 1250);
      assert.strictEqual(en.receipt.changeDueMinor, 750);
      assert.ok(Object.values(cs.dump())[0].startsWith("enc-test:"));
      assert.ok(!Object.values(cs.dump())[0].includes("totalMinor"));
      await assert.rejects(() => cc.enqueue({ auth, sale: { ...sale, localSaleId: "s2", payments: [{ method: "CARD", amountMinor: 1250 }] }, offlineBundleIds: new Set(["i1"]) }), (e) => e.code === "CASH_ELECTRONIC_TENDER_REFUSED");
      const fl = await cc.flush({ owner: "u1", tenantId: "t1", post: async () => ({ results: [{ idempotencyKey: en.op.idempotencyKey, status: "APPLIED", saleId: "srv1" }] }) });
      assert.strictEqual(fl.sent, 1);
      console.log("smoke ok");
    })().catch((e) => { console.error(e); process.exit(1); });
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/testing.js", "dist/types/testing.d.ts", "dist/esm/cash/index.js", "dist/cjs/cash/index.js", "dist/types/cash/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/offline", rel))) { console.error("missing after install", rel); process.exit(1); }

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
