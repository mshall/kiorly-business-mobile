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
  sh("npx", ["jest", "src/__tests__/smart-forms", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "ksforms-pack-"));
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
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "ksforms-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/smart-forms/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const m = require("@kiorly/smart-forms");
    const t = require("@kiorly/smart-forms/testing");
    void (async () => {
      assert.strictEqual(m.SMART_FORMS_VERSION, ${JSON.stringify(pkg.version)});
      assert.strictEqual(m.SMART_FORMS_FLAG_KEY, "kuxf.smart_forms");
      assert.strictEqual(m.isSmartFormsEnabled(undefined), true);
      assert.strictEqual(m.isSmartFormsEnabled(false), false);
      assert.strictEqual(m.toLatinDigits("\\u0661\\u0662\\u0663\\u06f4\\u06f5"), "12345");
      assert.strictEqual(m.formatMaskInput("9-9", "\\u0661\\u0662").formatted, "1-2");
      assert.throws(() => m.assertFormDraftClassAllowed("E"), (e) => e && e.code === "SMART_FORMS_CLASS_E_REFUSED");
      assert.throws(() => m.assertFormDraftClassAllowed("C", "payment"), (e) => e && e.code === "SMART_FORMS_CLASS_E_REFUSED");
      const plain = t.createPlaintextTestVault();
      const vp = m.createVaultDraftPersistence({ storage: t.createMemoryKeyValueStore(), vault: plain });
      await assert.rejects(() => vp.load("owner-1", "f1"), (e) => e && e.code === "SMART_FORMS_VAULT_UNENCRYPTED");
      const p = m.createVaultDraftPersistence({ storage: t.createMemoryKeyValueStore(), vault: t.createReversibleTestVault() });
      const form = m.createSmartForm({ formId: "f1", owner: "owner-1", product: "clinic", kind: "visit-note.draft-save", initialValues: { note: "" }, persistence: p, now: t.createManualClock(1000).now, newId: t.createSequentialIds("k").next });
      form.setField("note", "draft text");
      const first = await form.saveNow();
      assert.strictEqual(first.status, "saved");
      const again = await form.saveNow();
      assert.strictEqual(again.status, "unchanged");
      await assert.rejects(() => form.prepareSubmit({ humanConfirmed: false, method: "PATCH", path: "/encounters/1" }), (e) => e && e.code === "SMART_FORMS_REVIEW_REQUIRED");
      for (const l of m.SMART_FORMS_LOCALES) for (const k of m.SMART_FORMS_MESSAGE_KEYS) assert.ok(m.smartFormsMessage(l, k).length > 3);
    })().catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/types/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/smart-forms", rel))) { console.error("missing after install", rel); process.exit(1); }

  esmEntriesSmoke(proj, JSON.parse(readFileSync(join(proj, "node_modules", pkg.name, "package.json"), "utf8")));

  console.log("== 5. vendor copy and checksum");
  const sum = createHash("sha256").update(readFileSync(tgz)).digest("hex");
  mkdirSync(join(repo, "vendor"), { recursive: true });
  const dest = join(repo, "vendor", info.filename);
  copyFileSync(tgz, dest);
  writeFileSync(`${dest}.sha256`, `${sum}  ${info.filename}\n`);
  console.log(`   ${dest}\n   sha256 ${sum}`);
} finally { rmSync(work, { recursive: true, force: true }); }
