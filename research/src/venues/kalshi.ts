/**
 * Read-only Kalshi market-data client (public endpoints, no auth). No order placement.
 *
 * API quirks verified live (2026-12-01):
 * - Base https://api.elections.kalshi.com/trade-api/v2. Dollar/size fields are decimal STRINGS ("0.9300", "4798.00").
 * - /markets/{t}/orderbook returns {orderbook_fp:{yes_dollars,no_dollars}}: both arrays are BIDS, sorted ASCENDING by
 *   price (best bid is LAST). `depth=N` returns the N BEST levels (still ascending). An empty side may be missing/null.
 * - Candlesticks: max 5000 candles per request, computed as (end-start)/period, else HTTP 400
 *   "max candlesticks: 5000". Candles are SPARSE (periods with no book/trade change are omitted). In periods without
 *   a trade, `price` holds only `previous_dollars` (no close).
 * - Historical cutoff (GET /historical/cutoff): markets settled before `market_settled_ts` (2026-10-02 at time of
 *   writing) are removed from /markets and /series/.../candlesticks (404 / empty) and must be read from
 *   /historical/markets and /historical/markets/{t}/candlesticks. The historical candle schema uses `close`, `volume`,
 *   `open_interest` (no `_dollars` / `_fp` suffix). Both schemas are handled here.
 * - /events?series_ticker=&status=settled paginates with `cursor` (empty string = done), limit up to 200.
 * - Rate limits: the public tier 429s quickly on rapid candlestick requests; fetchJson retries 429 with backoff.
 */
import { fetchJson } from "../lib/http.js";
import type { Bar, BinaryBook, Level } from "../types.js";

export const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const MAX_CANDLES_PER_REQUEST = 5000;

const num = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const ms = (iso: unknown): number | undefined => (typeof iso === "string" && iso ? Date.parse(iso) : undefined);

// ---------- Events ----------

export interface KalshiEvent {
  eventTicker: string;
  seriesTicker: string;
  title: string;
  subTitle: string;
  category?: string;
  mutuallyExclusive: boolean;
  strikeDate?: number;
  raw: Record<string, unknown>;
}

function parseEvent(e: Record<string, unknown>): KalshiEvent {
  return {
    eventTicker: String(e.event_ticker),
    seriesTicker: String(e.series_ticker),
    title: String(e.title ?? ""),
    subTitle: String(e.sub_title ?? ""),
    category: e.category as string | undefined,
    mutuallyExclusive: Boolean(e.mutually_exclusive),
    strikeDate: ms(e.strike_date),
    raw: e,
  };
}

/** List events of a series (all pages). status: "open" | "closed" | "settled" | "unopened". */
export async function listEvents(seriesTicker: string, status?: string): Promise<KalshiEvent[]> {
  const out: KalshiEvent[] = [];
  let cursor = "";
  do {
    const q = new URLSearchParams({ series_ticker: seriesTicker, limit: "200" });
    if (status) q.set("status", status);
    if (cursor) q.set("cursor", cursor);
    const r = await fetchJson<{ events: Record<string, unknown>[]; cursor?: string }>(`${KALSHI_BASE}/events?${q}`);
    out.push(...(r.events ?? []).map(parseEvent));
    cursor = r.cursor ?? "";
  } while (cursor);
  return out;
}

/** Settled events of a series, newest first (paginates via cursor). */
export function listSettledEvents(seriesTicker: string): Promise<KalshiEvent[]> {
  return listEvents(seriesTicker, "settled");
}

// ---------- Markets ----------

export interface KalshiMarket {
  ticker: string;
  eventTicker: string;
  title: string;
  yesSubTitle: string;
  status: string;
  result: string; // "" | "yes" | "no" | ...
  yesBid?: number;
  yesAsk?: number;
  noBid?: number;
  noAsk?: number;
  yesBidSize?: number;
  yesAskSize?: number;
  lastPrice?: number;
  volume?: number;
  volume24h?: number;
  openInterest?: number;
  openTime?: number;
  closeTime?: number;
  expectedExpirationTime?: number;
  latestExpirationTime?: number;
  settlementTs?: number;
  settlementValue?: number;
  customStrike?: Record<string, string>;
  rulesPrimary: string;
  rulesSecondary: string;
  tickSize?: number;
  /** true if this came from the /historical endpoints (settled before the historical cutoff). */
  historical: boolean;
  raw: Record<string, unknown>;
}

export function parseMarket(m: Record<string, unknown>, historical = false): KalshiMarket {
  const ranges = m.price_ranges as { step?: string }[] | undefined;
  return {
    ticker: String(m.ticker),
    eventTicker: String(m.event_ticker),
    title: String(m.title ?? ""),
    yesSubTitle: String(m.yes_sub_title ?? ""),
    status: String(m.status ?? ""),
    result: String(m.result ?? ""),
    yesBid: num(m.yes_bid_dollars),
    yesAsk: num(m.yes_ask_dollars),
    noBid: num(m.no_bid_dollars),
    noAsk: num(m.no_ask_dollars),
    yesBidSize: num(m.yes_bid_size_fp),
    yesAskSize: num(m.yes_ask_size_fp),
    lastPrice: num(m.last_price_dollars),
    volume: num(m.volume_fp),
    volume24h: num(m.volume_24h_fp),
    openInterest: num(m.open_interest_fp),
    openTime: ms(m.open_time),
    closeTime: ms(m.close_time),
    expectedExpirationTime: ms(m.expected_expiration_time),
    latestExpirationTime: ms(m.latest_expiration_time),
    settlementTs: ms(m.settlement_ts),
    settlementValue: num(m.settlement_value_dollars),
    customStrike: m.custom_strike as Record<string, string> | undefined,
    rulesPrimary: String(m.rules_primary ?? ""),
    rulesSecondary: String(m.rules_secondary ?? ""),
    tickSize: num(ranges?.[0]?.step),
    historical,
    raw: m,
  };
}

async function pagedMarkets(path: string, params: Record<string, string>, historical: boolean): Promise<KalshiMarket[]> {
  const out: KalshiMarket[] = [];
  let cursor = "";
  do {
    const q = new URLSearchParams({ ...params, limit: "1000" });
    if (cursor) q.set("cursor", cursor);
    const r = await fetchJson<{ markets: Record<string, unknown>[]; cursor?: string }>(`${KALSHI_BASE}${path}?${q}`);
    out.push(...(r.markets ?? []).map((m) => parseMarket(m, historical)));
    cursor = r.cursor ?? "";
  } while (cursor);
  return out;
}

/** Markets of an event. Falls back to /historical/markets for events settled before the historical cutoff. */
export async function getEventMarkets(eventTicker: string): Promise<KalshiMarket[]> {
  const live = await pagedMarkets("/markets", { event_ticker: eventTicker }, false);
  if (live.length) return live;
  return pagedMarkets("/historical/markets", { event_ticker: eventTicker }, true);
}

export async function getMarket(ticker: string): Promise<KalshiMarket> {
  try {
    const r = await fetchJson<{ market: Record<string, unknown> }>(`${KALSHI_BASE}/markets/${encodeURIComponent(ticker)}`);
    return parseMarket(r.market, false);
  } catch (e) {
    if (!(e instanceof Error && /HTTP 404/.test(e.message))) throw e;
    const r = await fetchJson<{ market: Record<string, unknown> }>(`${KALSHI_BASE}/historical/markets/${encodeURIComponent(ticker)}`);
    return parseMarket(r.market, true);
  }
}

// ---------- Series ----------

export interface KalshiSeries {
  ticker: string;
  title: string;
  category?: string;
  frequency?: string;
  /** Observed values: "quadratic", "quadratic_with_maker_fees", "quadratic_with_combo_maker_fees". */
  feeType: string;
  /** Observed values: 1, 0.5, 0 (0 = fee-free series). */
  feeMultiplier: number;
  contractUrl?: string;
  contractTermsUrl?: string;
  settlementSources: { name: string; url: string }[];
  raw: Record<string, unknown>;
}

export async function getSeries(seriesTicker: string): Promise<KalshiSeries> {
  const r = await fetchJson<{ series: Record<string, unknown> }>(`${KALSHI_BASE}/series/${encodeURIComponent(seriesTicker)}`);
  const s = r.series;
  return {
    ticker: String(s.ticker),
    title: String(s.title ?? ""),
    category: s.category as string | undefined,
    frequency: s.frequency as string | undefined,
    feeType: String(s.fee_type ?? "quadratic"),
    feeMultiplier: num(s.fee_multiplier) ?? 1,
    contractUrl: s.contract_url as string | undefined,
    contractTermsUrl: s.contract_terms_url as string | undefined,
    settlementSources: (s.settlement_sources as { name: string; url: string }[] | undefined) ?? [],
    raw: s,
  };
}

// ---------- Order book ----------

export interface KalshiOrderbookResponse {
  orderbook_fp?: { yes_dollars?: [string, string][] | null; no_dollars?: [string, string][] | null };
}

/**
 * Normalize a Kalshi orderbook to the YES side. Does not rely on the API's sort order.
 * yes_dollars = YES bids; no_dollars = NO bids, i.e. YES asks at 1 - p. Zero-size levels are dropped.
 */
export function normalizeKalshiBook(ticker: string, r: KalshiOrderbookResponse, ts: number): BinaryBook {
  const ob = r.orderbook_fp ?? {};
  const lv = (rows: [string, string][] | null | undefined, invert: boolean): Level[] =>
    (rows ?? [])
      .map(([p, s]) => ({ price: invert ? round4(1 - Number(p)) : Number(p), size: Number(s) }))
      .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.size > 0);
  const yesBids = lv(ob.yes_dollars, false).sort((a, b) => b.price - a.price);
  const yesAsks = lv(ob.no_dollars, true).sort((a, b) => a.price - b.price);
  return { venue: "kalshi", marketId: ticker, ts, yesBids, yesAsks };
}

const round4 = (x: number) => Math.round(x * 10_000) / 10_000;

/** Fetch and normalize the order book. ts = local receive time (Kalshi's orderbook response carries no timestamp). */
export async function getBook(ticker: string, depth?: number): Promise<BinaryBook> {
  const q = depth ? `?depth=${depth}` : "";
  const r = await fetchJson<KalshiOrderbookResponse>(`${KALSHI_BASE}/markets/${encodeURIComponent(ticker)}/orderbook${q}`);
  return normalizeKalshiBook(ticker, r, Date.now());
}

// ---------- Candlesticks ----------

type Ohlc = Record<string, string | null | undefined>;
export interface KalshiCandle {
  end_period_ts: number;
  price?: Ohlc;
  yes_bid?: Ohlc;
  yes_ask?: Ohlc;
  volume_fp?: string;
  volume?: string;
  open_interest_fp?: string;
  open_interest?: string;
}

/** Read a field from either the live ("close_dollars") or historical ("close") candle schema. */
const cf = (o: Ohlc | undefined, k: string): number | undefined => (o ? (num(o[`${k}_dollars`]) ?? num(o[k])) : undefined);

/**
 * Convert one candle to a Bar. close = trade close if a trade happened in the period, else the bid/ask midpoint.
 * Returns undefined if there is no usable price. A one-sided quote (bid 0 or ask 1/missing) is not used as a midpoint.
 */
export function candleToBar(c: KalshiCandle): Bar | undefined {
  const bid = cf(c.yes_bid, "close");
  const ask = cf(c.yes_ask, "close");
  const tradeClose = cf(c.price, "close");
  const twoSided = bid !== undefined && ask !== undefined && bid > 0 && ask < 1 && ask >= bid;
  const close = tradeClose ?? (twoSided ? round4((bid + ask) / 2) : undefined);
  if (close === undefined) return undefined;
  const bar: Bar = { ts: c.end_period_ts * 1000, close };
  if (tradeClose !== undefined) {
    bar.open = cf(c.price, "open");
    bar.high = cf(c.price, "high");
    bar.low = cf(c.price, "low");
  }
  if (bid !== undefined) bar.bidClose = bid;
  if (ask !== undefined) bar.askClose = ask;
  const vol = num(c.volume_fp) ?? num(c.volume);
  if (vol !== undefined) bar.volume = vol;
  return bar;
}

/**
 * Candles for [startMs, endMs] at periodMinutes ∈ {1, 60, 1440}. Chunked to respect the 5000-candle cap.
 * Falls back to the historical endpoint if the live one 404s or returns nothing for a settled market.
 */
export async function getCandles(seriesTicker: string, ticker: string, startMs: number, endMs: number, periodMinutes: 1 | 60 | 1440): Promise<Bar[]> {
  if (![1, 60, 1440].includes(periodMinutes)) throw new Error(`Kalshi period must be 1, 60 or 1440 minutes, got ${periodMinutes}`);
  const periodS = periodMinutes * 60;
  const chunkS = periodS * (MAX_CANDLES_PER_REQUEST - 1);
  const startS = Math.floor(startMs / 1000);
  const endS = Math.ceil(endMs / 1000);
  const liveUrl = `${KALSHI_BASE}/series/${encodeURIComponent(seriesTicker)}/markets/${encodeURIComponent(ticker)}/candlesticks`;
  const histUrl = `${KALSHI_BASE}/historical/markets/${encodeURIComponent(ticker)}/candlesticks`;
  let useHistorical = false;
  const byTs = new Map<number, Bar>();
  for (let s = startS; s < endS; s += chunkS) {
    const e = Math.min(endS, s + chunkS);
    const q = `?start_ts=${s}&end_ts=${e}&period_interval=${periodMinutes}`;
    let candles: KalshiCandle[] | undefined;
    if (!useHistorical) {
      try {
        candles = (await fetchJson<{ candlesticks: KalshiCandle[] | null }>(liveUrl + q)).candlesticks ?? [];
      } catch (err) {
        if (!(err instanceof Error && /HTTP 404/.test(err.message))) throw err;
        useHistorical = true;
      }
    }
    if (useHistorical) candles = (await fetchJson<{ candlesticks: KalshiCandle[] | null }>(histUrl + q)).candlesticks ?? [];
    for (const c of candles ?? []) {
      const b = candleToBar(c);
      if (b && b.ts >= startMs && b.ts <= endMs + periodS * 1000) byTs.set(b.ts, b);
    }
  }
  return [...byTs.values()].sort((a, b) => a.ts - b.ts);
}

/** Current historical cutoff timestamps (markets settled before market_settled_ts live under /historical). */
export async function getHistoricalCutoff(): Promise<{ marketSettledTs?: number; tradesCreatedTs?: number }> {
  const r = await fetchJson<Record<string, string>>(`${KALSHI_BASE}/historical/cutoff`);
  return { marketSettledTs: ms(r.market_settled_ts), tradesCreatedTs: ms(r.trades_created_ts) };
}

/**
 * Batch order books: GET /markets/orderbooks?tickers=A&tickers=B (repeated param; ≥ 99 per request verified, 100 rejected
 * in testing, so chunks of 50). One request per chunk ⇒ all books in a chunk share a snapshot time, which matters for
 * cross-venue comparisons (sequential single-book fetches spread a 77-book cycle over ~9 s).
 */
export async function getBooks(tickers: string[], chunk = 50): Promise<BinaryBook[]> {
  const out: BinaryBook[] = [];
  for (let i = 0; i < tickers.length; i += chunk) {
    const part = tickers.slice(i, i + chunk);
    const q = part.map((t) => `tickers=${encodeURIComponent(t)}`).join("&");
    const r = await fetchJson<{ orderbooks: ({ ticker: string } & KalshiOrderbookResponse)[] }>(`${KALSHI_BASE}/markets/orderbooks?${q}`);
    const ts = Date.now();
    for (const ob of r.orderbooks ?? []) out.push(normalizeKalshiBook(ob.ticker, ob, ts));
  }
  return out;
}
