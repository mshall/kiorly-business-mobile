// Vendored tarball procedure for @kiorly/secure-sharing (same pattern as @kiorly/document-capture; a bare `npm pack` once shipped a partial dist):
//   1. build dist/ from a clean state   2. run the package tests   3. npm pack into a temp folder
//   4. smoke install the tarball into an empty project, require every entry point, resolve real links, check the file list
//   5. only then copy the tarball and a .sha256 file into <repo>/vendor/
// Usage: node packages/secure-sharing/scripts/pack-vendor.mjs [--skip-tests]   (tests are skipped only when CI already ran them for the same commit)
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
  sh("npx", ["jest", "src/__tests__/secure-sharing", "--ci", "--maxWorkers=4"], repo);
} else console.log("== 2. tests skipped by flag (CI must have run them on this commit)");

console.log("== 3. npm pack");
const work = mkdtempSync(join(tmpdir(), "kss-pack-"));
try {
  const packed = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], { cwd: pkgDir, encoding: "utf8" });
  if (packed.status !== 0) { console.error(packed.stderr); process.exit(1); }
  const info = JSON.parse(packed.stdout)[0];
  const tgz = join(work, info.filename);
  const names = info.files.map((f) => f.path);
  const bad = names.filter((n) => /(^|\/)(__tests__|scripts|tsconfig[^/]*\.json)(\/|$)|\.test\.|\.map$/.test(n));
  if (bad.length) { console.error("tarball contains files that must not ship:", bad); process.exit(1); }
  for (const must of ["package.json", "README.md", "CHANGELOG.md", "dist/cjs/index.js", "dist/esm/index.js", "dist/types/index.d.ts"]) {
    if (!names.includes(must)) { console.error("tarball is missing", must, "(partial build)"); process.exit(1); }
  }
  console.log(`   ${info.filename}: ${names.length} files, ${info.size} bytes packed`);

  console.log("== 4. smoke install in an empty project");
  const proj = join(work, "smoke"); mkdirSync(proj);
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "kss-smoke", version: "0.0.0", private: true }));
  sh("npm", ["install", tgz, "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock"], proj, { stdio: "pipe" });
  const installed = JSON.parse(readFileSync(join(proj, "node_modules/@kiorly/secure-sharing/package.json"), "utf8"));
  if (installed.dependencies && Object.keys(installed.dependencies).length) { console.error("runtime dependencies found"); process.exit(1); }
  writeFileSync(join(proj, "smoke.cjs"), `
    const assert = require("node:assert");
    const core = require("@kiorly/secure-sharing");
    assert.strictEqual(core.SDK_VERSION, ${JSON.stringify(pkg.version)});
    assert.strictEqual(core.API_VERSION, 1);
    assert.strictEqual(core.SHARE_CONTRACT_VERSION, 1);
    assert.strictEqual(core.SECURE_SHARING_FLAG, "kuxf.secure_sharing");
    assert.strictEqual(core.normalizeCode("abcd-efgh-jkmn-pqrs-tvwx-yz01-23"), "ABCDEFGHJKMNPQRSTVWXYZ0123");
    assert.strictEqual(core.normalizeCode("short"), null);
    const id = "shr_" + "0123456789abcdefghjkmnpqrs".slice(0, 26);
    assert.strictEqual(core.isShareId(id), true);
    const build = (kind, arg, o) => (kind === "share" && arg && arg.id ? "https://" + o.hosts[0] + "/s/" + arg.id : null);
    assert.strictEqual(core.buildShareLink(build, id, { via: "web", hosts: ["app.test.kiorly.com"] }), "https://app.test.kiorly.com/s/" + id);
    assert.throws(() => core.buildShareLink((k, a, o) => "https://x.test/s/" + id + "?c=1", id, { via: "web" }), /SHARE_LINK_INVALID/);
    const secret = core.createSecret("ABCD-EFGH", { once: true });
    assert.strictEqual(String(secret), "[secret]"); assert.strictEqual(JSON.stringify({ secret }), '{"secret":"[secret]"}');
    assert.strictEqual(secret.reveal(), "ABCD-EFGH"); assert.throws(() => secret.reveal(), /SHARE_SECRET_CONSUMED/);
    assert.strictEqual(core.parsePreview({ v: 1, state: "unavailable" }).state, "unavailable");
    assert.throws(() => core.parsePreview({ v: 1, state: "unavailable", name: "x" }), /SHARE_BAD_RESPONSE/);
    for (const l of core.SHARE_LOCALES) for (const k of core.SHARE_MESSAGE_KEYS) assert.ok(core.createMessages(l)(k).length > 0);
    assert.strictEqual(core.SHARE_ROUTE.route(id), "/shared/" + id);
  `);
  sh(process.execPath, [join(proj, "smoke.cjs")], proj);
  for (const rel of ["dist/esm/index.js", "dist/types/index.d.ts"]) if (!existsSync(join(proj, "node_modules/@kiorly/secure-sharing", rel))) { console.error("missing after install", rel); process.exit(1); }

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
