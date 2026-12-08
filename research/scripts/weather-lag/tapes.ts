// Read-only: download the public trade tape of every sample market that has a signal at the loosest margin (0°F),
// from one hour before the deciding observation to the end of the tape.
// Usage: node --import tsx scripts/weather-lag/tapes.ts <data dir> [--dry] [--historical all|first-week|none]
// Reads both /markets/trades and /historical/trades and removes duplicates by trade_id. Requests are at least
// 700 ms apart with a 6 s pause on HTTP 429. One file per market under <data dir>/tapes/, reused on a re-run.
import fs from "node:fs";
import path from "node:path";
import { signals } from "./lib.js";

const args = process.argv.slice(2);
const dir = args[0]!;
const dry = args.includes("--dry");
const histMode = args.includes("--historical") ? args[args.indexOf("--historical") + 1]! : "all";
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
async function tape(endpoint: string, ticker: string, minTs: number): Promise<T[]> {
  const out: T[] = [];
  let cursor = "";
  for (let page = 0; page < 200; page++) {
    const j = await get(`${API}/${endpoint}?ticker=${ticker}&limit=1000&min_ts=${minTs}${cursor ? `&cursor=${cursor}` : ""}`);
    for (const t of j.trades ?? []) {
      const yes = t.yes_price_dollars !== undefined ? Number(t.yes_price_dollars) : Number(t.yes_price) / 100;
      const count = t.count_fp !== undefined ? Number(t.count_fp) : Number(t.count);
      out.push({ id: t.trade_id, ts: Date.parse(t.created_time), yes, count, taker: t.taker_side });
    }
    cursor = j.cursor ?? "";
    if (!cursor || !(j.trades ?? []).length) break;
  }
  return out;
}

const { rows, skipped } = signals(dir, 0);
const firstWeekEnd = "2026-10-31";
console.log("markets with a signal at margin 0:", rows.length, "| events skipped:", skipped.length, "| historical mode:", histMode);
if (dry) process.exit(0);
fs.mkdirSync(path.join(dir, "tapes"), { recursive: true });
const progress = path.join(dir, "..", "..", "create-typescript-server", ".holding", "weather-lag-progress.log");
let done = 0, fetched = 0, failed = 0, histTrades = 0, histAsked = 0;
for (const r of rows) {
  done++;
  const file = path.join(dir, "tapes", `${r.ticker}.json`);
  if (fs.existsSync(file)) continue;
  const minTs = Math.floor((r.sig.obsMs - 3_600_000) / 1000);
  try {
    const live = await tape("markets/trades", r.ticker, minTs);
    const askHist = histMode === "all" || (histMode === "first-week" && r.date <= firstWeekEnd);
    const hist = askHist ? await tape("historical/trades", r.ticker, minTs) : [];
    if (askHist) { histAsked++; histTrades += hist.length; }
    const seen = new Set<string>();
    const trades = [...live, ...hist].filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true))).sort((a, b) => a.ts - b.ts);
    fs.writeFileSync(file, JSON.stringify({ ticker: r.ticker, minTs, live: live.length, historical: askHist ? hist.length : null, trades }));
    fetched++;
  } catch (e) {
    failed++;
    console.log(r.ticker, "FAILED", String((e as Error).message ?? e));
  }
  if (done % 100 === 0) {
    const line = `${new Date().toISOString().slice(11, 19)} step3c-tapes ${done}/${rows.length} markets, requests ${requests}, rate-limited ${limited}, failed ${failed}`;
    console.log(line);
    try { fs.appendFileSync(progress, line + "\n"); } catch { /* the log is a convenience */ }
  }
}
console.log(JSON.stringify({ markets: rows.length, fetched, failed, requests, limited, histAsked, histTrades }));
