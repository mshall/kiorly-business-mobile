import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { esmEntriesSmoke } from "../../../scripts/esm-pack-smoke.mjs";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(pkgDir, "../..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
const rootPkg = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
const dlPin = rootPkg.dependencies["@kiorly/deep-links"];
const dlTgz = resolve(repo, String(dlPin).replace(/^file:/, ""));
const skipTests = process.argv.includes("--skip-tests");
const sh = (cmd, args, cwd, extra = {}) => { const r = spawnSync(cmd, args, { cwd, stdio: "inherit", ...extra }); if (r.status !== 0) { console.error(`FAILED: ${cmd} ${args.join(" ")}`); process.exit(r.status ?? 1); } return r; };

if (!existsSync(dlTgz)) { console.error("deep-links vendored tarball missing for smoke:", dlTgz); process.exit(1); }

console.log(`== 1. build ${pkg.name}@${pkg.version}`);
sh(process.execPath, [join(pkgDir, "scripts/build.mjs")], repo);
if (!skipTests) {
  console.log("== 2. tests");
  sh("npx", ["jest", "src/__tests__/notification-actions", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "knotif-pack-"));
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

  console.log("== 4. smoke install in an empty project (with real vendored @kiorly/deep-links)");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "knotif-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, dlTgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock", "--legacy-peer-deps"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/notification-actions/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const m = require("@kiorly/notification-actions");
    const t = require("@kiorly/notification-actions/testing");
    const dl = require("@kiorly/deep-links");
    void (async () => {
      assert.strictEqual(m.NOTIFICATION_ACTIONS_VERSION, ${JSON.stringify(pkg.version)});
      assert.strictEqual(m.NOTIFICATION_ACTIONS_FLAG_KEY, "kuxf.notification_actions");
      const resolver = dl.createLinkResolver({ schemes: ["ksmoke"], routes: [
        { kind: "inbox", heads: ["inbox"], route: (a) => "/inbox/" + a, arg: { type: "id", test: (v) => dl.isOpaqueId(v) ? v : null }, requiresSignIn: true }
      ], maxSegments: 4 });
      assert.strictEqual(typeof resolver.build, "function");
      const built = m.buildQuietPayload({ categoryId: "reminder", reference: "handle123456", target: { kind: "inbox", id: "item_123" }, actionIds: ["open", "acknowledge"], ackKey: "ackkey123456", locale: "en" }, { buildLink: resolver.build, buildOptions: { via: "scheme" } });
      assert.strictEqual(built.status, "ok", JSON.stringify(built));
      assert.strictEqual(built.payload.link, resolver.build("inbox", { id: "item_123" }, { via: "scheme" }));
      const tap = m.routeNotificationTap({ data: { ...built.payload, patientName: "SECRET" }, actionId: "open" }, { resolveLink: resolver.resolve });
      assert.strictEqual(tap.status, "route", JSON.stringify(tap));
      assert.ok(JSON.stringify(tap).indexOf("SECRET") === -1);
      const badAct = m.routeNotificationTap({ data: built.payload, actionId: "unknown_btn" }, { resolveLink: resolver.resolve });
      assert.strictEqual(badAct.status, "refused");
      const ledger = t.createAckLedgerFake();
      const send = t.createSendSpy();
      const op = m.routeNotificationTap({ data: built.payload, actionId: "acknowledge" }, { resolveLink: resolver.resolve });
      assert.strictEqual(op.status, "ack");
      assert.strictEqual(op.operation.opClass, "B");
      const s1 = await m.dispatchClassBAck(op.operation, { ledger, send });
      const s2 = await m.dispatchClassBAck(op.operation, { ledger, send });
      assert.strictEqual(s1.status, "sent");
      assert.strictEqual(s2.status, "duplicate");
      assert.strictEqual(send.calls.length, 1);
      for (const l of m.NOTIFICATION_LOCALES) for (const k of m.NOTIFICATION_MESSAGE_KEYS) assert.ok(m.notificationMessage(l, k).length >= 2);
    })().catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/types/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/notification-actions", rel))) { console.error("missing after install", rel); process.exit(1); }

  esmEntriesSmoke(proj, JSON.parse(readFileSync(join(proj, "node_modules", pkg.name, "package.json"), "utf8")));

  console.log("== 5. vendor copy and checksum");
  const sum = createHash("sha256").update(readFileSync(tgz)).digest("hex");
  mkdirSync(join(repo, "vendor"), { recursive: true });
  const dest = join(repo, "vendor", info.filename);
  copyFileSync(tgz, dest);
  writeFileSync(`${dest}.sha256`, `${sum}  ${info.filename}\n`);
  console.log(`   ${dest}\n   sha256 ${sum}`);
} finally { rmSync(work, { recursive: true, force: true }); }
