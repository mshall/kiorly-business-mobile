import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";

// V4-C (07): owned runtime strings, configs and callbacks must not gain legacy-brand hosts. Existing entries are a RATCHET (listed, tracked for the additive cutover);
// a new occurrence fails. Immutable identifiers (deployed hosts, signed ids) are flagged here, never bulk-replaced.
const root = join(__dirname, "..", "..");
const LEGACY = new RegExp(["kio", "rex"].join(""), "i");
const SKIP = new Set(["node_modules", "vendor", ".git", "dist", "dist-test", "Docs", "__tests__", "ios", "android", ".expo"]);
const EXT = /\.(ts|tsx|js|mjs|json|env|plist|xml|gradle)$/;
function walk(d: string, out: string[] = []): string[] {
  for (const n of readdirSync(d)) { if (SKIP.has(n) || n.startsWith(".git")) continue; const p = join(d, n); const s = statSync(p); if (s.isDirectory()) walk(p, out); else if (EXT.test(n) || n.endsWith(".env")) out.push(p); }
  return out;
}
const hits = walk(root).flatMap((f) => readFileSync(f, "utf8").split("\n").map((l, i) => (LEGACY.test(l) ? `${f.slice(root.length + 1)}` : null)).filter(Boolean) as string[]);
const perFile = hits.reduce<Record<string, number>>((m, f) => ((m[f] = (m[f] ?? 0) + 1), m), {});
// known legacy files and their current ceilings (lower is better; raise never)
const CEILING: Record<string, number> = {
  "app.config.ts": 1,
  "app/(tabs)/(more)/clinic/commission.tsx": 2,
  "app/(tabs)/(more)/clinic/growth.tsx": 1,
  "app/(tabs)/(more)/pharmacy/orders.tsx": 3,
  "config/env/pilot.env": 1,
  "config/env/prod.env": 1,
  "config/env/test.env": 2,
  "e2e-web/clinic-commission.spec.ts": 3,
  "e2e-web/clinic-growth-credit.spec.ts": 1,
  "e2e-web/clinic-growth.spec.ts": 5,
  "e2e-web/clinic-helpers.ts": 1,
  "e2e-web/clinic-roles.spec.ts": 2,
  "e2e-web/passport-signin.spec.ts": 2,
  "e2e-web/passport.config.ts": 1,
  "eas.json": 4,
  "scripts/build-native.mjs": 1,
  "scripts/check-no-dev-test-users.mjs": 1,
  "src/auth/passport.ts": 1,
  "src/i18n/modules/clinic-credit.ts": 2,
  "src/i18n/modules/pharmacy.ts": 2,
  "src/modules/PartnerCommissionCards.tsx": 1,
  "src/modules/PartnerGrowthScreen.tsx": 1,
  "src/modules/clinic/growth-credit.ts": 2,
  "src/modules/clinic/growth.ts": 1,
  "src/modules/onboarding/api.ts": 2,
  "src/modules/onboarding/logic.ts": 4,
};
describe("V4-C stale legacy-brand ratchet", () => {
  it("no file gains legacy-brand occurrences beyond its ceiling", () => {
    const over = Object.entries(perFile).filter(([f, n]) => n > (CEILING[f] ?? 0)).map(([f, n]) => `${f}: ${n} > ${CEILING[f] ?? 0}`);
    expect(over).toEqual([]);
  });
  it("the Pay webhook regression: no Paymob webhook or callback URL points at a legacy host", () => {
    const files = walk(root).filter((f) => !/\.env$/.test(f) || true);
    const bad = files.filter((f) => readFileSync(f, "utf8").split("\n").some((l) => /paymob/i.test(l) && LEGACY.test(l)));
    expect(bad).toEqual([]);
  });
  it("the app never builds a URL on a legacy host at runtime (hosts come from build configuration)", () => {
    const src = walk(join(root, "src")).concat(walk(join(root, "app")));
    const bad = src.filter((f) => readFileSync(f, "utf8").split("\n").some((l) => /https?:\/\/[^"'`\s]*(?:kio|KIO)rex/.test(l)));
    expect(bad).toEqual([]);
  });
});
