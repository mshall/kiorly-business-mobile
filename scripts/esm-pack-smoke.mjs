// Shared pack smoke (W410): after a tarball is installed into `proj`, import EVERY exports-map entry in a native Node ESM process (no bundler)
// and require it in CJS. Fails the pack procedure on any ERR_MODULE_NOT_FOUND-style defect (0.2.0 barcode shipped one).
import { existsSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");

export function esmEntriesSmoke(proj, pkg) {
  for (const peer of Object.keys(pkg.peerDependencies ?? {})) {
    const src = join(repo, "node_modules", peer);
    const dst = join(proj, "node_modules", peer);
    if (existsSync(src) && !existsSync(dst)) symlinkSync(src, dst, "dir");
  }
  const specs = Object.keys(pkg.exports).filter((k) => k !== "./package.json").map((k) => (k === "." ? pkg.name : `${pkg.name}/${k.slice(2)}`));
  writeFileSync(join(proj, "esm-entries.mjs"), `for (const s of ${JSON.stringify(specs)}) { const m = await import(s); if (Object.keys(m).length === 0) throw new Error("empty module " + s); }\n`);
  writeFileSync(join(proj, "cjs-entries.cjs"), `for (const s of ${JSON.stringify(specs)}) require(s);\n`);
  for (const f of ["esm-entries.mjs", "cjs-entries.cjs"]) {
    const r = spawnSync(process.execPath, [join(proj, f)], { cwd: proj, stdio: "inherit" });
    if (r.status !== 0) { console.error(`FAILED: ${f} (${specs.length} entries of ${pkg.name}@${pkg.version})`); process.exit(r.status ?? 1); }
  }
  console.log(`   native ESM and CJS import of ${specs.length} entries ok`);
}
