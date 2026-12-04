// Broader, disjoint-window check of the pre-fixing spot rule using available minute-close
// quotes. There is no size. The later quote must still permit the price set a minute earlier.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Spot, summarizeMarket, proxyCheck, basisNoise, valueAt } from "./fair-value.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";

const root = process.env.IDEAS_DATA ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex";
const old = process.env.IDEAS_ORIGINAL ?? "C:/Users/Ryanp/Projects/create-typescript-server/research/data";
const late = process.argv.includes("--holdout");
const base = late ? join(root, "holdout") : root;
const spotPath = late ? join(root, "spot", "holdout") : join(root, "spot");
const read = file => JSON.parse(readFileSync(file, "utf8"));
const start = Date.parse(late ? "2026-12-03T00:00Z" : "2026-12-01T22:00Z") / 1000;
const end = Date.parse(late ? "2026-12-03T21:15Z" : "2026-12-02T21:15Z") / 1000;
const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const out = {};
for (const asset of ["BTC", "ETH"]) {
  const series = "KX" + asset + "15M", spot = new Spot(join(spotPath, asset + "-USD.jsonl"));
  const markets = read(join(base, "markets-" + series + ".json")).markets.map(summarizeMarket).sort((a, b) => a.open - b.open);
  const history = markets.map(m => proxyCheck(m, spot)).filter(Boolean);
  const sampled = new Set(read(join(base, "spot-tape-results.json"))[asset].coverage.map(m => m.ticker));
  const candles = new Map(readFileSync(join(old, "kalshi-15m", series + ".jsonl"), "utf8")
    .trim().split("\n").map(line => { const m = JSON.parse(line); return [m.ticker, m]; }));
  const meta = read(join(root, "series-" + series + ".json")).series;
  const fees = kalshiFeeModel({ feeType: meta.fee_type, feeMultiplier: meta.fee_multiplier });
  const rows = [];
  let considered = 0, withCandles = 0;
  for (const m of markets) {
    if (m.open < start || m.close > end || sampled.has(m.ticker)) continue;
    considered++;
    const c = candles.get(m.ticker), check = history.find(x => x.ticker === m.ticker);
    if (!c || !check) continue;
    withCandles++;
    assert.equal(c.strike, m.strike);
    assert.equal(c.settle, m.settle);
    const s = m.open + 300;
    const value = valueAt(m, spot, s, check.bias, basisNoise(m, history));
    const now = c.candles.find(v => v[0] === s), later = c.candles.find(v => v[0] === s + 60);
    const twoSided = b => b && b[1] > 0 && b[2] < 1 && b[1] <= b[2];
    if (!value || !twoSided(now) || !twoSided(later)) continue;
    const model = value.fair, mid = (now[1] + now[2]) / 2;
    const row = { ticker: m.ticker, model, mid, outcome: m.payout };
    const quotes = [1 - now[1], now[2]];
    const edges = quotes.map((p, side) => (side ? model : 1 - model) - p - fees.fee(p, 1, "taker"));
    const side = Number(edges[1] >= edges[0]), limit = quotes[side];
    const next = side ? later[2] : 1 - later[1];
    if (edges[side] >= .02) {
      row.signal = true;
      if (next <= limit + 1e-10) {
        row.hold = (side ? m.payout : 1 - m.payout) - next - fees.fee(next, 1, "taker");
      }
    }
    rows.push(row);
  }
  const pnls = rows.filter(r => r.hold !== undefined).map(r => r.hold);
  out[asset] = { considered, withCandles, scored: rows.length, signal: rows.filter(r => r.signal).length,
    persistent: pnls.length, realizedCents: pnls.length ? 100 * avg(pnls) : null, profitable: pnls.filter(x => x > 0).length,
    brierModel: avg(rows.map(r => (r.model - r.outcome) ** 2)), brierMid: avg(rows.map(r => (r.mid - r.outcome) ** 2)) };
}
console.table(out);
writeFileSync(join(base, "spot-candles-results.json"), JSON.stringify(out, null, 2) + "\n");
