/**
 * Calibration of Kalshi's 15-minute crypto "up or down" contracts (read-only): does a price of p win p of the time?
 *
 *   npx tsx scripts/updown-calibration.ts [--series KXBTC15M] [--days 30] [--out data/kalshi-15m]
 *
 * For every settled market of the series in the last --days days it reads the public 1-minute candlesticks (YES bid
 * and ask at the end of each minute) and the settled result. At the end of minute m (1..14) a taker could buy YES at
 * the ask or NO at 1 - bid; each is one observation "bought a side at price p with 15 - m minutes left". The table
 * gives, per price band and time left, the share that won and the average profit per contract after Kalshi's taker
 * fee 0.07 p (1 - p). Standard errors are clustered by market (one market gives up to 28 correlated observations).
 * The sample is also split into an earlier and a later half by close time: a band only counts as a finding if it has
 * the same sign in both halves, because with this many bands some will look good by chance.
 *
 * Quotes are end-of-minute top-of-book prices; the candles carry no size, so this says nothing about how much could
 * be bought. Markets and candles are cached in <out>/<series>.jsonl (one line per market).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fetchJson } from "../src/lib/http.js";
import { KALSHI_BASE } from "../src/venues/kalshi.js";

/** Kalshi's public API answers HTTP 429 when read too fast (the collector shares this address): pace and back off. */
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function paced<T>(url: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await pause(120);
    try {
      return await fetchJson<T>(url, { retries: 1 });
    } catch (e) {
      if (attempt >= 12 || !String((e as Error).message).includes("429")) throw e;
      await pause(4000 + attempt * 2000);
    }
  }
}

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const series = opt("series", "KXBTC15M");
const days = Number(opt("days", "30"));
const outDir = opt("out", "data/kalshi-15m");
mkdirSync(outDir, { recursive: true });
const file = join(outDir, `${series}.jsonl`);

interface Row { ticker: string; open: number; close: number; result: string; strike: number | null; settle: number | null; volume: number; candles: [end: number, bid: number, ask: number][] }
const rows = new Map<string, Row>();
if (existsSync(file)) for (const l of readFileSync(file, "utf8").split(String.fromCharCode(10))) if (l) { const r = JSON.parse(l) as Row; rows.set(r.ticker, r); }

const now = Math.floor(Date.now() / 1000);
const minClose = now - days * 86400;
let cursor = "", listed = 0, fetched = 0, failed = 0;
for (let page = 0; page < 200; page++) {
  const r = await paced<{ markets?: Record<string, any>[]; cursor?: string }>(
    `${KALSHI_BASE}/markets?series_ticker=${series}&status=settled&min_close_ts=${minClose}&max_close_ts=${now}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
  for (const m of r.markets ?? []) {
    listed++;
    if (rows.has(m.ticker) || (m.result !== "yes" && m.result !== "no")) continue;
    const open = Date.parse(m.open_time) / 1000, close = Date.parse(m.close_time) / 1000;
    try {
      const c = await paced<{ candlesticks?: Record<string, any>[] }>(`${KALSHI_BASE}/series/${series}/markets/${m.ticker}/candlesticks?start_ts=${open}&end_ts=${close}&period_interval=1`);
      const row: Row = {
        ticker: m.ticker, open, close, result: m.result, strike: m.floor_strike ?? null, settle: m.expiration_value ? Number(m.expiration_value) : null, volume: Number(m.volume_fp ?? 0),
        candles: (c.candlesticks ?? []).map((k) => [k.end_period_ts, Number(k.yes_bid?.close_dollars), Number(k.yes_ask?.close_dollars)]),
      };
      rows.set(row.ticker, row);
      appendFileSync(file, JSON.stringify(row) + String.fromCharCode(10));
      fetched++;
    } catch (e) {
      failed++;
      if (failed <= 5) console.log(`  ! ${m.ticker}: ${(e as Error).message.slice(0, 80)}`);
    }
  }
  cursor = r.cursor ?? "";
  if (!cursor || !(r.markets ?? []).length) break;
}

const use = [...rows.values()].filter((r) => r.close >= minClose && r.close - r.open === 900).sort((a, b) => a.close - b.close);
console.log(`${new Date().toISOString()} ${series}: ${listed} settled markets listed for the last ${days} days, ${fetched} newly fetched, ${failed} failed; ${use.length} 15-minute markets in the sample ` +
  `(${new Date(use[0].close * 1000).toISOString().slice(0, 16)} to ${new Date(use[use.length - 1].close * 1000).toISOString().slice(0, 16)}); YES won ${(use.filter((r) => r.result === "yes").length / use.length * 100).toFixed(1)}%`);

const BANDS = [0.01, 0.05, 0.15, 0.3, 0.45, 0.55, 0.7, 0.85, 0.95, 0.995];
const PHASES: [string, number, number][] = [["10-14 min left", 10, 14], ["5-9 min left", 5, 9], ["2-4 min left", 2, 4], ["1 min left", 1, 1]];
const fee = (p: number) => 0.07 * p * (1 - p);
interface Cell { n: number; wins: number; cost: number; net: number; perMarket: Map<string, [n: number, net: number]> }
const cells = new Map<string, Cell>();
const add = (key: string, ticker: string, p: number, won: boolean) => {
  if (!cells.has(key)) cells.set(key, { n: 0, wins: 0, cost: 0, net: 0, perMarket: new Map() });
  const c = cells.get(key)!;
  const net = (won ? 1 : 0) - p - fee(p);
  c.n++; c.wins += won ? 1 : 0; c.cost += p; c.net += net;
  const m = c.perMarket.get(ticker) ?? [0, 0];
  m[0]++; m[1] += net;
  c.perMarket.set(ticker, m);
};
const half = use[Math.floor(use.length / 2)].close;
let obs = 0, crossedOrEmpty = 0;
for (const r of use) {
  for (const [end, bid, ask] of r.candles) {
    const left = Math.round((r.close - end) / 60);
    if (left < 1 || left > 14) continue;
    const phase = PHASES.find(([, lo, hi]) => left >= lo && left <= hi)![0];
    if (!(bid > 0 && ask < 1 && ask > bid)) { crossedOrEmpty++; continue; }
    for (const [p, won] of [[ask, r.result === "yes"], [1 - bid, r.result === "no"]] as [number, boolean][]) {
      const bi = BANDS.findIndex((b, i) => p >= b && p < (BANDS[i + 1] ?? 1));
      if (bi < 0 || bi === BANDS.length - 1) continue;
      const band = `${BANDS[bi].toFixed(2)}-${BANDS[bi + 1].toFixed(BANDS[bi + 1] === 0.995 ? 3 : 2)}`;
      obs++;
      for (const part of ["all", r.close < half ? "early" : "late"]) add(`${part}|${phase}|${band}`, r.ticker, p, won);
      add(`side|${p === ask ? "YES" : "NO"}|${band}`, r.ticker, p, won);
    }
  }
}
console.log(`${obs} observations (a side bought at the end of a minute); ${crossedOrEmpty} minute-ends skipped for an empty or one-sided book`);
const stat = (c: Cell | undefined) => {
  if (!c || c.n < 30) return null;
  const mean = c.net / c.n;
  let ss = 0;
  for (const [n, net] of c.perMarket.values()) ss += (net - mean * n) ** 2;
  const se = Math.sqrt(ss) / c.n;
  // Wilson 95% lower bound of the win rate, counting each market once (observations of one market share an outcome).
  // The clustered s.e. is zero when every observation won, so a band needs this bound above break-even to count.
  const k = c.perMarket.size, w = c.wins / c.n, z = 1.96;
  const lower = (w + (z * z) / (2 * k) - z * Math.sqrt((w * (1 - w)) / k + (z * z) / (4 * k * k))) / (1 + (z * z) / k);
  return { n: c.n, markets: k, price: c.cost / c.n, win: w, mean, se, t: mean / se, lower, breakEven: w - mean };
};
console.log("\nprice band    | time left      |     n | mkts | avg price |  won  | net per contract after fee (clustered s.e.) |   t   | early half | late half");
const findings: string[] = [];
for (const [phase] of PHASES) {
  for (let i = 0; i < BANDS.length - 1; i++) {
    const band = `${BANDS[i].toFixed(2)}-${BANDS[i + 1].toFixed(BANDS[i + 1] === 0.995 ? 3 : 2)}`;
    const a = stat(cells.get(`all|${phase}|${band}`)), e = stat(cells.get(`early|${phase}|${band}`)), l = stat(cells.get(`late|${phase}|${band}`));
    if (!a) continue;
    const h = (s: ReturnType<typeof stat>) => (s ? `${s.mean >= 0 ? "+" : ""}${(s.mean * 100).toFixed(2)}c (t ${s.t.toFixed(1)})` : "n<30");
    console.log(`${band.padEnd(13)} | ${phase.padEnd(14)} | ${String(a.n).padStart(5)} | ${String(a.markets).padStart(4)} |   ${a.price.toFixed(3)}   | ${(a.win * 100).toFixed(1).padStart(5)}% | ${(a.mean >= 0 ? "+" : "") + (a.mean * 100).toFixed(2)}c (${(a.se * 100).toFixed(2)}c)`.padEnd(104) +
      ` | ${a.t.toFixed(1).padStart(5)} | ${h(e).padEnd(16)} | ${h(l)}`);
    if (a.mean > 0 && a.lower > a.breakEven && e && l && e.mean > 0 && l.mean > 0) findings.push(`${band} with ${phase}: +${(a.mean * 100).toFixed(2)}c per contract (t ${a.t.toFixed(1)}; early ${h(e)}, late ${h(l)}; ${a.n} observations in ${a.markets} markets)`);
  }
}
console.log(`\nbands where the 95% lower bound of the win rate (one count per market) is above break-even AND the net result is positive in both halves: ${findings.length}`);
for (const f of findings) console.log("  " + f);

console.log("\nby side bought, all times pooled (is 'Up' priced differently from 'Down'?):");
for (let i = 0; i < BANDS.length - 1; i++) {
  const band = `${BANDS[i].toFixed(2)}-${BANDS[i + 1].toFixed(BANDS[i + 1] === 0.995 ? 3 : 2)}`;
  const y = stat(cells.get(`side|YES|${band}`)), n = stat(cells.get(`side|NO|${band}`));
  const h = (x: ReturnType<typeof stat>) => (x ? `${String(x.n).padStart(5)} obs, won ${(x.win * 100).toFixed(1)}% at avg ${x.price.toFixed(3)}, net ${x.mean >= 0 ? "+" : ""}${(x.mean * 100).toFixed(2)}c (s.e. ${(x.se * 100).toFixed(2)}c)` : "n<30");
  console.log(`  ${band.padEnd(11)} YES: ${h(y)} | NO: ${h(n)}`);
}
