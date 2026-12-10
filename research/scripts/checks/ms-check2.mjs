// Independent check of Gemini's Test S: recompute the verdict from markets.jsonl with separate code, then
// re-download one market's tape and compare its band aggregates.
import { readFileSync } from "node:fs";
const D = "C:/Users/Ryanp/Projects/research-ideas-data/maker-scale/";
const rows = readFileSync(D + "markets.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const BANDS = ["1-5", "6-15", "16-35", "36-64", "65-84", "85-94", "95-99"];
// complete events only: Gemini says partial events are excluded; find how it marks them
const score = JSON.parse(readFileSync(D + "score.json", "utf8"));
const sample = JSON.parse(readFileSync(D + "sample.json", "utf8"));
console.log("sample keys", Object.keys(sample).slice(0, 12));
// planned markets per event
const planned = new Map();
const walk = (o) => {
  if (Array.isArray(o)) return o.forEach(walk);
  if (o && typeof o === "object") {
    if (o.eventTicker && Array.isArray(o.markets)) planned.set(o.eventTicker, o.markets.length);
    for (const v of Object.values(o)) walk(v);
  }
};
walk(sample);
const fetched = new Map();
for (const r of rows) fetched.set(r.eventTicker, (fetched.get(r.eventTicker) ?? 0) + 1);
let partial = 0;
const complete = new Set();
for (const [e, n] of fetched) {
  if (planned.size && planned.get(e) !== undefined && planned.get(e) !== n) partial++;
  else complete.add(e);
}
console.log("market rows", rows.length, "events fetched", fetched.size, "planned events found", planned.size, "partial events", partial);
// cell -> period -> event -> {y, w}
const cells = new Map();
for (const r of rows) {
  if (!complete.has(r.eventTicker)) continue;
  for (const b of BANDS) {
    const s = r.byBandSize[b];
    const w = s.small.contracts + s.large.contracts;
    if (!(w > 0)) continue;
    const y = s.small.makerPnlUsd + s.large.makerPnlUsd;
    const key = r.series + "|" + b;
    const c = cells.get(key) ?? { discovery: new Map(), confirmation: new Map() };
    const e = c[r.period].get(r.eventTicker) ?? { y: 0, w: 0 };
    e.y += y;
    e.w += w;
    c[r.period].set(r.eventTicker, e);
    cells.set(key, c);
  }
}
const stat = (m) => {
  const es = [...m.values()];
  const k = es.length;
  const W = es.reduce((a, e) => a + e.w, 0);
  const Y = es.reduce((a, e) => a + e.y, 0);
  const mu = Y / W;
  const ss = es.reduce((a, e) => a + (e.y - mu * e.w) ** 2, 0);
  const se = k > 1 ? Math.sqrt((k / (k - 1)) * ss) / W : NaN;
  return { k, W, Y, mean: 100 * mu, t: mu / se };
};
const selected = [];
for (const [key, c] of cells) {
  const d = stat(c.discovery);
  if (d.k >= 20 && d.W >= 5000 && d.mean >= 1 && d.t >= 2) selected.push(key);
}
// pooled confirmation over selected cells, clustered by event (an event can appear in several cells)
const pooled = new Map();
let positive = 0;
for (const key of selected) {
  const c = cells.get(key).confirmation;
  const s = stat(c);
  if (s.W > 0 && s.mean > 0) positive++;
  for (const [e, v] of c) {
    const p = pooled.get(e) ?? { y: 0, w: 0 };
    p.y += v.y;
    p.w += v.w;
    pooled.set(e, p);
  }
}
const P = stat(pooled);
console.log("my recomputation: selected cells", selected.length, "| pooled confirmation events", P.k, "contracts", Math.round(P.W), "maker $", Math.round(P.Y), "mean c", P.mean.toFixed(3), "t", P.t.toFixed(2), "| positive cells", positive);
console.log("Gemini's verdict:", JSON.stringify(score.verdict).slice(0, 400));
const it = stat(cells.get("KXITFMATCH|16-35").confirmation);
console.log("KXITFMATCH 16-35 confirmation: events", it.k, "contracts", Math.round(it.W), "maker $", Math.round(it.Y), "mean", it.mean.toFixed(2), "t", it.t.toFixed(2));

// Fresh tape for one market of my choosing: a KXITFMATCH confirmation market with 1,500 to 4,000 trades.
const pick = rows.filter((r) => r.series === "KXNCAAWBGAME" && r.period === "confirmation" && r.tradesCount >= 1000 && r.tradesCount <= 4000 && !r.truncated).sort((a, b) => a.ticker.localeCompare(b.ticker))[3];
console.log("re-downloading", pick.ticker, "result", pick.result, "stored trades", pick.tradesCount, "contracts", pick.contracts, "maker $", pick.makerPnlUsd.toFixed(2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const band = (p) => (p < 0.055 ? "1-5" : p < 0.155 ? "6-15" : p < 0.355 ? "16-35" : p < 0.645 ? "36-64" : p < 0.845 ? "65-84" : p < 0.945 ? "85-94" : "95-99");
const agg = Object.fromEntries(BANDS.map((b) => [b, { n: 0, w: 0, y: 0 }]));
let cursor = "";
let n = 0;
let reqs = 0;
const seen = new Set();
for (let page = 0; page < 30; page++) {
  const url = `https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=${encodeURIComponent(pick.ticker)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
  const res = await fetch(url, { headers: { "User-Agent": "research-readonly/1.0" } });
  reqs++;
  if (!res.ok) {
    console.log("HTTP", res.status);
    break;
  }
  const j = await res.json();
  for (const t of j.trades ?? []) {
    if (seen.has(t.trade_id)) continue;
    seen.add(t.trade_id);
    const yes = Number(t.yes_price_dollars);
    const count = Number(t.count_fp);
    const takerYes = t.taker_side === "yes";
    const p = takerYes ? yes : 1 - yes;
    const won = (takerYes ? "yes" : "no") === pick.result;
    const b = agg[band(p)];
    b.n++;
    b.w += count;
    b.y += count * (p - (won ? 1 : 0));
    n++;
  }
  cursor = j.cursor ?? "";
  if (!cursor || (j.trades ?? []).length === 0) break;
  await sleep(1200);
}
console.log("fresh trades", n, "requests", reqs);
for (const b of BANDS) {
  const s = pick.byBandSize[b];
  const sw = s.small.contracts + s.large.contracts;
  const sy = s.small.makerPnlUsd + s.large.makerPnlUsd;
  console.log(b.padEnd(6), "fresh contracts", agg[b].w.toFixed(2), "maker $", agg[b].y.toFixed(2), "| stored", sw.toFixed(2), sy.toFixed(2), Math.abs(agg[b].w - sw) < 0.01 && Math.abs(agg[b].y - sy) < 0.01 ? "match" : "DIFF");
}
