import { readFileSync } from "node:fs";
import { join } from "node:path";

// W236 M-16: the Business app has a size baseline and ceilings (run `npm run perf`; re-baseline with `node perf/measure.mjs --write-baseline` in a PR that explains why).
const budget = JSON.parse(readFileSync(join(__dirname, "..", "..", "perf", "budget.json"), "utf8"));

describe("perf budget file", () => {
  it.each(["android", "ios"] as const)("%s has a measured baseline (no zero placeholders)", (p) => {
    for (const k of ["hermesBytes", "assetBytes", "assetFiles", "modules"]) expect(budget.baseline[p][k]).toBeGreaterThan(0);
  });
  it("ceilings are positive and no looser than the patient app's", () => {
    expect(budget.budget.hermesBytesGrowthPct).toBeGreaterThan(0); expect(budget.budget.hermesBytesGrowthPct).toBeLessThanOrEqual(6);
    expect(budget.budget.assetBytesGrowthPct).toBeLessThanOrEqual(10);
    expect(budget.budget.modulesGrowthPct).toBeLessThanOrEqual(8);
  });
  it("device metrics are labelled unverified until a native build is measured", () => { expect(budget.deviceMetrics._note).toMatch(/UNVERIFIED/); });
});
