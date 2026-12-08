// Read-only and POST HOC (not part of the pre-declared rules): how long before the deciding hourly report had the
// market already priced the decided side at 95 cents or more?
// Usage: node --import tsx scripts/weather-lag/lead.ts <data dir> <first date> <last date> [--no-fetch]
// For each city-day in the date range it takes the market decided last (the latest primary-margin signal), downloads
// that market's whole public tape (both endpoints, duplicates removed by trade_id, 700 ms pacing, 6 s pause on 429)
// into <data dir>/tapes-full/, and reports the last time the decided side traded below 95 cents before the signal.
import fs from "node:fs";
import path from "node:path";
import { CEILING, MARGIN_F } from "../../src/weather/rules.js";
import { signals, type SignalRow } from "./lib.js";

const [dir, first, last] = process.argv.slice(2) as [string, string, string];
const noFetch = process.argv.includes("--no-fetch");
const API = "https://api.elections.kalshi.com/trade-api/v2";
const UA = { "user-agent": "research-readonly/1.0", accept: "application/json" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastReq = 0, requests = 0, limited = 0;
async function get(url: string): Promise<any> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const wait = lastReq + 700 - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    requests++;
    let r: Response;
    try { r = await fetch(url, { headers: UA }); } catch { await sleep(5000); continue; }
    if (r.status === 429) { limited++; await sleep(6000); continue; }
    if (r.status >= 500) { await sleep(5000); continue; }
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }
  throw new Error(`${url}: gave up`);
}
interface T { id: string; ts: number; yes: number; count: number; taker: string }
async function tape(endpoint: string, ticker: string): Promise<T[]> {
  const out: T[] = [];
  let cursor = "";
  for (let page = 0; page < 300; page++) {
    const j = await get(`${API}/${endpoint}?ticker=${ticker}&limit=1000${cursor ? `&cursor=${cursor}` : ""}`);
    for (const t of j.trades ?? []) out.push({ id: t.trade_id, ts: Date.parse(t.created_time), yes: Number(t.yes_price_dollars), count: Number(t.count_fp), taker: t.taker_side });
    cursor = j.cursor ?? "";
    if (!cursor || !(j.trades ?? []).length) break;
  }
  return out;
}

const { rows } = signals(dir, MARGIN_F);
const lastDecided = new Map<string, SignalRow>();
for (const r of rows) {
  if (r.date < first || r.date > last || (r.result !== "yes" && r.result !== "no")) continue;
  const cur = lastDecided.get(r.event);
  if (!cur || r.sig.signalMs > cur.sig.signalMs || (r.sig.signalMs === cur.sig.signalMs && r.ticker > cur.ticker)) lastDecided.set(r.event, r);
}
fs.mkdirSync(path.join(dir, "tapes-full"), { recursive: true });
const out: any[] = [];
let failed = 0, histTrades = 0;
for (const r of lastDecided.values()) {
  const file = path.join(dir, "tapes-full", `${r.ticker}.json`);
  if (!fs.existsSync(file)) {
    if (noFetch) continue;
    try {
      const live = await tape("markets/trades", r.ticker);
      const hist = await tape("historical/trades", r.ticker);
      histTrades += hist.length;
      const seen = new Set<string>();
      const trades = [...live, ...hist].filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true))).sort((a, b) => a.ts - b.ts);
      fs.writeFileSync(file, JSON.stringify({ ticker: r.ticker, live: live.length, historical: hist.length, trades }));
    } catch (e) { failed++; console.log(r.ticker, "FAILED", String((e as Error).message ?? e)); continue; }
  }
  const trades = (JSON.parse(fs.readFileSync(file, "utf8")) as { trades: T[] }).trades;
  const price = (t: T) => (r.sig.side === "yes" ? t.yes : 1 - t.yes);
  const before = trades.filter((t) => t.ts < r.sig.signalMs);
  let k = before.length - 1;
  while (k >= 0 && price(before[k]!) >= CEILING - 1e-9) k--;
  // before[k] is the last trade below 95c before the signal; before[k + 1] the first of the unbroken run at 95c or more.
  const lastBelow = k >= 0 ? before[k]! : null;
  const firstAbove = k + 1 < before.length ? before[k + 1]! : null;
  const right = r.result === r.sig.side;
  out.push({
    ticker: r.ticker, date: r.date, side: r.sig.side, right, obs: new Date(r.sig.obsMs).toISOString(), obsLowF: r.sig.lowF, settled: r.value,
    tradesBeforeSignal: before.length,
    lastBelow95: lastBelow ? { at: new Date(lastBelow.ts).toISOString(), price: Math.round(price(lastBelow) * 100) / 100, minutesBeforeObservation: Math.round((r.sig.obsMs - lastBelow.ts) / 6000) / 10 } : null,
    firstOfRunAt95: firstAbove ? { at: new Date(firstAbove.ts).toISOString(), minutesBeforeObservation: Math.round((r.sig.obsMs - firstAbove.ts) / 6000) / 10 } : null,
  });
}
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : null; };
const withRun = out.filter((o) => o.firstOfRunAt95);
const lead = withRun.map((o) => o.firstOfRunAt95.minutesBeforeObservation as number);
const summary = {
  range: { first, last }, cityDays: lastDecided.size, scored: out.length, failed, requests, limited, historicalTrades: histTrades,
  noTradeBeforeSignal: out.filter((o) => o.tradesBeforeSignal === 0).length,
  stillBelow95AtSignal: out.filter((o) => o.tradesBeforeSignal > 0 && !o.firstOfRunAt95).length,
  at95BeforeTheObservationTime: lead.filter((m) => m > 0).length,
  at95OnlyAfterTheObservationTime: lead.filter((m) => m <= 0).length,
  leadMinutes: { median: q(lead, 0.5), p25: q(lead, 0.25), p75: q(lead, 0.75), p10: q(lead, 0.1), p90: q(lead, 0.9) },
  atLeast30MinEarly: lead.filter((m) => m >= 30).length, atLeast60MinEarly: lead.filter((m) => m >= 60).length,
  neverBelow95: out.filter((o) => o.tradesBeforeSignal > 0 && !o.lastBelow95).length,
};
fs.writeFileSync(path.join(dir, "lead.json"), JSON.stringify({ summary, markets: out }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const o of out.filter((x) => x.tradesBeforeSignal > 0 && !x.firstOfRunAt95).slice(0, 20)) console.log("below 95c at signal:", JSON.stringify(o));
