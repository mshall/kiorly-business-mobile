/** One isolated measurement: node src/child.mjs <input> <PROFILE> <rungIndex> | --idle. Prints one JSON line. Single-threaded libvips, one cold run plus three warm runs. */
import { readFileSync } from "node:fs";
import sharp from "sharp";
sharp.cache(false);
sharp.concurrency(1);
const args = process.argv.slice(2);
if (args[0] === "--idle") {
  const ru = process.resourceUsage();
  console.log(JSON.stringify({ idle: true, maxRssKB: ru.maxRSS, rssNowKB: Math.round(process.memoryUsage().rss / 1024) }));
} else {
  const { PROFILES, applyRung } = await import("./processing.mjs");
  const input = readFileSync(args[0]);
  const profile = PROFILES.profiles[args[1]];
  const rung = profile.rungs[Number(args[2])];
  const times = [];
  let bytes = 0;
  for (let i = 0; i < 4; i++) {
    const t0 = process.hrtime.bigint();
    const out = await applyRung(input, profile, rung);
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    bytes = out.length;
  }
  const warm = times.slice(1).sort((a, b) => a - b);
  const ru = process.resourceUsage();
  console.log(JSON.stringify({ coldMs: +times[0].toFixed(1), warmMedianMs: +warm[1].toFixed(1), bytes, maxRssKB: ru.maxRSS, rssNowKB: Math.round(process.memoryUsage().rss / 1024) }));
}
