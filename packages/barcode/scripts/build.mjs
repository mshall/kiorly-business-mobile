// Builds dist/ (CommonJS, ES modules, declarations) for @kiorly/barcode with the repository's TypeScript. Run from anywhere.
import { rmSync, writeFileSync, readdirSync, statSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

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
// Native Node ESM (no bundler) needs explicit file specifiers: rewrite relative specifiers in dist/esm to `./x.js` or `./x/index.js` (0.2.1, W394). dist/cjs and dist/types are untouched.
const listJs = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? listJs(join(d, f)) : f.endsWith(".js") ? [join(d, f)] : []));
const withExt = (file, spec) => {
  if (/\.(js|mjs|cjs|json)$/.test(spec)) return spec;
  const target = resolve(dirname(file), spec);
  if (existsSync(`${target}.js`)) return `${spec}.js`;
  if (existsSync(join(target, "index.js"))) return `${spec.replace(/\/$/, "")}/index.js`;
  console.error(`cannot resolve relative import ${spec} in ${file}`); process.exit(1);
};
for (const file of listJs(join(pkgDir, "dist/esm"))) {
  const src = readFileSync(file, "utf8");
  const out = src.replace(/(\b(?:from|import)\s*\(?\s*)(["'])(\.{1,2}\/[^"']*|\.{1,2})\2/g, (_m, pre, q, spec) => `${pre}${q}${withExt(file, spec)}${q}`);
  if (out !== src) writeFileSync(file, out);
}
const count = (d) => readdirSync(d).reduce((n, f) => n + (statSync(join(d, f)).isDirectory() ? count(join(d, f)) : 1), 0);
console.log(`built dist: cjs ${count(join(pkgDir, "dist/cjs"))} files, esm ${count(join(pkgDir, "dist/esm"))} files, types ${count(join(pkgDir, "dist/types"))} files`);
console.log(`version ${JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version}`);
