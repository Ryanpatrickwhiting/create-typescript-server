/**
 * Yahoo Finance v8 chart API -> Bar[] (ts = bar END time, UTC ms).
 *
 * Endpoint: https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?period1=&period2=&interval=
 * Response: chart.result[0].{timestamp[], indicators.quote[0].{open,high,low,close,volume}[], meta}
 * Yahoo timestamps are bar START times (seconds). We convert to bar END.
 *
 * NOTE: Yahoo answers 429 to the default "research-client/0.1" UA and (oddly) to a full Chrome UA string, but 200 to
 * a bare "Mozilla/5.0" (verified 2026-12-01), so we send that. Node's fetch needs NODE_USE_ENV_PROXY=1 in this container.
 *
 * Lookback limits, measured empirically on 2026-12-01 (ZT=F, ES=F):
 *   interval | earliest period1 allowed           | max span per request
 *   1m       | now - 30 days (rolling, to ~minute) | 8 days  ("Only 8 days worth of 1m granularity data ... per request")
 *   2m/5m/15m| now - 60 days (rolling)             | whole 60 days in one request (5m/59d = 13.9k points OK)
 *   60m      | now - 730 days (rolling)            | whole 730 days in one request (14.5k points OK)
 *   1d       | unlimited (ZT=F back to 2000)       | unlimited
 * Requests with period1 older than the limit fail entirely (HTTP 422 "The requested range must be within the
 * last N days"), so we clamp startMs to (now - N days + 15 min) and chunk 1m requests into 7-day windows.
 *
 * Bar-end conversion rules:
 *  - Intraday: end = start + interval, clamped to the end of the trading period that contains the bar when Yahoo
 *    supplies meta.tradingPeriods (e.g. SPY's last 60m bar starts 15:30 ET and ends at the 16:00 close, not 16:30).
 *    Futures/crypto tradingPeriods are calendar days ending hh:59:00 local; we treat those ends as +60s.
 *  - Points whose timestamp is not on a minute boundary (Yahoo appends a live-quote point like 21:59:59 or 22:28:33)
 *    are dropped, as are points that start exactly at a period end (SPY's 16:00:00 closing-print point with volume 0).
 *  - Daily (1d): Yahoo stamps daily bars at the session start (SPY 14:30Z, futures 05:00Z = 00:00 ET, crypto 00:00Z).
 *    We use the conservative convention end = local midnight ending that calendar day in meta.exchangeTimezoneName.
 *    This never looks ahead (the close is known by then) but is up to ~8h late for equities.
 *  - Bars whose end is after `now` are in progress and are dropped. Null closes are dropped.
 *  - CME futures quotes on Yahoo are typically delayed ~10 min in real time; historical timestamps are exchange time.
 */
import { fetchText } from "../lib/http.js";
import type { Bar } from "../types.js";
import { endOfLocalDay } from "./time.js";

export type YahooInterval = "1m" | "2m" | "5m" | "15m" | "60m" | "1d";

export const YAHOO_INTERVAL_SEC: Record<YahooInterval, number> = {
  "1m": 60,
  "2m": 120,
  "5m": 300,
  "15m": 900,
  "60m": 3600,
  "1d": 86400,
};

const DAY = 86_400_000;
/** Empirical limits (see header). maxLookbackDays: null = unlimited. chunkDays: request window size we use. */
export const YAHOO_LIMITS: Record<YahooInterval, { maxLookbackDays: number | null; chunkDays: number }> = {
  "1m": { maxLookbackDays: 30, chunkDays: 7 },
  "2m": { maxLookbackDays: 60, chunkDays: 60 },
  "5m": { maxLookbackDays: 60, chunkDays: 60 },
  "15m": { maxLookbackDays: 60, chunkDays: 60 },
  "60m": { maxLookbackDays: 730, chunkDays: 730 },
  "1d": { maxLookbackDays: null, chunkDays: 365 * 100 },
};
const LOOKBACK_SAFETY_MS = 15 * 60_000;

export const YAHOO_HEADERS = {
  // Exactly "Mozilla/5.0": both our default UA and a full Chrome UA string get HTTP 429 (verified 2026-12-01).
  "User-Agent": "Mozilla/5.0",
  Accept: "application/json",
};

interface TradingPeriod {
  start: number;
  end: number;
}
export interface YahooMeta {
  symbol?: string;
  shortName?: string;
  instrumentType?: string;
  exchangeTimezoneName?: string;
  regularMarketTime?: number;
  dataGranularity?: string;
  tradingPeriods?: TradingPeriod[][] | { pre?: TradingPeriod[][]; regular?: TradingPeriod[][]; post?: TradingPeriod[][] };
  [k: string]: unknown;
}
export interface YahooChartResponse {
  chart: {
    result:
      | {
          meta: YahooMeta;
          timestamp?: number[];
          indicators: { quote: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[] };
        }[]
      | null;
    error: { code: string; description: string } | null;
  };
}

export class YahooError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** Flatten meta.tradingPeriods (array-of-arrays, or {regular: array-of-arrays}) into sorted periods (seconds). */
function tradingPeriods(meta: YahooMeta): TradingPeriod[] {
  const tp = meta.tradingPeriods;
  if (!tp) return [];
  const nested = Array.isArray(tp) ? tp : tp.regular ?? [];
  const out: TradingPeriod[] = [];
  for (const day of nested) for (const p of Array.isArray(day) ? day : [day]) if (p && Number.isFinite(p.start) && Number.isFinite(p.end)) out.push({ start: p.start, end: p.end });
  // Calendar-day periods (futures, crypto) end at hh:59:00 -> treat as hh+1:00:00.
  for (const p of out) if (p.end % 3600 === 3540) p.end += 60;
  return out.sort((a, b) => a.start - b.start);
}

function lastPeriodStartingAtOrBefore(periods: TradingPeriod[], t: number): TradingPeriod | undefined {
  let lo = 0, hi = periods.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (periods[mid].start <= t) (ans = mid), (lo = mid + 1);
    else hi = mid - 1;
  }
  return ans >= 0 ? periods[ans] : undefined;
}

/**
 * Parse one chart response into bars with ts = bar END (ms). Pure; exported for tests.
 * Drops null/non-finite closes, off-minute live-quote points, period-end closing-print points, and bars ending after nowMs.
 */
export function parseYahooChart(json: YahooChartResponse, interval: YahooInterval, nowMs = Date.now()): { bars: Bar[]; meta: YahooMeta } {
  if (json.chart.error) throw new YahooError(json.chart.error.description, json.chart.error.code);
  const r = json.chart.result?.[0];
  if (!r) return { bars: [], meta: {} };
  const ts = r.timestamp ?? [];
  const q = r.indicators?.quote?.[0] ?? {};
  const ivSec = YAHOO_INTERVAL_SEC[interval];
  const tz = r.meta.exchangeTimezoneName ?? "UTC";
  const periods = interval === "1d" ? [] : tradingPeriods(r.meta);
  const bars: Bar[] = [];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    const close = q.close?.[i];
    if (close == null || !Number.isFinite(close)) continue;
    if (t % 60 !== 0) continue; // live quote point appended by Yahoo
    let endSec: number;
    if (interval === "1d") {
      endSec = endOfLocalDay(t * 1000, tz) / 1000;
    } else {
      endSec = t + ivSec;
      const p = lastPeriodStartingAtOrBefore(periods, t);
      if (p && t === p.end) continue; // closing-print point (e.g. SPY 16:00:00, volume 0)
      const containing = p && t < p.end ? p : undefined;
      if (containing) endSec = Math.min(endSec, containing.end);
    }
    const end = endSec * 1000;
    if (end > nowMs) continue; // bar still in progress
    const bar: Bar = { ts: end, close };
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], v = q.volume?.[i];
    if (o != null && Number.isFinite(o)) bar.open = o;
    if (h != null && Number.isFinite(h)) bar.high = h;
    if (l != null && Number.isFinite(l)) bar.low = l;
    if (v != null && Number.isFinite(v)) bar.volume = v;
    bars.push(bar);
  }
  return { bars, meta: r.meta };
}

/** Earliest bar START (ms) Yahoo will serve for this interval right now (null = unlimited). */
export function yahooEarliestStart(interval: YahooInterval, nowMs = Date.now()): number | null {
  const lb = YAHOO_LIMITS[interval].maxLookbackDays;
  return lb == null ? null : nowMs - lb * DAY + LOOKBACK_SAFETY_MS;
}

async function fetchChart(symbol: string, interval: YahooInterval, p1: number, p2: number): Promise<YahooChartResponse> {
  const qs = `period1=${p1}&period2=${p2}&interval=${interval}&includePrePost=false&events=`;
  let lastErr: unknown;
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?${qs}`;
    try {
      return JSON.parse(await fetchText(url, { headers: YAHOO_HEADERS, retries: 3, timeoutMs: 30_000 })) as YahooChartResponse;
    } catch (e) {
      // 4xx bodies are JSON chart errors: surface them instead of trying the other host.
      const m = e instanceof Error ? /^HTTP (4\d\d) [^:]+: (.*)$/s.exec(e.message) : null;
      if (m && m[1] !== "429") {
        try {
          return JSON.parse(m[2]) as YahooChartResponse;
        } catch {
          /* truncated body; fall through */
        }
        throw e;
      }
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export interface YahooFetchOpts {
  nowMs?: number;
  /** If false, throw when startMs is earlier than Yahoo's lookback limit instead of clamping. Default true. */
  clamp?: boolean;
}

/**
 * Bars for `symbol` whose END ts lies in [startMs, endMs], ascending, deduped.
 * startMs is clamped to Yahoo's lookback window for the interval (see YAHOO_LIMITS); returns [] if the whole range is
 * older than the window. A "No data found" answer for a window is treated as an empty window.
 */
export async function getYahooBars(symbol: string, interval: YahooInterval, startMs: number, endMs: number, opts: YahooFetchOpts = {}): Promise<Bar[]> {
  const nowMs = opts.nowMs ?? Date.now();
  const ivMs = YAHOO_INTERVAL_SEC[interval] * 1000;
  // A bar ending at startMs started up to one interval (daily: up to ~2 days, given local-midnight ends) earlier.
  let from = startMs - (interval === "1d" ? 2 * DAY : ivMs);
  const earliest = yahooEarliestStart(interval, nowMs);
  if (earliest != null && from < earliest) {
    if (opts.clamp === false) throw new YahooError(`${interval} data only available after ${new Date(earliest).toISOString()}`);
    from = earliest;
  }
  const to = Math.min(endMs, nowMs);
  if (to <= from) return [];
  const chunkMs = YAHOO_LIMITS[interval].chunkDays * DAY;
  const byTs = new Map<number, Bar>();
  for (let a = from; a < to; a += chunkMs) {
    const b = Math.min(a + chunkMs, to);
    const json = await fetchChart(symbol, interval, Math.floor(a / 1000), Math.ceil(b / 1000));
    if (json.chart.error) {
      if (/no data found/i.test(json.chart.error.description)) continue;
      throw new YahooError(`${symbol} ${interval}: ${json.chart.error.description}`, json.chart.error.code);
    }
    for (const bar of parseYahooChart(json, interval, nowMs).bars) byTs.set(bar.ts, bar);
  }
  return [...byTs.values()].filter((x) => x.ts >= startMs && x.ts <= endMs).sort((x, y) => x.ts - y.ts);
}

/** Series id convention used in the bars table. */
export const yahooSeriesId = (symbol: string) => `yahoo:${symbol}`;
