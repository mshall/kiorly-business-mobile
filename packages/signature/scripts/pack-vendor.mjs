// Vendored tarball procedure for @kiorly/signature (same pattern as @kiorly/document-capture and @kiorly/mobile-foundation, with the guard that a bare `npm pack` once shipped a partial dist):
//   1. build dist/ from a clean state          (fails the whole procedure on any compile error)
//   2. run the package's tests                 (pack only after a green build AND green tests)
//   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, run a tiny flow, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/signature/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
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
  sh("npx", ["jest", "src/__tests__/signature", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "ksig-pack-"));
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
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "ksig-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/signature/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  if (installed.peerDependencies && Object.keys(installed.peerDependencies).length) { console.error("peer dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const sig = require("@kiorly/signature");
    const testing = require("@kiorly/signature/testing");
    assert.strictEqual(sig.SIGNATURE_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(sig.sha256OfString("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.strictEqual(sig.contentHash("a\\r\\nb  \\n"), sig.contentHash("a\\nb"));
    const ledger = new sig.ConsentLedger();
    const strokes = testing.syntheticSignature();
    const subj = "subj_smoke0001";
    const r = sig.buildReceipt({ receiptId: "rcpt_smoke0001", tenantRef: "org_smoke0001", subjectRef: subj, signer: { role: "SUBJECT", ref: subj }, purpose: "RECORD_SHARING",
      document: { documentId: "smoke-doc", version: "1", locale: "ar", text: "نص تجريبي" }, method: "DRAWN_MARK", strokes, recordedAtMs: Date.UTC(2026, 0, 1) });
    assert.strictEqual(r.legalEquivalence, "NOT_ASSESSED");
    assert.strictEqual(sig.verifyReceipt(r, { documentText: "نص تجريبي" }).ok, true);
    ledger.append(r);
    const key = { tenantRef: r.tenantRef, subjectRef: subj, purpose: r.purpose };
    assert.strictEqual(ledger.stateOf(key, Date.UTC(2026, 0, 2)).status, "ACTIVE");
    assert.throws(() => sig.buildRevocation({ revocationId: "revk_smoke0001", receipt: r, revokedBy: { role: "SUBJECT", ref: subj }, reason: "SUBJECT_WITHDREW", revokedAtMs: Date.UTC(2026, 0, 3) }, { online: false }), (e) => e.code === "WITHDRAWAL_REQUIRES_ONLINE");
    ledger.append(sig.buildRevocation({ revocationId: "revk_smoke0001", receipt: r, revokedBy: { role: "SUBJECT", ref: subj }, reason: "SUBJECT_WITHDREW", revokedAtMs: Date.UTC(2026, 0, 3), prevHash: ledger.headHash(key) }, { online: true }));
    assert.strictEqual(ledger.stateOf(key, Date.UTC(2026, 0, 4)).status, "REVOKED");
    assert.strictEqual(sig.t("ar", "consent.title"), "الموافقة");
    assert.strictEqual(sig.isSignatureEnabled({ isEnabled: () => false }), false);
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/esm/testing.js", "dist/types/testing.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/signature", rel))) { console.error("missing after install", rel); process.exit(1); }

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
