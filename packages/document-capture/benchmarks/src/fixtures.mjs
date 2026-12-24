/** Fixture generation: page SVG -> raster -> capture degradations -> JPEG "original" as a scanner or camera would hand it to the SDK. */
import sharp from "sharp";
import { createHash } from "node:crypto";
import { CONTENT } from "./pages.mjs";
import { applyCondition } from "./degrade.mjs";
import { seedOf } from "./prng.mjs";

export const CONDITION_PLAN_FULL = (() => {
  const plan = [];
  for (const c of Object.keys(CONTENT)) for (const cond of ["clean", "typical"]) plan.push([c, cond]);
  for (const c of ["en-text", "table-en", "ar-text", "stamps-colour"]) for (const cond of ["blur-heavy", "glare", "lowlight", "skew-strong"]) plan.push([c, cond]);
  return plan;
})();
export const CONDITION_PLAN_QUICK = [["en-text", "clean"], ["table-en", "typical"], ["stamps-colour", "typical"], ["codes", "clean"], ["id-card", "clean"], ["ar-text", "typical"]];

export const fixtureName = (content, cond) => `${content}__${cond}`;

/** Render one fixture. scale 1 = A4 at 300 dpi (2480 px wide). */
export async function generateFixture(content, cond, { scale = 1, seedBase = 20261226 } = {}) {
  const def = CONTENT[content];
  if (!def) throw new Error(`unknown content ${content}`);
  const seed = (seedOf(`${content}`) ^ seedBase) >>> 0;
  const page = def.build(seed);
  const w = Math.round(page.w * scale), h = Math.round(page.h * scale);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${page.w} ${page.h}"><rect width="${page.w}" height="${page.h}" fill="#fefefc"/>${page.svg}</svg>`;
  const { data } = await sharp(Buffer.from(svg), { density: 72 }).flatten({ background: "#fefefc" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const ideal = new Uint8Array(data.buffer, data.byteOffset, data.length);
  const { raw, jpegQ } = await applyCondition(ideal, w, h, cond, scale, seed ^ seedOf(cond));
  const jpeg = await sharp(Buffer.from(raw.buffer, raw.byteOffset, raw.length), { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: jpegQ, chromaSubsampling: "4:2:0" }).toBuffer();
  const truth = {
    ...page.truth,
    regions: page.truth.regions.map((r) => ({ ...r, x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale })),
  };
  return {
    name: fixtureName(content, cond), content, condition: cond, width: w, height: h, scale, jpegQuality: jpegQ,
    ocrLang: def.ocr, contentClass: def.cls, jpeg, sha256: createHash("sha256").update(jpeg).digest("hex"), truth,
  };
}
