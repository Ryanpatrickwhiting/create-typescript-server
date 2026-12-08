// Read-only cross-check of score.ts that does not use rules.available: for each primary-margin signal market, the
// lowest price at which the decided side traded after the signal (any taker side), and how many trades there were.
// Usage: node --import tsx scripts/weather-lag/check-prices.ts <data dir> [margin]
import fs from "node:fs";
import path from "node:path";
import { signals } from "./lib.js";

const dir = process.argv[2]!;
const margin = Number(process.argv[3] ?? 1);
const { rows } = signals(dir, margin);
const hist: Record<string, number> = {};
let markets = 0, tradesAfter = 0, contractsAfter = 0, noTradesAfter = 0;
const low: { ticker: string; min: number; at: string; signal: string; side: string; result: string }[] = [];
for (const r of rows) {
  const file = path.join(dir, "tapes", `${r.ticker}.json`);
  if (!fs.existsSync(file)) continue;
  markets++;
  const trades = (JSON.parse(fs.readFileSync(file, "utf8")) as { trades: { ts: number; yes: number; count: number; taker: string }[] }).trades;
  let min = Infinity, at = 0, n = 0;
  for (const t of trades) {
    if (t.ts < r.sig.signalMs || t.ts >= r.closeMs) continue;
    n++; tradesAfter++; contractsAfter += t.count;
    const p = r.sig.side === "yes" ? t.yes : 1 - t.yes;
    if (p < min) { min = p; at = t.ts; }
  }
  if (!n) { noTradesAfter++; continue; }
  const key = min >= 0.99 - 1e-9 ? "99c or more" : min >= 0.97 - 1e-9 ? "97-98c" : min >= 0.95 - 1e-9 ? "95-96c" : min >= 0.9 - 1e-9 ? "90-94c" : "under 90c";
  hist[key] = (hist[key] ?? 0) + 1;
  if (min < 0.95 - 1e-9) low.push({ ticker: r.ticker, min: Math.round(min * 100) / 100, at: new Date(at).toISOString(), signal: new Date(r.sig.signalMs).toISOString(), side: r.sig.side, result: r.result });
}
console.log(JSON.stringify({ margin, markets, noTradesAfter, tradesAfter, contractsAfter: Math.round(contractsAfter), lowestPriceAfterSignal: hist }));
for (const l of low.slice(0, 40)) console.log(JSON.stringify(l));
