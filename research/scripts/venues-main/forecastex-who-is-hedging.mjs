// Is the ForecastEx-below-Kalshi gap a property of the whole tape, or only of prints that coincide with a Kalshi trade?
// For each ForecastEx print: Kalshi's last trade price at or before it (no older than 5 minutes), gap = Kalshi − ForecastEx.
// Split by whether a Kalshi trade happened within 2 s, and for those show which side the Kalshi taker was on.
import { readFileSync } from "node:fs";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const [file, thrArg] = process.argv.slice(2);
const thr = Number(thrArg ?? 40000);
const fx = [];
for (const line of readFileSync(file, "utf8").split("\n").slice(1)) {
  const [, c, , qty, yes, , time] = line.split(",");
  if (c !== `YXLBT_123126_${thr}`) continue;
  fx.push({ t: Date.parse(time.replace(/(\.\d{3})\d+/, "$1")), p: Number(yes), n: Number(qty) });
}
fx.sort((a, b) => a.t - b.t);
const ticker = `KXBTCMINY-27JAN01-${thr}.00`;
const from = fx[0].t - 600_000, to = fx.at(-1).t + 600_000;
const k = [];
let cursor = "";
do {
  await pause(500);
  const r = await fetch(`https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=${ticker}&limit=1000&min_ts=${Math.floor(from / 1000)}&max_ts=${Math.ceil(to / 1000)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers: { "user-agent": "research-readonly/1.0" } });
  if (!r.ok) { await pause(6000); continue; }
  const j = await r.json();
  for (const t of j.trades ?? []) k.push({ t: Date.parse(t.created_time), p: Number(t.yes_price_dollars), n: Number(t.count_fp), taker: t.taker_side });
  cursor = j.trades?.length ? (j.cursor ?? "") : "";
} while (cursor);
k.sort((a, b) => a.t - b.t);
const stats = (d) => {
  if (!d.length) return "none";
  const s = [...d].sort((a, b) => a - b);
  const mean = d.reduce((x, v) => x + v, 0) / d.length;
  return `n ${d.length}, mean ${(mean * 100).toFixed(1)}c, median ${(s[s.length >> 1] * 100).toFixed(1)}c, share above +2c ${(100 * d.filter((v) => v > 0.02).length / d.length).toFixed(0)}%, share below −2c ${(100 * d.filter((v) => v < -0.02).length / d.length).toFixed(0)}%`;
};
const near = [], far = [], nearW = [], farW = [];
let takerNo = 0, takerYes = 0, nearQty = 0, farQty = 0, kNearQty = 0;
for (const x of fx) {
  let last = null;
  for (let i = k.length - 1; i >= 0; i--) if (k[i].t <= x.t - 2000) { last = k[i]; break; }
  const co = k.filter((t) => Math.abs(t.t - x.t) <= 2000);
  if (co.length) {
    // Reference = Kalshi's price just BEFORE the coincident burst, so the burst itself cannot move the reference.
    if (last && x.t - last.t <= 300_000) near.push(last.p - x.p);
    nearQty += x.n;
    for (const t of co) { (t.taker === "no" ? (takerNo += t.n) : (takerYes += t.n)); kNearQty += t.n; }
  } else if (last && x.t - last.t <= 300_000) {
    far.push(last.p - x.p);
    farQty += x.n;
  }
}
console.log(`${file.split(/[\\/]/).at(-1)} threshold ${thr}: ${fx.length} ForecastEx prints, ${k.length} Kalshi trades`);
console.log(`  prints WITH a Kalshi trade within 2 s (${nearQty} contracts): Kalshi price before − ForecastEx: ${stats(near)}`);
console.log(`     Kalshi contracts traded within 2 s of those prints: taker sold YES ${Math.round(takerNo)}, taker bought YES ${Math.round(takerYes)} (ForecastEx contracts in those prints ${nearQty})`);
console.log(`  prints with NO Kalshi trade within 2 s (${farQty} contracts): Kalshi last − ForecastEx: ${stats(far)}`);
