/**
 * Local OCR readability: Tesseract 5 run in the Docker image already approved for the W346 local-first engine (`kx-bench-tess`,
 * Debian apt fast models ara+eng+fra+spa, PSM 6). Nothing leaves the machine. Results are MEASURED on synthetic fixtures with that engine
 * and settings; they are not the accuracy of the production pipeline and not a claim about real documents.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { normaliseForOcr } from "./corpus.mjs";
const run = promisify(execFile);
export const OCR_IMAGE = process.env.KX_BENCH_TESS_IMAGE || "kx-bench-tess";

export async function ocrAvailable() {
  try {
    const { stdout, stderr } = await run("docker", ["run", "--rm", OCR_IMAGE, "tesseract", "--version"], { timeout: 60000 });
    return { ok: true, version: (stdout + stderr).split("\n")[0].trim() };
  } catch (e) {
    return { ok: false, reason: String(e.message).split("\n")[0] };
  }
}

const PY = `
import json, subprocess, sys, os
from concurrent.futures import ThreadPoolExecutor
jobs = json.load(open('/w/jobs.json'))
os.makedirs('/w/out', exist_ok=True)
def go(j):
    env = dict(os.environ, OMP_THREAD_LIMIT='1')
    base = '/w/out/' + j['id']
    r = subprocess.run(['tesseract', '/w/' + j['file'], base, '-l', j['lang'], '--psm', '6', '--oem', '1'], capture_output=True, env=env, timeout=300)
    return j['id'], r.returncode
with ThreadPoolExecutor(max_workers=int(sys.argv[1])) as ex:
    for i, rc in ex.map(go, jobs):
        print(i, rc, flush=True)
`;

/** jobs: [{id, file (relative to workDir), lang}]. Returns Map id -> text (null when the engine produced nothing). */
export async function ocrBatch(jobs, workDir, parallel = 8) {
  mkdirSync(join(workDir, "out"), { recursive: true });
  writeFileSync(join(workDir, "jobs.json"), JSON.stringify(jobs));
  writeFileSync(join(workDir, "run.py"), PY);
  await run("docker", ["run", "--rm", "-v", `${workDir}:/w`, OCR_IMAGE, "python3", "/w/run.py", String(parallel)], { timeout: 3 * 3600 * 1000, maxBuffer: 64 * 1024 * 1024 });
  const out = new Map();
  for (const j of jobs) { const f = join(workDir, "out", `${j.id}.txt`); out.set(j.id, existsSync(f) ? readFileSync(f, "utf8") : null); }
  return out;
}

/** Levenshtein distance on code points, two rows. */
export function editDistance(a, b) {
  const A = [...a], B = [...b];
  if (!A.length) return B.length;
  let prev = Array.from({ length: B.length + 1 }, (_, i) => i), cur = new Array(B.length + 1);
  for (let i = 1; i <= A.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    [prev, cur] = [cur, prev];
  }
  return prev[B.length];
}
/** Character error rate of OCR text against ground-truth lines, after normalisation (tashkeel stripped, Arabic-Indic digits to ASCII). */
export function cer(truthLines, ocrText) {
  const t = normaliseForOcr(truthLines.join(" ")), o = normaliseForOcr(ocrText ?? "");
  return t.length ? editDistance(t, o) / t.length : null;
}
/** Share of ground-truth numeric tokens (decimals kept) found in the OCR output; each OCR token is consumed once. */
export function numericRecall(numbers, ocrText) {
  if (!numbers?.length) return null;
  const toks = (normaliseForOcr(ocrText ?? "").match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => x.replace(",", "."));
  const pool = new Map();
  for (const t of toks) pool.set(t, (pool.get(t) ?? 0) + 1);
  let hit = 0;
  for (const n of numbers) { const k = normaliseForOcr(n).replace(",", "."); if ((pool.get(k) ?? 0) > 0) { pool.set(k, pool.get(k) - 1); hit++; } }
  return hit / numbers.length;
}
