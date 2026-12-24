/** WCAG 2.2 SC 2.5.8 (AA): 24 by 24 CSS px. SC 2.5.5 (AAA): 44 by 44. Platform guidance: Apple 44, Material 48 (same values as the staff app theme). */
export const MIN_TARGET_SIZE_AA = 24;
export const MIN_TARGET_SIZE_AAA = 44;

export const platformTargetMin = (os: string): number => (os === "android" ? 48 : 44);

export interface Size { readonly width: number; readonly height: number }
export type TargetLevel = "AA" | "AAA" | "platform";

const valid = (n: number): boolean => Number.isFinite(n) && n >= 0;

export function checkTargetSize(size: Size, opts: { level?: TargetLevel; platform?: string } = {}): { pass: boolean; required: number } {
  const level = opts.level ?? "AA";
  const required = level === "AAA" ? MIN_TARGET_SIZE_AAA : level === "platform" ? platformTargetMin(opts.platform ?? "") : MIN_TARGET_SIZE_AA;
  const pass = valid(size.width) && valid(size.height) && size.width >= required && size.height >= required;
  return { pass, required };
}

export interface TargetRect extends Size { readonly id: string; readonly x: number; readonly y: number }
export interface TargetViolation { readonly id: string; readonly reason: "undersized-without-spacing" }

const ok = (t: TargetRect): boolean => [t.x, t.y].every(Number.isFinite) && valid(t.width) && valid(t.height);
const undersized = (t: TargetRect): boolean => t.width < MIN_TARGET_SIZE_AA || t.height < MIN_TARGET_SIZE_AA;

/**
 * SC 2.5.8 spacing exception. A target smaller than 24 px is allowed only when a 24 px diameter circle centred on it
 * intersects no other target and no other undersized target's circle. Touching is not intersecting.
 * Targets with invalid geometry are skipped (the caller measured wrongly; nothing here can say more). Output follows input order.
 */
export function findTargetViolations(targets: readonly TargetRect[]): TargetViolation[] {
  const all = targets.filter(ok);
  const r = MIN_TARGET_SIZE_AA / 2;
  const centre = (t: TargetRect) => ({ x: t.x + t.width / 2, y: t.y + t.height / 2 });
  const out: TargetViolation[] = [];
  for (const t of all) {
    if (!undersized(t)) continue;
    const c = centre(t);
    const hit = all.some((o) => {
      if (o === t) return false;
      if (undersized(o)) { const oc = centre(o); return Math.hypot(oc.x - c.x, oc.y - c.y) < 2 * r; }
      const nx = Math.max(o.x, Math.min(c.x, o.x + o.width)); const ny = Math.max(o.y, Math.min(c.y, o.y + o.height));
      return Math.hypot(nx - c.x, ny - c.y) < r;
    });
    if (hit) out.push({ id: t.id, reason: "undersized-without-spacing" });
  }
  return out;
}
