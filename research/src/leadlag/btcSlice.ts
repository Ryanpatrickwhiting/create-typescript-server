/**
 * BTC slice: do prediction-market BTC price contracts move before Coinbase BTC-USD spot, or after?
 * And how stale are they (what fraction of a 1-minute spot move is reflected in the contract by t+h)?
 *
 * Signals (each a market-implied BTC price, built from a strike ladder of "BTC above K at time T" binaries):
 *  - kalshi-daily : Kalshi KXBTCD 5pm-ET ladders ($250 strikes, open 25h before the fixing; Friday ladders open a
 *                   week before). Continuous series = the nearest-expiry 5pm ladder that is >= 1h from expiry, i.e.
 *                   ladder D is used on [T_D - 25h, T_D - 1h). Ladder D+1 opens exactly at T_D - 1h, so coverage is
 *                   continuous. Settles on the 60s simple average of CF Benchmarks BRTI before 5pm ET.
 *  - kalshi-hourly: Kalshi KXBTCD hourly ladders ($100 strikes, open 1h before the fixing), sampled (every Nth
 *                   UTC hour, 5pm ET excluded because that is the daily ladder). Used on [T - 55m, T - 1m]: the
 *                   first 5 minutes (book formation) and the final 60s averaging window are excluded.
 *  - poly-noon    : Polymarket "Bitcoin above ___ on <date>?" ladders ($2000 strikes, 11 of them), settling on the
 *                   Binance BTC/USDT 1-minute close at 12:00 ET. Same roll rule as kalshi-daily (ladder used on
 *                   [T - 25h, T - 1h)). Different underlying (USDT pair on one venue) and fixing time from Kalshi, so
 *                   it is compared with spot, not with Kalshi's level. Polymarket history is the displayed price
 *                   (mid when the spread is <= 10c, else last trade), one sample per minute, no bid/ask.
 *
 * Implied price per minute (as-of, no look-ahead): for each strike, Kalshi mid = (yes bid + yes ask)/2 from the
 * latest 1-minute candle at or before the grid time, only when both sides are quoted (bid > 0, ask < 1); a one-sided
 * latest quote makes the strike MISSING (it is not forward-filled from an older two-sided quote). Strike
 * probabilities are made monotone (non-increasing in K) by isotonic regression (PAVA), then
 *   median  = strike where P(above) crosses 0.5, linearly interpolated between the bracketing strikes (bracket wider
 *             than 2 strike spacings => missing);
 *   probit  = robustness variant: weighted fit of Phi^-1(P) = a + b K over strikes with P in [0.02, 0.98] (>= 2
 *             strikes, b < 0), centre = -a/b (the median of a normal fitted to the ladder).
 * Changes are computed WITHIN a ladder only: the step across a roll (ladder D -> D+1) is set to NaN, so no roll can
 * create a jump. Spot: Coinbase BTC-USD 1-minute close (bar end time), as-of with a 2-minute staleness cap.
 *
 * Tests (1-minute grid, log changes): cross-correlation -15..15 (Bartlett bands), Granger both ways at lags 1, 5, 15
 * with HAC Wald p-values, Holm across the whole family, chronological 2/3 / 1/3 split with out-of-sample incremental
 * R^2; incorporation regressions  ln M(t+h) - ln M(t-1) = a + beta_h r_spot(t) + e  for h = 0, 1, 5, 15, 30
 * (HAC with lag >= h+1), benchmarked against the same regression for spot itself.
 *
 *   npx tsx src/leadlag/btcSlice.ts [--days 30] [--hourly-every 3] [--no-fetch] [--json /path/out.json]
 *     → writes reports/btc-slice.md (the "Bottom line" section is written by hand after reading the results).
 *
 * Cached data: Kalshi quote candles in bars as "kalshiq:<ticker>" (interval 60; bid_close/ask_close are the yes
 * bid/ask closes and NULL when a side is absent; close = mid when two-sided, else the trade close / previous trade),
 * Polymarket as "polymarket:<tokenId>" (interval 60), spot as "coinbase:BTC-USD" (interval 60).
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { getDb, loadBars, upsertBars, DATA_DIR } from "../lib/db.js";
import { fetchJson } from "../lib/http.js";
import { KALSHI_BASE, listSettledEvents, getEventMarkets, type KalshiEvent } from "../venues/kalshi.js";
import { getEventBySlug, getPriceHistory } from "../venues/polymarket.js";
import { getCoinbaseCandles } from "../sources/coinbase.js";
import { alignAsOf } from "../stats/align.js";
import { granger } from "../stats/granger.js";
import { crossCorrelation, leadLagRatio } from "../stats/xcorr.js";
import { holm } from "../stats/multiple.js";
import { ols, neweyWestAutoLag } from "../stats/ols.js";
import { normInv } from "../stats/dist.js";
import type { Bar, Point } from "../types.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const REPORT_DIR = path.resolve(DATA_DIR, "../reports");
const SERIES = "KXBTCD";
const SPOT_ID = "coinbase:BTC-USD";

function arg(name: string, d: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : d;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const err = (s: string) => process.stderr.write(s + "\n");
const iso = (t: number) => new Date(t).toISOString().slice(0, 16).replace("T", " ");

const etFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
function etParts(ts: number): { y: number; mo: number; d: number; h: number; mi: number } {
  const p = Object.fromEntries(etFmt.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute };
}

// ---------------------------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------------------------

interface Strike {
  K: number;
  sid: string; // DB series id
}
interface Ladder {
  signal: "kalshi-daily" | "kalshi-hourly" | "poly-noon";
  id: string;
  expiry: number;
  segStart: number; // inclusive
  segEnd: number; // exclusive
  spacing: number;
  strikes: Strike[];
}

const num = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
};
type Ohlc = Record<string, string | null | undefined> | undefined;
const cf = (o: Ohlc, k: string) => (o ? (num(o[`${k}_dollars`]) ?? num(o[k])) : undefined);

/**
 * Kalshi 1-minute candles keeping EVERY candle's yes bid/ask close (src/venues/kalshi.ts#getCandles drops
 * one-sided no-trade candles, which would let an old two-sided mid be forward-filled past a one-sided quote).
 */
async function fetchKalshiQuotes(ticker: string, startMs: number, endMs: number): Promise<Bar[]> {
  const chunkS = 60 * 4999;
  const liveUrl = `${KALSHI_BASE}/series/${SERIES}/markets/${encodeURIComponent(ticker)}/candlesticks`;
  const histUrl = `${KALSHI_BASE}/historical/markets/${encodeURIComponent(ticker)}/candlesticks`;
  let useHist = false;
  const out = new Map<number, Bar>();
  for (let s = Math.floor(startMs / 1000); s < Math.ceil(endMs / 1000); s += chunkS) {
    const e = Math.min(Math.ceil(endMs / 1000), s + chunkS);
    const q = `?start_ts=${s}&end_ts=${e}&period_interval=1`;
    let cs: Record<string, unknown>[] | undefined;
    if (!useHist) {
      try {
        cs = (await fetchJson<{ candlesticks: Record<string, unknown>[] | null }>(liveUrl + q)).candlesticks ?? [];
      } catch (x) {
        if (!(x instanceof Error && /HTTP 404/.test(x.message))) throw x;
        useHist = true;
      }
    }
    if (useHist) cs = (await fetchJson<{ candlesticks: Record<string, unknown>[] | null }>(histUrl + q)).candlesticks ?? [];
    for (const c of cs ?? []) {
      const ts = Number(c.end_period_ts) * 1000;
      const bid = cf(c.yes_bid as Ohlc, "close");
      const ask = cf(c.yes_ask as Ohlc, "close");
      const trade = cf(c.price as Ohlc, "close") ?? cf(c.price as Ohlc, "previous");
      const two = bid !== undefined && ask !== undefined && bid > 0 && ask < 1 && ask >= bid;
      const close = two ? (bid! + ask!) / 2 : (trade ?? bid ?? ask);
      if (close === undefined || !Number.isFinite(ts)) continue;
      const b: Bar = { ts, close };
      if (bid !== undefined) b.bidClose = bid;
      if (ask !== undefined) b.askClose = ask;
      const v = num(c.volume_fp) ?? num(c.volume);
      if (v !== undefined) b.volume = v;
      out.set(ts, b);
    }
  }
  return [...out.values()].sort((a, b) => a.ts - b.ts);
}

/** Spot 1-minute bars over [a, b], fetched only if the DB is missing > 1% of the minutes. */
async function ensureSpot(a: number, b: number, fetch: boolean): Promise<Bar[]> {
  let bars = loadBars(SPOT_ID, 60, a, b);
  const expected = (b - a) / MIN;
  if (fetch && bars.length < 0.99 * expected) {
    err(`coinbase: have ${bars.length}/${expected} minutes, fetching ${iso(a)} .. ${iso(b)}`);
    upsertBars(SPOT_ID, 60, await getCoinbaseCandles("BTC-USD", 60, a, b));
    bars = loadBars(SPOT_ID, 60, a, b);
  }
  return bars;
}

function spotRange(spot: Bar[], a: number, b: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const x of spot) if (x.ts >= a && x.ts <= b) { lo = Math.min(lo, x.low ?? x.close); hi = Math.max(hi, x.high ?? x.close); }
  return [lo, hi];
}

const fetchStats = { kalshiMarkets: 0, kalshiFetched: 0, kalshiCandles: 0, polyTokens: 0, polyFetched: 0, polyPoints: 0 };

/** Kalshi ladders (daily 5pm ET, plus sampled hourly ones) whose fixing lies in (from, to]. */
async function kalshiLadders(from: number, to: number, hourlyEvery: number, spot: Bar[], fetch: boolean): Promise<Ladder[]> {
  const events: KalshiEvent[] = (await listSettledEvents(SERIES)).filter((e) => e.strikeDate !== undefined && e.strikeDate > from && e.strikeDate <= to);
  const ladders: Ladder[] = [];
  for (const e of events.sort((a, b) => a.strikeDate! - b.strikeDate!)) {
    const T = e.strikeDate!;
    const et = etParts(T);
    if (et.mi !== 0) continue;
    const daily = et.h === 17;
    if (!daily && !(hourlyEvery > 0 && new Date(T).getUTCHours() % hourlyEvery === 0)) continue;
    const segStart = daily ? T - 25 * HOUR : T - 55 * MIN;
    const segEnd = daily ? T - HOUR : T; // hourly: grid points up to T - 1m inclusive
    const [lo, hi] = spotRange(spot, segStart, segEnd);
    if (!Number.isFinite(lo)) continue;
    const band = daily ? 0.04 : 0.01;
    const markets = (await getEventMarkets(e.eventTicker)).filter((m) => m.raw.strike_type === "greater" && num(m.raw.floor_strike) !== undefined);
    const strikesAll = [...new Set(markets.map((m) => num(m.raw.floor_strike)!))].sort((a, b) => a - b);
    const diffs = strikesAll.slice(1).map((k, i) => +(k - strikesAll[i]).toFixed(2)).filter((d) => d > 0).sort((a, b) => a - b);
    const spacing = diffs[0] ?? NaN;
    const strikes: Strike[] = [];
    for (const m of markets) {
      const K = num(m.raw.floor_strike)!;
      if (K < lo * (1 - band) || K > hi * (1 + band)) continue;
      if (m.openTime !== undefined && m.openTime >= segEnd) continue;
      const sid = `kalshiq:${m.ticker}`;
      const fStart = Math.max(m.openTime ?? segStart - 6 * HOUR, daily ? segStart - 6 * HOUR : segStart - 10 * MIN);
      const fEnd = segEnd;
      fetchStats.kalshiMarkets++;
      if (fetch && loadBars(sid, 60, fStart, fEnd).length === 0) {
        const bars = await fetchKalshiQuotes(m.ticker, fStart, fEnd);
        upsertBars(sid, 60, bars);
        fetchStats.kalshiFetched++;
        fetchStats.kalshiCandles += bars.length;
      }
      strikes.push({ K, sid });
    }
    strikes.sort((a, b) => a.K - b.K);
    ladders.push({ signal: daily ? "kalshi-daily" : "kalshi-hourly", id: e.eventTicker, expiry: T, segStart, segEnd, spacing, strikes });
    err(`${e.eventTicker}: ${strikes.length}/${markets.length} strikes (spacing ${spacing}); fetched so far ${fetchStats.kalshiFetched} markets`);
  }
  return ladders;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Polymarket "Bitcoin above ___ on <Month> <d>?" noon-ET ladders fixing in (from, to]. */
async function polyLadders(from: number, to: number, fetch: boolean): Promise<{ ladders: Ladder[]; missing: string[] }> {
  const ladders: Ladder[] = [];
  const missing: string[] = [];
  for (let day = from - 2 * 86_400_000; day <= to + 86_400_000; day += 86_400_000) {
    const et = etParts(day);
    const base = `bitcoin-above-on-${MONTHS[et.mo - 1]}-${et.d}`;
    let ev;
    let T = NaN;
    for (const slug of [`${base}-${et.y}`, base]) {
      const e = await getEventBySlug(slug);
      if (!e?.endDate) continue;
      const p = etParts(e.endDate);
      if (p.y === et.y && p.mo === et.mo && p.d === et.d && p.h === 12 && p.mi === 0) {
        ev = e;
        T = e.endDate;
        break;
      }
    }
    if (!ev) {
      if (day > from && day <= to) missing.push(base);
      continue;
    }
    if (!(T > from && T <= to) || ladders.some((l) => l.expiry === T)) continue;
    const segStart = T - 25 * HOUR;
    const segEnd = T - HOUR;
    const strikes: Strike[] = [];
    for (const m of ev.markets) {
      const K = Number((m.groupItemTitle ?? "").replace(/[$,]/g, ""));
      if (!Number.isFinite(K) || K <= 0 || !m.yesTokenId) continue;
      const sid = `polymarket:${m.yesTokenId}`;
      fetchStats.polyTokens++;
      if (fetch && loadBars(sid, 60, segStart - HOUR, segEnd).length === 0) {
        const bars = await getPriceHistory(m.yesTokenId, segStart - HOUR, segEnd, 1);
        upsertBars(sid, 60, bars);
        fetchStats.polyFetched++;
        fetchStats.polyPoints += bars.length;
      }
      strikes.push({ K, sid });
    }
    strikes.sort((a, b) => a.K - b.K);
    const diffs = strikes.slice(1).map((s, i) => s.K - strikes[i].K).sort((a, b) => a - b);
    ladders.push({ signal: "poly-noon", id: ev.slug, expiry: T, segStart, segEnd, spacing: diffs[0] ?? NaN, strikes });
    err(`${ev.slug}: ${strikes.length} strikes`);
  }
  return { ladders, missing };
}

// ---------------------------------------------------------------------------------------------
// Implied price from a ladder
// ---------------------------------------------------------------------------------------------

/** Isotonic (non-increasing) least-squares fit, equal weights (pool-adjacent-violators). */
export function pavaDecreasing(p: number[]): number[] {
  const v: number[] = [], w: number[] = [];
  for (const x of p) {
    v.push(x);
    w.push(1);
    while (v.length > 1 && v[v.length - 2] < v[v.length - 1]) {
      const ww = w[w.length - 2] + w[w.length - 1];
      const vv = (v[v.length - 2] * w[w.length - 2] + v[v.length - 1] * w[w.length - 1]) / ww;
      v.splice(-2, 2, vv);
      w.splice(-2, 2, ww);
    }
  }
  const out: number[] = [];
  v.forEach((x, i) => { for (let j = 0; j < w[i]; j++) out.push(x); });
  return out;
}

/** Strike where P(above) crosses 0.5 (K ascending, P = P(above K)); NaN if not bracketed within maxGap. */
export function impliedMedian(K: number[], P: number[], maxGap: number): number {
  if (K.length < 2) return NaN;
  const q = pavaDecreasing(P);
  const j = q.findIndex((x) => x < 0.5);
  if (j <= 0) return NaN;
  if (K[j] - K[j - 1] > maxGap + 1e-6) return NaN;
  return K[j - 1] + ((q[j - 1] - 0.5) / (q[j - 1] - q[j])) * (K[j] - K[j - 1]);
}

/** Centre of a normal fitted to the ladder: weighted LS of Phi^-1(P) on K over P in [lo, 1-lo]; NaN if < 2 points. */
export function probitCentre(K: number[], P: number[], lo = 0.02): number {
  const q = pavaDecreasing(P);
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0;
  for (let i = 0; i < K.length; i++) {
    const p = q[i];
    if (!(p >= lo && p <= 1 - lo)) continue;
    const z = normInv(p);
    const phi = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    const w = (phi * phi) / (p * (1 - p)); // Fisher information of a probit point
    m++;
    sw += w; sx += w * K[i]; sy += w * z; sxx += w * K[i] * K[i]; sxy += w * K[i] * z;
  }
  if (m < 2) return NaN;
  const mx = sx / sw, my = sy / sw;
  const b = (sxy / sw - mx * my) / (sxx / sw - mx * mx);
  if (!(b < 0)) return NaN;
  const a = my - b * mx;
  return -a / b;
}

interface SignalSeries {
  median: Float64Array;
  probit: Float64Array;
  ladder: Int32Array; // ladder index active at the grid point (-1 = none)
  stats: { ladders: number; strikes: number; obs: number; minutesActive: number };
}

/**
 * Build the implied-price series of one signal on the global grid.
 * floorPoly: Polymarket samples carry arbitrary second offsets (mostly :08–:30). Causal as-of uses a sample at
 * hh:mm:ss from hh:(mm+1):00 on (up to ~50s stale). floorPoly=true instead labels it hh:mm:00, i.e. uses it ss
 * seconds BEFORE it existed (look-ahead). The two alignments bracket Polymarket's true sub-minute timing.
 */
function buildSignal(ladders: Ladder[], grid: Float64Array, isKalshi: boolean, floorPoly = false): SignalSeries {
  const n = grid.length;
  const median = new Float64Array(n).fill(NaN);
  const probit = new Float64Array(n).fill(NaN);
  const ladder = new Int32Array(n).fill(-1);
  const g0 = grid[0];
  let obs = 0, strikesUsed = 0, active = 0;
  ladders.forEach((L, li) => {
    const i0 = Math.max(0, Math.ceil((L.segStart - g0) / MIN));
    const i1 = Math.min(n - 1, Math.ceil((L.segEnd - g0) / MIN) - 1); // grid points < segEnd
    if (i1 < i0 || L.strikes.length < 2) return;
    const lookback = isKalshi ? 7 * 24 * HOUR : 2 * HOUR;
    const series: Record<string, Point[]> = {};
    for (const s of L.strikes) {
      const bars = loadBars(s.sid, 60, grid[i0] - lookback, grid[i1]);
      obs += bars.length;
      // Kalshi: two-sided mid, else -1 (= "one-sided now", which must NOT be forward-filled from an older mid).
      series[String(s.K)] = bars.map((b) => ({
        ts: floorPoly ? Math.floor(b.ts / MIN) * MIN : b.ts,
        value: isKalshi ? (b.bidClose !== undefined && b.askClose !== undefined && b.bidClose > 0 && b.askClose < 1 && b.askClose >= b.bidClose ? (b.bidClose + b.askClose) / 2 : -1) : b.close,
      }));
      if (series[String(s.K)].length === 0) delete series[String(s.K)];
    }
    const keys = Object.keys(series).map(Number).sort((a, b) => a - b);
    strikesUsed += keys.length;
    if (keys.length < 2) return;
    // Polymarket samples arrive ~every minute: cap staleness at 5 minutes. Kalshi candles are emitted on every
    // book change, so as-of without a cap is the correct state.
    const fr = alignAsOf(Object.fromEntries(keys.map((k) => [String(k), series[String(k)]])), { step: MIN, start: grid[i0], end: grid[i1], maxStale: isKalshi ? Infinity : 5 * MIN });
    const maxGap = 2 * L.spacing;
    for (let r = 0; r < fr.ts.length; r++) {
      const i = i0 + r;
      ladder[i] = li;
      active++;
      const K: number[] = [], P: number[] = [];
      for (const k of keys) {
        const v = fr.cols[String(k)][r];
        if (Number.isFinite(v) && v >= 0) { K.push(k); P.push(v); }
      }
      median[i] = impliedMedian(K, P, maxGap);
      probit[i] = probitCentre(K, P);
    }
  });
  return { median, probit, ladder, stats: { ladders: ladders.length, strikes: strikesUsed, obs, minutesActive: active } };
}

/** ln x[i] - ln x[i-1], only when both grid points belong to the same ladder (roll steps -> NaN). */
function logDiffWithin(x: Float64Array, lad: Int32Array): Float64Array {
  const out = new Float64Array(x.length).fill(NaN);
  for (let i = 1; i < x.length; i++) if (lad[i] >= 0 && lad[i] === lad[i - 1] && x[i] > 0 && x[i - 1] > 0) out[i] = Math.log(x[i]) - Math.log(x[i - 1]);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------------------------

/** Out-of-sample incremental R^2 (same construction as fedSlice.ts). */
function oosIncrementalR2(x: Float64Array, y: Float64Array, p: number, split: number): { r2: number; nOos: number } {
  const rows = (from: number, to: number) => {
    const Y: number[] = [];
    const XR: number[][] = Array.from({ length: p }, () => []);
    const XU: number[][] = Array.from({ length: 2 * p }, () => []);
    for (let t = Math.max(from, p); t < to; t++) {
      let ok = Number.isFinite(y[t]);
      for (let j = 1; j <= p && ok; j++) ok = Number.isFinite(y[t - j]) && Number.isFinite(x[t - j]);
      if (!ok) continue;
      Y.push(y[t]);
      for (let j = 1; j <= p; j++) {
        XR[j - 1].push(y[t - j]);
        XU[j - 1].push(y[t - j]);
        XU[p + j - 1].push(x[t - j]);
      }
    }
    return { Y, XR, XU };
  };
  const tr = rows(0, split);
  const te = rows(split, y.length);
  if (tr.Y.length < 50 || te.Y.length < 20) return { r2: NaN, nOos: te.Y.length };
  const mR = ols(tr.Y, tr.XR, { hac: false });
  const mU = ols(tr.Y, tr.XU, { hac: false });
  const sse = (beta: ArrayLike<number>, X: number[][]) => {
    let s = 0;
    for (let i = 0; i < te.Y.length; i++) {
      let f = beta[0];
      for (let j = 0; j < X.length; j++) f += beta[j + 1] * X[j][i];
      s += (te.Y[i] - f) ** 2;
    }
    return s;
  };
  return { r2: 1 - sse(mU.beta, te.XU) / sse(mR.beta, te.XR), nOos: te.Y.length };
}

interface GrangerRow {
  cause: string;
  effect: string;
  p: number;
  n: number;
  pHAC: number;
  sumCoef: number;
  r2Gain: number;
  isP: number;
  oosP: number;
  oosR2: number;
  pHolm?: number;
}

interface IncRow {
  h: number;
  n: number;
  beta: number;
  se: number;
  r2: number;
  betaSpot: number;
  ratio: number;
  betaIS: number;
  betaOOS: number;
  postBeta: number;
  postSe: number;
}

/**
 * Incorporation: dep = y(t+h) - y(t-1) (log implied price), regressor r(t) = s(t) - s(t-1) (spot log return).
 * Rows need t-1 and t+h in the same ladder. Also reports the spot benchmark s(t+h) - s(t-1) on r(t) over the same
 * rows, and the post-minute part y(t+h) - y(t) (the specification "[t, t+h]").
 */
function incorporation(y: Float64Array, lad: Int32Array, s: Float64Array, h: number, split: number, keep: (t: number) => boolean = () => true): IncRow {
  const n = y.length;
  const rows: number[] = [];
  for (let t = 1; t + h < n; t++) {
    if (lad[t - 1] < 0 || lad[t - 1] !== lad[t + h] || lad[t] !== lad[t - 1] || !keep(t)) continue;
    if (!(y[t + h] > 0 && y[t - 1] > 0 && y[t] > 0 && s[t] > 0 && s[t - 1] > 0 && s[t + h] > 0)) continue;
    rows.push(t);
  }
  const L = (t: number, a: Float64Array) => Math.log(a[t]);
  const r = rows.map((t) => L(t, s) - L(t - 1, s));
  const dep = rows.map((t) => L(t + h, y) - L(t - 1, y));
  const post = rows.map((t) => L(t + h, y) - L(t, y));
  const spotDep = rows.map((t) => L(t + h, s) - L(t - 1, s));
  const lag = Math.max(neweyWestAutoLag(rows.length), h + 1);
  const m = ols(dep, [r], { hac: { lag } });
  const ms = ols(spotDep, [r], { hac: false });
  const mp = h > 0 ? ols(post, [r], { hac: { lag } }) : undefined;
  const isIdx = rows.map((t, i) => (t < split ? i : -1)).filter((i) => i >= 0);
  const oosIdx = rows.map((t, i) => (t >= split ? i : -1)).filter((i) => i >= 0);
  const sub = (idx: number[]) => (idx.length > 30 ? ols(idx.map((i) => dep[i]), [idx.map((i) => r[i])], { hac: false }).beta[1] : NaN);
  return {
    h, n: rows.length, beta: m.beta[1], se: m.seHAC[1], r2: m.r2, betaSpot: ms.beta[1], ratio: m.beta[1] / ms.beta[1],
    betaIS: sub(isIdx), betaOOS: sub(oosIdx), postBeta: mp ? mp.beta[1] : NaN, postSe: mp ? mp.seHAC[1] : NaN,
  };
}

const fin = (x: number, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : "—");
const pfmt = (p: number) => (!Number.isFinite(p) ? "—" : p < 1e-4 ? p.toExponential(1) : p.toFixed(4));
const pct = (x: number, d = 1) => (Number.isFinite(x) ? (x * 100).toFixed(d) + "%" : "—");

// ---------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------

async function main() {
  const days = Number(arg("days", "30"));
  const hourlyEvery = Number(arg("hourly-every", "3"));
  const fetch = !flag("no-fetch");
  const jsonOut = arg("json", "");
  // The collector writes to the same WAL database concurrently: wait for its write locks instead of failing.
  getDb().exec("PRAGMA busy_timeout = 60000");
  const now = Date.now();
  const to = now - 5 * MIN; // only fixings already in the past
  const from = to - days * 86_400_000;

  // Spot first (strike selection depends on the spot range).
  const spotFrom = Math.floor((from - 26 * HOUR) / MIN) * MIN;
  const spotTo = Math.floor(to / MIN) * MIN;
  const spotBars = await ensureSpot(spotFrom, spotTo, fetch);

  const kl = await kalshiLadders(from, to, hourlyEvery, spotBars, fetch);
  const pl = await polyLadders(from, to, fetch);
  const ladders = { "kalshi-daily": kl.filter((l) => l.signal === "kalshi-daily"), "kalshi-hourly": kl.filter((l) => l.signal === "kalshi-hourly"), "poly-noon": pl.ladders };

  const allSeg = [...ladders["kalshi-daily"], ...ladders["poly-noon"], ...ladders["kalshi-hourly"]];
  const gStart = Math.ceil(Math.min(...allSeg.map((l) => l.segStart)) / MIN) * MIN;
  const gEnd = Math.floor(Math.max(...allSeg.map((l) => l.segEnd)) / MIN) * MIN;
  const spotFrame = alignAsOf({ s: spotBars.map((b) => ({ ts: b.ts, value: b.close })) }, { step: MIN, start: gStart, end: gEnd, maxStale: 2 * MIN });
  const grid = spotFrame.ts;
  const S = spotFrame.cols.s;
  const n = grid.length;
  const r = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) if (S[i] > 0 && S[i - 1] > 0) r[i] = Math.log(S[i]) - Math.log(S[i - 1]);
  const split = Math.floor((n * 2) / 3);

  const sig: Record<string, SignalSeries> = {
    "kalshi-daily": buildSignal(ladders["kalshi-daily"], grid, true),
    "kalshi-hourly": buildSignal(ladders["kalshi-hourly"], grid, true),
    "poly-noon": buildSignal(ladders["poly-noon"], grid, false),
    "poly-noon-LOOKAHEAD": buildSignal(ladders["poly-noon"], grid, false, true),
  };

  // Variants analysed: signal × estimator.
  interface Variant { key: string; label: string; lev: Float64Array; lad: Int32Array; d: Float64Array; inference: boolean }
  const variants: Variant[] = [];
  for (const [k, sgl] of Object.entries(sig)) {
    if (sgl.stats.minutesActive === 0) continue;
    for (const est of ["median", "probit"] as const) {
      const lev = sgl[est];
      variants.push({ key: `${k}/${est}`, label: `${k} ${est}`, lev, lad: sgl.ladder, d: logDiffWithin(lev, sgl.ladder), inference: !k.includes("LOOKAHEAD") });
    }
  }

  const lines: string[] = [];
  const log = (s = "") => { lines.push(s); console.log(s); };
  const json: Record<string, unknown> = { generatedAt: new Date(now).toISOString(), days, hourlyEvery, grid: [iso(gStart), iso(gEnd)], fetchStats };

  log(`# BTC slice — Kalshi / Polymarket BTC ladders vs Coinbase BTC-USD spot`);
  log();
  log(`Generated ${new Date(now).toISOString()} by \`src/leadlag/btcSlice.ts --days ${days} --hourly-every ${hourlyEvery}\`. All times UTC. 1-minute grid ${iso(gStart)} → ${iso(gEnd)} (${n} minutes).`);
  log();
  log(`<!-- BOTTOM-LINE -->`);
  log();

  // ---------- Coverage ----------
  log(`## 1. Data coverage`);
  log();
  const spotOk = Array.from(S).filter((v) => v > 0).length;
  log(`Spot: Coinbase BTC-USD 1-minute candles, ${spotBars.length} bars stored for the window; ${spotOk}/${n} grid minutes have a quote ≤ 2 min old.`);
  log();
  log(`| signal | ladders | first fixing | last fixing | strikes used (sum over ladders) | quote candles/points loaded | grid minutes covered by a ladder | minutes with implied median | with probit centre | median 1-min changes (within ladder) | of which exactly zero |`);
  log(`|---|---|---|---|---|---|---|---|---|---|---|`);
  const cov: Record<string, unknown> = {};
  for (const [k, sgl] of Object.entries(sig)) {
    const L = ladders[k.replace("-LOOKAHEAD", "") as keyof typeof ladders];
    const med = Array.from(sgl.median).filter(Number.isFinite).length;
    const prb = Array.from(sgl.probit).filter(Number.isFinite).length;
    const d = logDiffWithin(sgl.median, sgl.ladder);
    const dn = Array.from(d).filter(Number.isFinite);
    const zero = dn.filter((v) => v === 0).length;
    log(`| ${k} | ${L.length} | ${L[0] ? iso(L[0].expiry) : "—"} | ${L.at(-1) ? iso(L.at(-1)!.expiry) : "—"} | ${sgl.stats.strikes} | ${sgl.stats.obs} | ${sgl.stats.minutesActive} | ${med} | ${prb} | ${dn.length} | ${pct(zero / dn.length)} |`);
    cov[k] = { ladderList: L.map((l) => ({ id: l.id, expiry: new Date(l.expiry).toISOString(), strikes: l.strikes.length, spacing: l.spacing })), ...sgl.stats, med, prb, diffs: dn.length, zero };
  }
  json.coverage = cov;
  log();
  if (pl.missing.length) log(`Polymarket noon ladders not found for: ${pl.missing.join(", ")}.`);
  {
    const off: number[] = [];
    for (const L of ladders["poly-noon"]) for (const st of L.strikes) for (const b of loadBars(st.sid, 60, L.segStart, L.segEnd)) off.push((b.ts % MIN) / 1000);
    off.sort((a, b) => a - b);
    const q = (p: number) => off[Math.floor(p * (off.length - 1))];
    if (off.length) log(`Polymarket history samples are not on minute boundaries: second-of-minute offset median ${fin(q(0.5), 0)}s, IQR [${fin(q(0.25), 0)}, ${fin(q(0.75), 0)}]s (n = ${off.length}). Causal as-of sampling therefore uses each Polymarket price ~${fin(60 - q(0.5), 0)}s after it was observed, which by itself makes Polymarket look up to one minute late. The \`poly-noon-LOOKAHEAD\` rows re-label each sample to the start of its minute (using it ~${fin(q(0.5), 0)}s *before* it existed): the truth lies between the two alignments. LOOKAHEAD rows are a sensitivity bound only and are excluded from the Granger family.`);
    json.polyOffsetSec = { median: q(0.5), q25: q(0.25), q75: q(0.75), n: off.length };
  }
  log(`Fetch this run: Kalshi ${fetchStats.kalshiFetched} of ${fetchStats.kalshiMarkets} strike markets fetched (${fetchStats.kalshiCandles} candles; the rest were already cached), Polymarket ${fetchStats.polyFetched} of ${fetchStats.polyTokens} tokens (${fetchStats.polyPoints} points).`);
  log();
  // Tracking error vs spot (levels), as a sanity check of the construction.
  log(`Sanity check — implied price minus Coinbase spot (levels, $), median and IQR over covered minutes:`);
  log();
  log(`| variant | n | median gap $ | IQR $ | median |gap| % of spot |`);
  log(`|---|---|---|---|---|`);
  for (const v of variants) {
    const gaps: number[] = [], rel: number[] = [];
    for (let i = 0; i < n; i++) if (Number.isFinite(v.lev[i]) && S[i] > 0) { gaps.push(v.lev[i] - S[i]); rel.push(Math.abs(v.lev[i] - S[i]) / S[i]); }
    gaps.sort((a, b) => a - b);
    rel.sort((a, b) => a - b);
    const q = (a: number[], p: number) => a[Math.floor(p * (a.length - 1))];
    log(`| ${v.label} | ${gaps.length} | ${fin(q(gaps, 0.5), 0)} | [${fin(q(gaps, 0.25), 0)}, ${fin(q(gaps, 0.75), 0)}] | ${pct(q(rel, 0.5), 2)} |`);
  }
  log();

  // ---------- Incorporation ----------
  log(`## 2. Incorporation: how much of a 1-minute spot move is in the contract by t+h?`);
  log();
  log(`Regression ln M(t+h) − ln M(t−1) = a + β_h · r(t) + e, where r(t) = ln S(t) − ln S(t−1) is the Coinbase return in minute t and M is the implied price. β_0 is the same-minute response; β_h is the cumulative response h minutes later. "spot β_h" is the same regression with S in place of M over the same rows (≈1 if spot neither continues nor reverses); "ratio" = β_h / spot β_h is the fraction of the *persistent* spot move reflected in the contract. "post β" is the specification's [t, t+h] part, ln M(t+h) − ln M(t), on r(t) (= β_h − β_0 up to sample). HAC (Newey–West) SEs with lag ≥ h+1. IS/OOS = β on the first 2/3 / last 1/3 of the grid.`);
  log();
  log(`| variant | h (min) | n | β_h | HAC se | R² | spot β_h | ratio | β IS | β OOS | post β [t,t+h] (se) |`);
  log(`|---|---|---|---|---|---|---|---|---|---|---|`);
  const incJson: Record<string, IncRow[]> = {};
  for (const v of variants) {
    incJson[v.key] = [];
    for (const h of [0, 1, 5, 15, 30]) {
      try {
        const row = incorporation(v.lev, v.lad, S, h, split);
        incJson[v.key].push(row);
        log(`| ${v.label} | ${h} | ${row.n} | ${fin(row.beta)} | ${fin(row.se)} | ${fin(row.r2)} | ${fin(row.betaSpot)} | ${pct(row.ratio, 0)} | ${fin(row.betaIS)} | ${fin(row.betaOOS)} | ${h ? `${fin(row.postBeta)} (${fin(row.postSe)})` : "—"} |`);
      } catch (e) {
        log(`| ${v.label} | ${h} | error: ${(e as Error).message} ||||||||| `);
      }
    }
  }
  json.incorporation = incJson;
  log();

  // By time to expiry (daily ladders only): does staleness depend on the horizon of the ladder?
  log(`### 2b. Incorporation by time to the ladder's fixing (median estimator)`);
  log();
  log(`| variant | hours to fixing | n (h=0) | β_0 (se) | β_1 | β_5 | ratio at 5 min |`);
  log(`|---|---|---|---|---|---|---|`);
  const ttxJson: unknown[] = [];
  for (const [sigKey, ls] of [["kalshi-daily", ladders["kalshi-daily"]], ["poly-noon", ladders["poly-noon"]], ["kalshi-hourly", ladders["kalshi-hourly"]]] as const) {
    const v = variants.find((x) => x.key === `${sigKey}/median`);
    if (!v) continue;
    const buckets: [number, number][] = sigKey === "kalshi-hourly" ? [[0, 1 / 6], [1 / 6, 0.5], [0.5, 1]] : [[1, 6], [6, 12], [12, 18], [18, 25]];
    for (const [a, b] of buckets) {
      const keep = (t: number) => {
        const L = ls[v.lad[t]];
        const hrs = (L.expiry - grid[t]) / HOUR;
        return hrs > a && hrs <= b;
      };
      try {
        const r0 = incorporation(v.lev, v.lad, S, 0, split, keep);
        const r1 = incorporation(v.lev, v.lad, S, 1, split, keep);
        const r5 = incorporation(v.lev, v.lad, S, 5, split, keep);
        const lab = sigKey === "kalshi-hourly" ? `${Math.round(a * 60)}–${Math.round(b * 60)} min` : `${a}–${b} h`;
        log(`| ${v.label} | ${lab} | ${r0.n} | ${fin(r0.beta)} (${fin(r0.se)}) | ${fin(r1.beta)} | ${fin(r5.beta)} | ${pct(r5.ratio, 0)} |`);
        ttxJson.push({ key: v.key, a, b, r0, r1, r5 });
      } catch (e) {
        err(`ttx ${v.key} ${a}-${b}: ${(e as Error).message}`);
      }
    }
  }
  json.incorporationByTtx = ttxJson;
  log();

  // ---------- Cross-correlation ----------
  log(`## 3. Cross-correlation of 1-minute changes`);
  log();
  log(`r(k) = corr(x_t, y_{t+k}) with x = implied-price log change, y = spot log return; **k > 0 ⇒ the prediction market leads spot**, k < 0 ⇒ spot leads. Bartlett band (±1.96·se, robust to each series' own autocorrelation) shown for lag 0; per-lag bands at other lags are about the same width. LLR = Σ_{k=1..15} r(k)² / Σ_{k=1..15} r(−k)² (>1 ⇒ PM leads).`);
  log();
  log(`| variant | n | r(0) | band | r(−5..−1) | r(+1..+5) | Σ r(−15..−1) | Σ r(+1..+15) | peak lag | peak r | LLR | lags with |r|>band (neg / pos) |`);
  log(`|---|---|---|---|---|---|---|---|---|---|---|---|`);
  const xcJson: Record<string, unknown> = {};
  for (const v of variants) {
    try {
      const L = 15;
      const xc = crossCorrelation(v.d, r, L, { se: "bartlett" });
      const at = (k: number) => xc.r[k + L];
      const llr = leadLagRatio(xc, L);
      let sn = 0, sp = 0, cn = 0, cp = 0;
      for (let k = 1; k <= L; k++) {
        sn += at(-k); sp += at(k);
        if (Math.abs(at(-k)) > xc.band[L - k]) cn++;
        if (Math.abs(at(k)) > xc.band[L + k]) cp++;
      }
      log(`| ${v.label} | ${xc.n[L]} | ${fin(at(0))} | ±${fin(xc.band[L])} | ${[-5, -4, -3, -2, -1].map((k) => fin(at(k))).join(", ")} | ${[1, 2, 3, 4, 5].map((k) => fin(at(k))).join(", ")} | ${fin(sn)} | ${fin(sp)} | ${xc.peakLag} | ${fin(xc.peakR)} | ${fin(llr.ratio, 2)} | ${cn} / ${cp} |`);
      xcJson[v.key] = { r: xc.r, n: xc.n, band: xc.band, llr: llr.ratio };
    } catch (e) {
      log(`| ${v.label} | error: ${(e as Error).message} ||||||||||| `);
    }
  }
  json.xcorr = xcJson;
  log();

  // ---------- Granger ----------
  const fam: GrangerRow[] = [];
  const runG = (cause: string, x: Float64Array, effect: string, y: Float64Array, p: number) => {
    try {
      const g = granger(x, y, p);
      const gi = granger(x.subarray(0, split), y.subarray(0, split), p);
      const go = granger(x.subarray(split), y.subarray(split), p);
      const o = oosIncrementalR2(x, y, p, split);
      fam.push({ cause, effect, p, n: g.n, pHAC: g.waldPValue, sumCoef: g.sumCauseCoefs, r2Gain: g.r2Unrestricted - g.r2Restricted, isP: gi.waldPValue, oosP: go.waldPValue, oosR2: o.r2 });
    } catch (e) {
      err(`granger ${cause} -> ${effect} p=${p}: ${(e as Error).message}`);
    }
  };
  for (const v of variants.filter((x) => x.inference)) {
    for (const p of [1, 5, 15]) {
      runG(v.label, v.d, "spot", r, p);
      runG("spot", r, v.label, v.d, p);
    }
  }
  // Direct venue comparison (different fixings: Kalshi 5pm ET BRTI vs Polymarket noon ET Binance — both track spot).
  const kd = variants.find((v) => v.key === "kalshi-daily/median");
  const pn = variants.find((v) => v.key === "poly-noon/median");
  if (kd && pn) for (const p of [1, 5, 15]) {
    runG(kd.label, kd.d, pn.label, pn.d, p);
    runG(pn.label, pn.d, kd.label, kd.d, p);
  }
  const adj = holm(fam.map((x) => x.pHAC));
  fam.forEach((x, i) => (x.pHolm = adj[i]));
  json.granger = fam;

  log(`## 4. Granger causality (HAC Wald), whole family Holm-adjusted (m = ${fam.length} tests)`);
  log();
  log(`Changes within a ladder only (roll steps are NaN, and a lag never bridges a NaN). "Σ coef" = sum of the cause-lag coefficients (for PM → spot: spot return per unit implied-price log change; for spot → PM: implied-price change per unit spot return, i.e. the *delayed* incorporation). ΔR² IS = in-sample R² gain over own lags. IS p / OOS p = HAC p on the first 2/3 / last 1/3; OOS ΔR² = out-of-sample forecast improvement over the own-lags model fitted on the first 2/3.`);
  log();
  log(`| cause → effect | lags | n | p (HAC) | p (Holm) | Σ coef | ΔR² IS | IS p | OOS p | OOS ΔR² |`);
  log(`|---|---|---|---|---|---|---|---|---|---|`);
  for (const x of fam) {
    log(`| ${x.cause} → ${x.effect} | ${x.p} | ${x.n} | ${pfmt(x.pHAC)} | ${pfmt(x.pHolm!)} | ${fin(x.sumCoef, 4)} | ${pct(x.r2Gain, 2)} | ${pfmt(x.isP)} | ${pfmt(x.oosP)} | ${pct(x.oosR2, 2)} |`);
  }
  log();

  log(`## 5. Method notes`);
  log();
  log(`- **Ladders and roll.** kalshi-daily uses the next 5pm-ET KXBTCD ladder from 25h to 1h before its fixing ([T−25h, T−1h)); the next ladder opens exactly at T−1h, so the series is continuous, with one roll per day at 21:00 UTC. poly-noon uses the next noon-ET Polymarket ladder on [T−25h, T−1h) (roll at 16:00 UTC). kalshi-hourly uses hourly ladders on [T−55m, T−1m], sampled on UTC hours divisible by ${hourlyEvery} (hour % ${hourlyEvery} = 0, 5pm ET excluded). Every change is computed within one ladder; the minute that crosses a roll is dropped, and Granger lags/HAC windows never span a NaN.`);
  log(`- **Strike selection.** Kalshi strikes within ±4% (daily) / ±1% (hourly) of the Coinbase low/high over the ladder's segment were fetched (the 0.5 crossing is always well inside that band); all 11 Polymarket strikes were fetched.`);
  log(`- **Quotes.** Kalshi: yes bid/ask closes of 1-minute candles (emitted only when the book or a trade changes, so as-of forward fill is the true state); a one-sided quote makes that strike missing. Polymarket: displayed price (no bid/ask history), as-of with a 5-minute staleness cap.`);
  log(`- **Implied price.** Isotonic (PAVA) monotone P(above K), then (a) median = linear interpolation of the 0.5 crossing (bracket ≤ 2 spacings), (b) probit = centre of a weighted probit line through strikes with P in [0.02, 0.98]. The probit centre uses more strikes and is less exposed to the 1¢ tick on the two bracketing strikes, but on Polymarket's $2000 grid it often rests on 2 strikes.`);
  log(`- **Spot.** Coinbase BTC-USD 1-minute close (bar end time, value known at the bar end); as-of with a 2-minute staleness cap. Kalshi settles on CF BRTI (a multi-exchange index that includes Coinbase); Polymarket on Binance BTC/USDT.`);
  log();

  mkdirSync(REPORT_DIR, { recursive: true });
  writeFileSync(path.join(REPORT_DIR, "btc-slice.md"), lines.join("\n") + "\n");
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify(json, null, 1));
}

await main();
