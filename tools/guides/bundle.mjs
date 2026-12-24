#!/usr/bin/env node
// Converts the guide markdown (Docs/guides/business-mobile/<guideId>/{ar,en,fr,es}.md) into ONE generated JSON module for the in-app viewer,
// using the shared model of @kiorly/ui-components (guidesFromMarkdown). Metro cannot glob or read markdown at runtime, so the app imports this file.
// Usage: node tools/guides/bundle.mjs          writes src/guides/kfb-guides.generated.json
//        node tools/guides/bundle.mjs --check  exits 1 when the committed file is not what the markdown produces (also run by jest)
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { guidesFromMarkdown } from "@kiorly/ui-components/guides";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const src = join(root, "Docs/guides/business-mobile");
const out = join(root, "src/guides/kfb-guides.generated.json");

/** Pure: raw markdown texts in, the serialisable guide list out. The in-app route of a guide is its `kiorly://<route>` line ("Open directly") in the English article; guides without one get no link (routes still pass `safeDeepLink` in the library). Step conditions are the trailing `_( ... )_` prose of the authoring format (`bareConditions`). */
export function buildGuides(texts) {
  const routes = {};
  for (const t of texts) {
    const id = /^guideId:\s*(\S+)/m.exec(t)?.[1];
    const loc = /^locale:\s*(\S+)/m.exec(t)?.[1];
    const route = /Open directly:\*\*\s*`kiorly:\/\/([a-z0-9/-]+)`/.exec(t)?.[1];
    if (id && loc === "en" && route) routes[id] = `/${route}`;
  }
  return guidesFromMarkdown(texts, { bareConditions: true, routes });
}

export function readTexts() {
  const texts = [];
  for (const id of readdirSync(src).sort()) for (const f of readdirSync(join(src, id)).sort()) if (f.endsWith(".md")) texts.push(readFileSync(join(src, id, f), "utf8"));
  return texts;
}

const render = () => `${JSON.stringify(buildGuides(readTexts()), null, 1)}\n`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const next = render();
  if (process.argv.includes("--check")) {
    if (!existsSync(out) || readFileSync(out, "utf8") !== next) { console.error("guides: src/guides/kfb-guides.generated.json is stale; run `npm run gen:guides`"); process.exit(1); }
    console.log("guides: generated bundle is current");
  } else { writeFileSync(out, next); console.log(`guides: wrote ${out}`); }
}
