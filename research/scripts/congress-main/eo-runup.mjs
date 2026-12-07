// Read-only, descriptive: for orders whose market was already at 90 cents or more when the White House posted the
// text, how long before the post did the price first trade at 80 cents or more (and stay there)?
//   node scripts/congress-main/eo-runup.mjs [--out ../../research-ideas-data/congress-main]
// Needs the cache written by eo-post-timing.mjs.
import fs from "node:fs";
import path from "node:path";
const i = process.argv.indexOf("--out");
const OUT = path.resolve(i > 0 ? process.argv[i + 1] : "../../research-ideas-data/congress-main");
const rows = JSON.parse(fs.readFileSync(path.join(OUT, "eo-post-timing.json"), "utf8"));
const fee = (p) => 0.07 * p * (1 - p);
for (const r of rows) {
  if (r.lastBefore === null || r.lastBefore < 0.9) continue;
  const tape = JSON.parse(fs.readFileSync(path.join(OUT, `tape2-${r.market}.json`), "utf8"));
  const t0 = Date.parse(r.posted);
  const before = tape.filter((t) => Date.parse(t.ts) < t0);
  // last trade below 80c before the post; the crossing is the next trade
  let k = before.length - 1;
  while (k >= 0 && before[k].yes >= 0.8) k--;
  if (k < 0) { console.log(r.order ?? "new", r.market, "never below 80c before the post"); continue; }
  const lastLow = before[k], cross = before[k + 1];
  const leadMin = (t0 - Date.parse(cross.ts)) / 60000;
  // YES contracts that changed hands below 80c in the hour before the crossing, and their profit at settlement
  let n = 0, pnl = 0;
  for (const t of before) if (Date.parse(t.ts) >= Date.parse(cross.ts) - 3600_000 && Date.parse(t.ts) <= Date.parse(cross.ts) && t.yes < 0.8) { n += t.n; pnl += t.n * (1 - t.yes - fee(t.yes)); }
  console.log(
    String(r.order ?? "new").padEnd(6), r.market.padEnd(20), "post", r.posted.slice(0, 16),
    "| last below 80c:", lastLow.yes, "at", lastLow.ts.slice(5, 16),
    "| crossed", cross.ts.slice(5, 19), `(${leadMin.toFixed(0)} min before the post)`,
    "| below-80c contracts in the hour to the crossing:", Math.round(n), "settle profit $" + Math.round(pnl),
  );
}
