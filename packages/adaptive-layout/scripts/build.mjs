// Builds dist/ (CommonJS, ES modules, declarations) for @kiorly/adaptive-layout with the repository's TypeScript. Run from anywhere.
import { rmSync, writeFileSync, readdirSync, statSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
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
// Node's strict ESM loader needs explicit file specifiers; the sources stay extensionless (Jest, Metro, bundlers), so rewrite them in dist/esm only.
const fixEsm = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { fixEsm(full); continue; }
    if (!name.endsWith(".js")) continue;
    const src = readFileSync(full, "utf8").replace(/(from\s+["'])(\.{1,2}\/[^"']*)(["'])/g, (m, a, spec, c) => {
      if (/\.[cm]?js$/.test(spec)) return m;
      const target = join(dir, spec);
      if (existsSync(`${target}.js`)) return `${a}${spec}.js${c}`;
      if (existsSync(join(target, "index.js"))) return `${a}${spec.replace(/\/$/, "")}/index.js${c}`;
      return m;
    });
    writeFileSync(full, src);
  }
};
fixEsm(join(pkgDir, "dist/esm"));
// CommonJS output sits under a folder without "type": "module"; the ESM folder is marked explicitly.
writeFileSync(join(pkgDir, "dist/cjs/package.json"), '{"type":"commonjs"}\n');
writeFileSync(join(pkgDir, "dist/esm/package.json"), '{"type":"module","sideEffects":false}\n');
const count = (d) => readdirSync(d).reduce((n, f) => n + (statSync(join(d, f)).isDirectory() ? count(join(d, f)) : 1), 0);
console.log(`built dist: cjs ${count(join(pkgDir, "dist/cjs"))} files, esm ${count(join(pkgDir, "dist/esm"))} files, types ${count(join(pkgDir, "dist/types"))} files`);
console.log(`version ${JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version}`);
