/**
 * Coinbase Exchange public candles -> Bar[] (ts = bar END time, UTC ms).
 *
 * GET https://api.exchange.coinbase.com/products/{product}/candles?granularity=&start=&end=
 * Rows are [time, low, high, open, close, volume], time = bucket START (unix seconds), newest first.
 * At most 300 buckets per request: a wider range is rejected with
 *   {"message":"granularity too small for the requested time range. Count of aggregations requested exceeds 300"}
 * (verified 2026-12-01), so we page in windows of 300 buckets. Buckets with no trades are omitted by Coinbase
 * (no forward fill here). The newest bucket is usually still in progress and is dropped (end > now).
 */
import { fetchJson } from "../lib/http.js";
import type { Bar } from "../types.js";

export type CoinbaseGranularity = 60 | 300 | 900 | 3600 | 21600 | 86400;
export type CoinbaseCandle = [time: number, low: number, high: number, open: number, close: number, volume: number];

const MAX_CANDLES = 300;

/** Pure: raw rows (any order, possibly overlapping pages) -> ascending, deduped bars with ts = start + granularity. */
export function parseCoinbaseCandles(rows: CoinbaseCandle[], granularitySec: CoinbaseGranularity, nowMs = Date.now()): Bar[] {
  const byTs = new Map<number, Bar>();
  for (const r of rows) {
    if (!Array.isArray(r) || r.length < 6) continue;
    const [time, low, high, open, close, volume] = r;
    if (!Number.isFinite(time) || !Number.isFinite(close)) continue;
    const end = (time + granularitySec) * 1000;
    if (end > nowMs) continue; // in-progress bucket
    byTs.set(end, { ts: end, open, high, low, close, volume });
  }
  return [...byTs.values()].sort((a, b) => a.ts - b.ts);
}

/**
 * Candles whose END ts lies in [startMs, endMs], ascending. Pages through windows of <=300 buckets.
 * Coinbase's start/end are both inclusive bucket starts.
 */
export async function getCoinbaseCandles(product: string, granularitySec: CoinbaseGranularity, startMs: number, endMs: number, opts: { nowMs?: number } = {}): Promise<Bar[]> {
  const nowMs = opts.nowMs ?? Date.now();
  const g = granularitySec;
  // Bucket starts s with s+g in [startMs, endMs]  =>  s in [startMs-g, endMs-g]
  const firstStart = Math.ceil((startMs / 1000 - g) / g) * g;
  const lastStart = Math.floor(Math.min(endMs, nowMs) / 1000 / g) * g - g;
  const rows: CoinbaseCandle[] = [];
  for (let a = firstStart; a <= lastStart; a += MAX_CANDLES * g) {
    const b = Math.min(a + (MAX_CANDLES - 1) * g, lastStart);
    const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/candles?granularity=${g}&start=${a}&end=${b}`;
    const page = await fetchJson<CoinbaseCandle[] | { message: string }>(url, { retries: 5, timeoutMs: 30_000 });
    if (!Array.isArray(page)) throw new Error(`Coinbase ${product}: ${page.message}`);
    rows.push(...page);
  }
  return parseCoinbaseCandles(rows, g, nowMs).filter((x) => x.ts >= startMs && x.ts <= endMs);
}

export const coinbaseSeriesId = (product: string) => `coinbase:${product}`;
