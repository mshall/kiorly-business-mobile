// Shared post-build step for every packages/* build (W410, extracted from @kiorly/barcode 0.2.1 build, W394).
// Native Node ESM (no bundler) needs explicit file specifiers. Sources stay extensionless (Jest, Metro, bundlers), so this rewrites relative
// specifiers in the emitted dist/esm to `./x.js` or `./x/index.js`. dist/cjs and dist/types are untouched. Fails the build on an unresolvable import.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const listJs = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? listJs(join(d, f)) : f.endsWith(".js") ? [join(d, f)] : []));

const withExt = (file, spec) => {
  if (/\.(js|mjs|cjs|json)$/.test(spec)) return spec;
  const target = resolve(dirname(file), spec);
  if (existsSync(`${target}.js`)) return `${spec}.js`;
  if (existsSync(join(target, "index.js"))) return `${spec.replace(/\/$/, "")}/index.js`;
  console.error(`cannot resolve relative import ${spec} in ${file}`);
  process.exit(1);
};

export function fixEsmSpecifiers(esmDir) {
  for (const file of listJs(esmDir)) {
    const src = readFileSync(file, "utf8");
    const out = src.replace(/(\b(?:from|import)\s*\(?\s*)(["'])(\.{1,2}\/[^"']*|\.{1,2})\2/g, (_m, pre, q, spec) => `${pre}${q}${withExt(file, spec)}${q}`);
    if (out !== src) writeFileSync(file, out);
  }
}
