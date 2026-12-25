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
  sh("npx", ["jest", "src/__tests__/native-adapters", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "knative-adapters-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts", "dist/cjs/wallet-ios.js", "dist/esm/wallet-ios.js", "dist/cjs/wallet-android.js", "dist/esm/wallet-android.js", "dist/types/wallet-ios.d.ts", "dist/types/wallet-android.d.ts", "dist/cjs/nfc-ios.js", "dist/esm/nfc-ios.js", "dist/types/nfc-ios.d.ts", "dist/cjs/nfc-android.js", "dist/esm/nfc-android.js", "dist/types/nfc-android.d.ts", "dist/cjs/wallet-huawei.js", "dist/esm/wallet-huawei.js", "dist/types/wallet-huawei.d.ts", "dist/cjs/nfc-huawei.js", "dist/esm/nfc-huawei.js", "dist/types/nfc-huawei.d.ts"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project (with real wallet 0.2.0 tarball)");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "knative-adapters-smoke", version: "0.0.0", private: true }));
  const walletTgz = join(repo, "vendor", "kiorly-wallet-0.2.0.tgz");
  if (!existsSync(walletTgz)) { console.error("missing wallet tarball", walletTgz); process.exit(1); }
  const nfcTgz = join(repo, "vendor", "kiorly-nfc-0.1.0.tgz");
  if (!existsSync(nfcTgz)) { console.error("missing nfc tarball", nfcTgz); process.exit(1); }
  sh("npm", ["install", tgz, walletTgz, nfcTgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/native-adapters/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const na = require("@kiorly/native-adapters");
    const ios = require("@kiorly/native-adapters/wallet-ios");
    const andr = require("@kiorly/native-adapters/wallet-android");
    const w = require("@kiorly/wallet");
    const nfc = require("@kiorly/nfc");
    const nios = require("@kiorly/native-adapters/nfc-ios");
    const nand = require("@kiorly/native-adapters/nfc-android");
    const wh = require("@kiorly/native-adapters/wallet-huawei");
    const nh = require("@kiorly/native-adapters/nfc-huawei");
    assert.strictEqual(na.NATIVE_ADAPTERS_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(typeof ios.createWalletIosPorts, "function");
    assert.strictEqual(typeof andr.createWalletAndroidPorts, "function");
    void (async () => {
      const now = 1900000000000, ref = "ref_0123456789abcdefghjk";
      const draft = { kind: "appointment", opaqueRef: ref, startsAt: now + 1000, expiresAt: now + 60000 };
      const missing = ios.createWalletIosPorts(null);
      const probe = await w.probeWallet({ isEnabled: true, now: () => now, ports: missing, issuer: { issue: async () => ({ provider: "apple_wallet", token: "signed-tok" }) } });
      assert.deepStrictEqual(probe, { status: "unsupported", reason: "NO_NATIVE_PORT" });
      const res = await w.addPass({ isEnabled: true, now: () => now, ports: missing, issuer: { issue: async (d, p) => ({ provider: p, token: "signed-tok" }) } }, draft);
      assert.strictEqual(res.status, "unsupported");
      assert.notStrictEqual(res.status, "added");
      let osCalls = 0;
      const bridge = { canAddPasses: async () => true, containsPass: async () => false, presentAddPassSheet: async (tok) => { osCalls += 1; assert.strictEqual(tok, "signed-tok"); return "added"; } };
      const ok = await w.addPass({ isEnabled: true, now: () => now, ports: ios.createWalletIosPorts(bridge), issuer: { issue: async (d, p) => ({ provider: p, token: "signed-tok" }) } }, draft);
      assert.strictEqual(ok.status, "added");
      assert.strictEqual(osCalls, 1);
      const notEnt = nios.createNfcIosPorts({ getReaderAvailability: async () => "ready", startNdefReadSession: async () => ({ kind: "cancelled" }), cancelSession: () => {} });
      assert.strictEqual(await notEnt.availability(), "not_entitled");
      const nr = await nfc.createNfcReader({ isEnabled: true, ports: notEnt }).read({ purpose: "link" });
      assert.strictEqual(nr.status, "unsupported");
      assert.strictEqual(nr.reason, "NOT_ENTITLED");
      assert.strictEqual(typeof nand.createNfcAndroidPorts, "function");
      const hwP = wh.createWalletHuaweiPorts();
      assert.strictEqual(hwP.platform(), "huawei");
      const hwProbe = await w.probeWallet({ isEnabled: true, now: () => now, ports: hwP, issuer: { issue: async () => ({ provider: "huawei_wallet", token: "tok" }) } });
      assert.strictEqual(hwProbe.status, "unsupported");
      const hwNfc = await nfc.createNfcReader({ isEnabled: true, ports: nh.createNfcHuaweiPorts() }).read({ purpose: "link" });
      assert.strictEqual(hwNfc.status, "unsupported");
      assert.strictEqual(wh.HUAWEI_WALLET_ADAPTER_STATUS.status, "UNSUPPORTED");
    })().then(() => { process.stdout.write("packed adapter smoke ok\\n"); }).catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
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
