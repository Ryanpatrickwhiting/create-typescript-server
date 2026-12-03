/**
 * Kalshi vs Polymarket US "up or down" 15-minute crypto contracts, compared on the two venues' public TRADE TAPES
 * (read-only). These are the same contract on both venues: YES/Up if the simple average of the 60 CF Benchmarks
 * real-time index prices in the last minute before the window's end is at least the same average before its start,
 * rounded to 2 decimals (Kalshi KXBTC15M rules_primary: "... is at least the simple average ..."; Polymarket US:
 * "... greater than or equal to the price at ..."; both publish the same target price).
 *
 *   npx tsx scripts/updown-tape.ts data/pmus-tape/20261202-cpc.csv [--symbol btc] [--windows 12|all] [--bucket 1000]
 *       [--haircut 0.01] [--cache data/pmus-tape/kalshi-trades]
 *
 * Inputs: the Polymarket US tape rows kept by scripts/pmus-tape.mjs (execution time in ns, price, quantity; no
 * aggressor side) and Kalshi's public trade history (GET /markets/trades: time in microseconds, price, count and
 * taker side; a "yes" taker lifted the YES ask, a "no" taker hit the YES bid).
 *
 * Time is cut into buckets (--bucket ms). In a bucket where both venues traded:
 *   buy Kalshi / sell Polymarket US:  edge = min Polymarket US print - max Kalshi ask lifted - fees
 *   buy Polymarket US / sell Kalshi:  edge = min Kalshi bid hit - max Polymarket US print - fees
 * i.e. the worst prices printed on each side inside the bucket, so a positive edge means every print in the bucket
 * was on the far side. Size is the smaller of the two venues' volume in the bucket. Because the Polymarket US tape
 * does not say which side was the aggressor, a print may sit one spread away from the price a taker could get;
 * --haircut subtracts that allowance per contract. "Next bucket" figures price a signal seen in bucket b at the
 * worst prices of bucket b+1 (losses included): what a trader who needs one bucket to react would get.
 *
 * Trades that happened are evidence of prices that existed; they are not evidence that more size was available.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
const tape = args.find((a) => a.endsWith(".csv"));
if (!tape) throw new Error("usage: updown-tape.ts <tape.csv> [--symbol btc] [--windows 12|all] [--bucket 1000] [--haircut 0.01]");
const symbol = opt("symbol", "btc");
const bucketMs = Number(opt("bucket", "1000"));
const haircut = Number(opt("haircut", "0.01"));
const cacheDir = opt("cache", "data/pmus-tape/kalshi-trades");
mkdirSync(cacheDir, { recursive: true });
const SERIES: Record<string, { kalshi: string; slug: string }> = {
  btc: { kalshi: "KXBTC15M", slug: "cpc-btc-updown-15m-" }, eth: { kalshi: "KXETH15M", slug: "cpceth-eth-updown-15m-" },
  sol: { kalshi: "KXSOL15M", slug: "cpcsol-sol-updown-15m-" }, xrp: { kalshi: "KXXRP15M", slug: "cpcxrp-xrp-updown-15m-" },
};
const S = SERIES[symbol];
if (!S) throw new Error(`unknown symbol ${symbol}`);

// ---- Polymarket US tape -------------------------------------------------------------------------------------
type Print = [t: number, price: number, qty: number];
/** "2026-12-02T14:00:00.769232103-05:00" -> ms since epoch with the sub-millisecond part kept. */
function tapeMs(s: string): number {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?([+-]\d\d:\d\d|Z)$/.exec(s);
  if (!m) return NaN;
  return Date.parse(m[1] + m[3]) + (m[2] ? Number(`0.${m[2]}`) * 1000 : 0);
}
const pm = new Map<string, Print[]>();
{
  let rest = "";
  const NL = String.fromCharCode(10);
  const take = (l: string) => {
    const p = l.split(",");
    if (p.length !== 4 || !p[1].startsWith(S.slug)) return;
    const t = tapeMs(p[0]);
    if (!Number.isFinite(t)) return;
    if (!pm.has(p[1])) pm.set(p[1], []);
    pm.get(p[1])!.push([t, Number(p[2]), Number(p[3])]);
  };
  for await (const chunk of createReadStream(tape, { encoding: "utf8" })) {
    const parts = (rest + chunk).split(NL);
    rest = parts.pop()!;
    for (const l of parts) take(l);
  }
  take(rest);
}
const slugs = [...pm.keys()].sort();
const pick = opt("windows", "12");
const chosen = pick === "all" ? slugs : slugs.filter((_, i) => i % Math.max(1, Math.floor(slugs.length / Number(pick))) === 0).slice(0, Number(pick));
console.log(`${new Date().toISOString()} ${tape}: ${slugs.length} ${symbol.toUpperCase()} 15-minute windows on the Polymarket US tape; analysing ${chosen.length}; bucket ${bucketMs} ms; haircut ${haircut}`);

// ---- Kalshi trades ------------------------------------------------------------------------------------------
type KTrade = [t: number, yesPrice: number, count: number, takerYes: 0 | 1];
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** Kalshi names the market by its close time in US Eastern: KXBTC15M-26DEC021415-15 closes Dec 2 at 14:15 ET. */
function kalshiTicker(closeMs: number): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "2-digit", month: "numeric", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(closeMs)).map((x) => [x.type, x.value]));
  return `${S.kalshi}-${p.year}${MON[Number(p.month) - 1]}${p.day}${p.hour}${p.minute}-${p.minute}`;
}
const micro = (s: string) => {
  const m = /^(.*?)(?:\.(\d+))?Z$/.exec(s);
  return m ? Date.parse(m[1] + "Z") + (m[2] ? Number(`0.${m[2]}`) * 1000 : 0) : NaN;
};
async function kalshiTrades(ticker: string): Promise<{ trades: KTrade[]; market: Record<string, any> } | null> {
  const file = join(cacheDir, `${ticker}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  let market: Record<string, any>;
  try {
    market = (await paced<{ market: Record<string, any> }>(`${KALSHI_BASE}/markets/${ticker}`)).market;
  } catch (e) {
    console.log(`  ! ${ticker}: ${(e as Error).message.slice(0, 80)}`);
    return null;
  }
  const trades: KTrade[] = [];
  let cursor = "";
  for (let page = 0; page < 400; page++) {
    const r = await paced<{ trades?: Record<string, any>[]; cursor?: string }>(`${KALSHI_BASE}/markets/trades?ticker=${ticker}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    for (const t of r.trades ?? []) trades.push([micro(String(t.created_time)), Number(t.yes_price_dollars), Number(t.count_fp), t.taker_side === "yes" ? 1 : 0]);
    cursor = r.cursor ?? "";
    if (!cursor || !(r.trades ?? []).length) break;
  }
  trades.sort((a, b) => a[0] - b[0]);
  const out = { trades, market: { ticker, open_time: market.open_time, close_time: market.close_time, floor_strike: market.floor_strike, result: market.result, volume_fp: market.volume_fp, strike_type: market.strike_type } };
  writeFileSync(file, JSON.stringify(out));
  return out;
}

// ---- comparison ---------------------------------------------------------------------------------------------
const kFee = (p: number) => 0.07 * p * (1 - p);
const SCEN: Record<string, number> = { api: 0.0695, "api-rebate": 0.0695 * 0.3 };
interface Bucket { pMin: number; pMax: number; pVol: number; pNot: number; aMin: number; aMax: number; aVol: number; bMin: number; bMax: number; bVol: number; kVol: number; kNot: number }
const blank = (): Bucket => ({ pMin: 2, pMax: -1, pVol: 0, pNot: 0, aMin: 2, aMax: -1, aVol: 0, bMin: 2, bMax: -1, bVol: 0, kVol: 0, kNot: 0 });
/** Edge and size of both directions in one bucket (0 size if a side did not trade). */
function edges(b: Bucket, coef: number): { e1: number; v1: number; e2: number; v2: number } {
  const pFee = (p: number) => coef * p * (1 - p);
  // 1: buy YES on Kalshi at the highest ask lifted, sell YES on Polymarket US at its lowest print.
  const e1 = b.aVol > 0 && b.pVol > 0 ? b.pMin - b.aMax - kFee(b.aMax) - pFee(b.pMin) - haircut : -1;
  // 2: buy YES on Polymarket US at its highest print, sell YES on Kalshi at the lowest bid hit.
  const e2 = b.bVol > 0 && b.pVol > 0 ? b.bMin - b.pMax - kFee(b.bMin) - pFee(b.pMax) - haircut : -1;
  return { e1, v1: Math.min(b.aVol, b.pVol), e2, v2: Math.min(b.bVol, b.pVol) };
}

const tot: Record<string, { sec: number; usd: number; vol: number; next: number; nextN: number; big: number }> = {};
for (const s of Object.keys(SCEN)) tot[s] = { sec: 0, usd: 0, vol: 0, next: 0, nextN: 0, big: 0 };
const gaps: number[] = [];
const gapsLastMin: number[] = [];
const byPhase: Record<string, { usd: number; sec: number }> = { "last 60 s": { usd: 0, sec: 0 }, "1-5 min left": { usd: 0, sec: 0 }, "5-15 min left": { usd: 0, sec: 0 } };
const examples: { usd: number; line: string }[] = [];
let bothBuckets = 0, pmVol = 0, kVolTotal = 0, pmNot = 0, windows = 0;
const lagStats = [-3, -2, -1, 0, 1, 2, 3].map((lag) => ({ lag, n: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0 }));
for (const slug of chosen) {
  const m = /(\d{4})-(\d\d)-(\d\d)-(\d\d)(\d\d)z$/.exec(slug);
  if (!m) continue;
  const start = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const close = start + 15 * 60_000;
  const ticker = kalshiTicker(close);
  const k = await kalshiTrades(ticker);
  if (!k) continue;
  if (Date.parse(k.market.close_time) !== close) {
    console.log(`  ! ${ticker} closes ${k.market.close_time}, expected ${new Date(close).toISOString()}; skipped`);
    continue;
  }
  windows++;
  const buckets = new Map<number, Bucket>();
  const at = (t: number) => {
    const i = Math.floor((t - start) / bucketMs);
    if (!buckets.has(i)) buckets.set(i, blank());
    return buckets.get(i)!;
  };
  for (const [t, p, q] of pm.get(slug)!) {
    if (t < start || t >= close) continue;
    const b = at(t);
    b.pMin = Math.min(b.pMin, p); b.pMax = Math.max(b.pMax, p); b.pVol += q; b.pNot += p * q;
    pmVol += q; pmNot += p * q;
  }
  for (const [t, p, c, yes] of k.trades) {
    if (t < start || t >= close) continue;
    const b = at(t);
    b.kVol += c; b.kNot += p * c; kVolTotal += c;
    if (yes) { b.aMin = Math.min(b.aMin, p); b.aMax = Math.max(b.aMax, p); b.aVol += c; }
    else { b.bMin = Math.min(b.bMin, p); b.bMax = Math.max(b.bMax, p); b.bVol += c; }
  }
  // Lead-lag: volume-weighted trade price per bucket on each venue (carried forward through empty buckets), then the
  // correlation of Polymarket US's change in bucket t with Kalshi's change in bucket t - L.
  {
    const nB = Math.ceil((15 * 60_000) / bucketMs);
    const pS = new Float64Array(nB).fill(NaN), kS = new Float64Array(nB).fill(NaN);
    for (const [i, b] of buckets) {
      if (i < 0 || i >= nB) continue;
      if (b.pVol > 0) pS[i] = b.pNot / b.pVol;
      if (b.kVol > 0) kS[i] = b.kNot / b.kVol;
    }
    for (let i = 1; i < nB; i++) { if (Number.isNaN(pS[i])) pS[i] = pS[i - 1]; if (Number.isNaN(kS[i])) kS[i] = kS[i - 1]; }
    for (const c of lagStats) {
      for (let t = 1; t < nB; t++) {
        const u = t - c.lag;
        if (u < 1 || u >= nB) continue;
        const x = pS[t] - pS[t - 1], y = kS[u] - kS[u - 1];
        if (Number.isNaN(x) || Number.isNaN(y)) continue;
        c.n++; c.sx += x; c.sy += y; c.sxx += x * x; c.syy += y * y; c.sxy += x * y;
      }
    }
  }
  let wUsd = 0;
  for (const [i, b] of buckets) {
    if (!(b.pVol > 0 && b.kVol > 0)) continue;
    bothBuckets++;
    const left = (close - (start + i * bucketMs)) / 1000;
    const gap = b.pNot / b.pVol - b.kNot / b.kVol;
    gaps.push(gap);
    if (left <= 60) gapsLastMin.push(gap);
    for (const [name, coef] of Object.entries(SCEN)) {
      const e = edges(b, coef);
      const best = e.e1 * e.v1 >= e.e2 * e.v2 ? { e: e.e1, v: e.v1, d: 1 } : { e: e.e2, v: e.v2, d: 2 };
      if (!(best.e > 0 && best.v > 0)) continue;
      const usd = best.e * best.v;
      tot[name].sec++; tot[name].usd += usd; tot[name].vol += best.v;
      if (usd >= 20) tot[name].big++;
      // What the same direction is worth one bucket later, at that bucket's worst prices (may be negative).
      const nb = buckets.get(i + 1);
      if (nb) {
        const ne = edges(nb, coef);
        const n = best.d === 1 ? { e: ne.e1, v: ne.v1 } : { e: ne.e2, v: ne.v2 };
        if (n.v > 0) { tot[name].next += n.e * Math.min(n.v, best.v); tot[name].nextN++; }
      }
      if (name === "api") {
        wUsd += usd;
        const phase = left <= 60 ? "last 60 s" : left <= 300 ? "1-5 min left" : "5-15 min left";
        byPhase[phase].usd += usd; byPhase[phase].sec++;
        examples.push({ usd, line: `${new Date(start + i * bucketMs).toISOString().slice(0, 23)} ${ticker} ${left.toFixed(0).padStart(3)} s left | ${best.d === 1 ? "buy Kalshi, sell Polymarket US" : "buy Polymarket US, sell Kalshi"} | ` +
          `Polymarket US prints ${b.pMin}-${b.pMax} x${b.pVol.toFixed(0)} | Kalshi asks lifted ${b.aVol > 0 ? `${b.aMin}-${b.aMax} x${b.aVol.toFixed(0)}` : "-"}, bids hit ${b.bVol > 0 ? `${b.bMin}-${b.bMax} x${b.bVol.toFixed(0)}` : "-"} | edge ${best.e.toFixed(4)} x ${best.v.toFixed(0)} = $${usd.toFixed(2)}` });
      }
    }
  }
  console.log(`  ${ticker} target ${k.market.floor_strike} result ${k.market.result}: Kalshi ${k.trades.length} trades ${Number(k.market.volume_fp).toFixed(0)} contracts; Polymarket US ${pm.get(slug)!.length} executions; crossed (api fee) $${wUsd.toFixed(2)}`);
}

const q = (a: number[], p: number) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : NaN);
const abs = gaps.map(Math.abs), absL = gapsLastMin.map(Math.abs);
console.log(`\nwindows compared ${windows}; Polymarket US volume ${pmVol.toFixed(0)} contracts ($${pmNot.toFixed(0)} notional); Kalshi volume ${kVolTotal.toFixed(0)} contracts; buckets where both venues traded ${bothBuckets}`);
console.log(`gap between the two venues' volume-weighted trade prices per bucket (Polymarket US minus Kalshi): median ${q(gaps, 0.5).toFixed(4)}, |gap| median ${q(abs, 0.5).toFixed(4)}, p90 ${q(abs, 0.9).toFixed(4)}, p99 ${q(abs, 0.99).toFixed(4)}, max ${Math.max(...abs).toFixed(4)}`);
console.log(`  last 60 s of a window: |gap| median ${q(absL, 0.5).toFixed(4)}, p90 ${q(absL, 0.9).toFixed(4)}, p99 ${q(absL, 0.99).toFixed(4)} (${absL.length} buckets)`);
for (const [name, t] of Object.entries(tot))
  console.log(`${name}: buckets with every print crossed after fees and the ${haircut} haircut: ${t.sec} (${((t.sec / bothBuckets) * 100).toFixed(2)}%), $${t.usd.toFixed(2)} on ${t.vol.toFixed(0)} contracts, ${t.big} buckets >= $20; ` +
    `same direction one bucket later at that bucket's worst prices: $${t.next.toFixed(2)} over ${t.nextN} buckets`);
console.log("api fee, by time left in the window: " + Object.entries(byPhase).map(([p, v]) => `${p}: $${v.usd.toFixed(2)} in ${v.sec} buckets`).join("; "));
console.log(`lead-lag, correlation of Polymarket US's price change in a bucket with Kalshi's change L buckets earlier (L > 0: Kalshi moved first; L < 0: Polymarket US moved first): ` +
  lagStats.map((c) => {
    const cov = c.sxy - (c.sx * c.sy) / c.n, vx = c.sxx - (c.sx * c.sx) / c.n, vy = c.syy - (c.sy * c.sy) / c.n;
    return `L=${c.lag} ${(cov / Math.sqrt(vx * vy)).toFixed(3)}`;
  }).join(", "));
console.log("\nlargest crossed buckets (api fee):");
for (const e of examples.sort((a, b) => b.usd - a.usd).slice(0, 12)) console.log("  " + e.line);
