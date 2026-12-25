// Builds dist/ (CommonJS, ES modules, declarations) for @kiorly/barcode with the repository's TypeScript. Run from anywhere.
import { rmSync, writeFileSync, readdirSync, statSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { fixEsmSpecifiers } from "../../../scripts/esm-explicit-specifiers.mjs";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const tsc = join(pkgDir, "../../node_modules/typescript/bin/tsc");

rmSync(join(pkgDir, "dist"), { recursive: true, force: true });
const run = (outDir, extra) => {
  const r = spawnSync(process.execPath, [tsc, "-p", join(pkgDir, "tsconfig.build.json"), "--outDir", join(pkgDir, "dist", outDir), ...extra], { stdio: "inherit" });
  if (r.status !== 0) { console.error(`build step ${outDir} failed`); process.exit(r.status ?? 1); }
};
run("cjs", ["--module", "node16", "--moduleResolution", "node16", "--declaration", "false"]);
run("esm", ["--module", "esnext", "--moduleResolution", "bundler", "--declaration", "false"]);
run("types", ["--module", "esnext", "--moduleResolution", "bundler", "--emitDeclarationOnly"]);
// CommonJS output sits under a folder without "type": "module"; the ESM folder is marked explicitly.
writeFileSync(join(pkgDir, "dist/cjs/package.json"), '{"type":"commonjs"}\n');
writeFileSync(join(pkgDir, "dist/esm/package.json"), '{"type":"module","sideEffects":false}\n');
// Native Node ESM (no bundler) needs explicit file specifiers (shared step, W410).
fixEsmSpecifiers(join(pkgDir, "dist/esm"));
const count = (d) => readdirSync(d).reduce((n, f) => n + (statSync(join(d, f)).isDirectory() ? count(join(d, f)) : 1), 0);
console.log(`built dist: cjs ${count(join(pkgDir, "dist/cjs"))} files, esm ${count(join(pkgDir, "dist/esm"))} files, types ${count(join(pkgDir, "dist/types"))} files`);
console.log(`version ${JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version}`);
