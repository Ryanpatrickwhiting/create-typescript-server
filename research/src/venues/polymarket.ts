/**
 * Read-only Polymarket market-data client (Gamma + CLOB public endpoints). No order placement.
 *
 * API quirks verified live (2026-12-01):
 * - Gamma market fields clobTokenIds / outcomes / outcomePrices are JSON-ENCODED STRINGS; token order matches
 *   outcomes order (["Yes","No"] → [YES token, NO token]).
 * - CLOB GET /book?token_id= returns {market, asset_id, timestamp (ms, string), hash, bids, asks, min_order_size,
 *   tick_size, neg_risk, last_trade_price}. `bids` are sorted ASCENDING by price (best bid LAST) and `asks` are
 *   sorted DESCENDING (best ask LAST). We sort explicitly anyway. `timestamp` is the book's last-update time, not
 *   the response time (two fetches seconds apart returned the identical timestamp).
 *   Resolved/closed markets: HTTP 404 {"error":"No orderbook exists for the requested token id"}.
 * - CLOB POST /books with body [{"token_id":"..."}, ...] works and returns an array of books in the same shape.
 *   Unknown token ids are silently omitted from the response (no error).
 * - /prices-history?market=<tokenId>&startTs=&endTs=&fidelity=<minutes>: the startTs..endTs window may be at most
 *   exactly 15 days (1,296,000 s); 15d+1s → HTTP 400 "'startTs' and 'endTs' interval is too long". Independent of
 *   fidelity. Points are samples {t (s), p} not aligned to clock boundaries. `interval=max` without start/end
 *   returns only a truncated window (and nothing for resolved markets), so use explicit chunked ranges.
 *   Resolved markets still return history for explicit ranges.
 */
import { fetchJson, fetchText } from "../lib/http.js";
import type { Bar, BinaryBook, Level } from "../types.js";

export const GAMMA_BASE = "https://gamma-api.polymarket.com";
export const CLOB_BASE = "https://clob.polymarket.com";
const MAX_HISTORY_RANGE_S = 15 * 86_400;
const BOOKS_BATCH_SIZE = 50;

const num = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const ms = (iso: unknown): number | undefined => {
  if (typeof iso !== "string" || !iso) return undefined;
  const t = Date.parse(iso.includes("T") ? iso : iso.replace(" ", "T").replace(/\+00$/, "Z"));
  return Number.isFinite(t) ? t : undefined;
};
const jsonArr = <T>(v: unknown): T[] => {
  if (Array.isArray(v)) return v as T[];
  if (typeof v === "string" && v) {
    try {
      const a = JSON.parse(v);
      return Array.isArray(a) ? (a as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
};

// ---------- Gamma ----------

export interface PolymarketFeeSchedule {
  rate: number;
  exponent: number;
  takerOnly: boolean;
  rebateRate?: number;
}

export interface PolymarketMarket {
  id: string;
  question: string;
  slug: string;
  conditionId: string;
  groupItemTitle?: string;
  outcomes: string[];
  outcomePrices: number[];
  clobTokenIds: string[];
  /** Token id of the "Yes" outcome (falls back to index 0). */
  yesTokenId?: string;
  noTokenId?: string;
  bestBid?: number;
  bestAsk?: number;
  lastTradePrice?: number;
  endDate?: number;
  closedTime?: number;
  active: boolean;
  closed: boolean;
  negRisk: boolean;
  description: string;
  resolutionSource: string;
  feesEnabled: boolean;
  feeSchedule?: PolymarketFeeSchedule;
  feeType?: string;
  tickSize?: number;
  minOrderSize?: number;
  volume?: number;
  liquidity?: number;
  raw: Record<string, unknown>;
}

export interface PolymarketEvent {
  id: string;
  slug: string;
  title: string;
  description: string;
  endDate?: number;
  closed: boolean;
  negRisk: boolean;
  markets: PolymarketMarket[];
  raw: Record<string, unknown>;
}

export function parseMarket(m: Record<string, unknown>): PolymarketMarket {
  const outcomes = jsonArr<string>(m.outcomes);
  const tokens = jsonArr<string>(m.clobTokenIds).map(String);
  const yesIdx = outcomes.findIndex((o) => o.toLowerCase() === "yes");
  const noIdx = outcomes.findIndex((o) => o.toLowerCase() === "no");
  const fs = m.feeSchedule as Record<string, unknown> | null | undefined;
  return {
    id: String(m.id),
    question: String(m.question ?? ""),
    slug: String(m.slug ?? ""),
    conditionId: String(m.conditionId ?? ""),
    groupItemTitle: (m.groupItemTitle as string | undefined) || undefined,
    outcomes,
    outcomePrices: jsonArr<string>(m.outcomePrices).map(Number),
    clobTokenIds: tokens,
    yesTokenId: tokens[yesIdx >= 0 ? yesIdx : 0],
    noTokenId: tokens[noIdx >= 0 ? noIdx : 1],
    bestBid: num(m.bestBid),
    bestAsk: num(m.bestAsk),
    lastTradePrice: num(m.lastTradePrice),
    endDate: ms(m.endDate),
    closedTime: ms(m.closedTime),
    active: Boolean(m.active),
    closed: Boolean(m.closed),
    negRisk: Boolean(m.negRisk),
    description: String(m.description ?? ""),
    resolutionSource: String(m.resolutionSource ?? ""),
    feesEnabled: Boolean(m.feesEnabled),
    feeSchedule: fs
      ? { rate: num(fs.rate) ?? 0, exponent: num(fs.exponent) ?? 1, takerOnly: fs.takerOnly !== false, rebateRate: num(fs.rebateRate) }
      : undefined,
    feeType: (m.feeType as string | undefined) ?? undefined,
    tickSize: num(m.orderPriceMinTickSize),
    minOrderSize: num(m.orderMinSize),
    volume: num(m.volumeNum) ?? num(m.volume),
    liquidity: num(m.liquidityNum) ?? num(m.liquidity),
    raw: m,
  };
}

function parseEvent(e: Record<string, unknown>): PolymarketEvent {
  return {
    id: String(e.id),
    slug: String(e.slug ?? ""),
    title: String(e.title ?? ""),
    description: String(e.description ?? ""),
    endDate: ms(e.endDate),
    closed: Boolean(e.closed),
    negRisk: Boolean(e.negRisk),
    markets: ((e.markets as Record<string, unknown>[] | undefined) ?? []).map(parseMarket),
    raw: e,
  };
}

export async function getEventBySlug(slug: string): Promise<PolymarketEvent | undefined> {
  const r = await fetchJson<Record<string, unknown>[]>(`${GAMMA_BASE}/events?slug=${encodeURIComponent(slug)}`);
  return r[0] ? parseEvent(r[0]) : undefined;
}

export interface ListEventsOpts {
  tagSlug?: string;
  closed?: boolean;
  limit?: number;
  offset?: number;
  /** Gamma sort field, e.g. "endDate", "volume". */
  order?: string;
  ascending?: boolean;
}

export async function listEvents(opts: ListEventsOpts = {}): Promise<PolymarketEvent[]> {
  const q = new URLSearchParams();
  if (opts.tagSlug) q.set("tag_slug", opts.tagSlug);
  if (opts.closed !== undefined) q.set("closed", String(opts.closed));
  q.set("limit", String(opts.limit ?? 100));
  if (opts.offset) q.set("offset", String(opts.offset));
  if (opts.order) q.set("order", opts.order);
  if (opts.ascending !== undefined) q.set("ascending", String(opts.ascending));
  const r = await fetchJson<Record<string, unknown>[]>(`${GAMMA_BASE}/events?${q}`);
  return r.map(parseEvent);
}

// ---------- CLOB books ----------

export interface ClobBookResponse {
  market?: string;
  asset_id: string;
  timestamp?: string;
  hash?: string;
  bids?: { price: string; size: string }[];
  asks?: { price: string; size: string }[];
  tick_size?: string;
  min_order_size?: string;
  neg_risk?: boolean;
  last_trade_price?: string;
}

export interface PolymarketBook extends BinaryBook {
  /** Venue-reported time of the book's last update (ms). May be well before `ts`. */
  venueTs?: number;
}

/** Normalize a CLOB book of a YES token. Sorts explicitly; drops zero-size levels. ts = observation time. */
export function normalizePolymarketBook(r: ClobBookResponse, ts: number): PolymarketBook {
  const lv = (rows: { price: string; size: string }[] | undefined): Level[] =>
    (rows ?? []).map((x) => ({ price: Number(x.price), size: Number(x.size) })).filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.size > 0);
  return {
    venue: "polymarket",
    marketId: String(r.asset_id),
    ts,
    yesBids: lv(r.bids).sort((a, b) => b.price - a.price),
    yesAsks: lv(r.asks).sort((a, b) => a.price - b.price),
    venueTs: num(r.timestamp),
  };
}

/** Book for one token (pass the YES token id to get a YES-normalized book). ts = local receive time. */
export async function getBook(tokenId: string): Promise<PolymarketBook> {
  const r = await fetchJson<ClobBookResponse>(`${CLOB_BASE}/book?token_id=${encodeURIComponent(tokenId)}`);
  return normalizePolymarketBook(r, Date.now());
}

/** Batched books via POST /books (chunks of 50). Unknown/closed tokens are omitted from the result. */
export async function getBooks(tokenIds: string[]): Promise<PolymarketBook[]> {
  const out: PolymarketBook[] = [];
  for (let i = 0; i < tokenIds.length; i += BOOKS_BATCH_SIZE) {
    const chunk = tokenIds.slice(i, i + BOOKS_BATCH_SIZE);
    const text = await postJson(`${CLOB_BASE}/books`, chunk.map((token_id) => ({ token_id })));
    const ts = Date.now();
    for (const r of JSON.parse(text) as ClobBookResponse[]) out.push(normalizePolymarketBook(r, ts));
  }
  return out;
}

/**
 * lib/http.ts only supports GET, so this mirrors its retry policy (429/5xx/network → exponential backoff).
 * It does not share http.ts's per-host throttle; callers issue at most a few POSTs per cycle.
 */
async function postJson(url: string, body: unknown, retries = 4): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": "research-client/0.1", "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      if (res.ok) return await res.text();
      lastErr = new Error(`HTTP ${res.status} POST ${url}: ${(await res.text()).slice(0, 200)}`);
      if (res.status !== 429 && res.status < 500) throw lastErr;
    } catch (e) {
      lastErr = e;
      if (e instanceof Error && /^HTTP 4\d\d/.test(e.message) && !e.message.startsWith("HTTP 429")) throw e;
    }
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

// ---------- Price history ----------

/**
 * Price history for a token as Bars (close = p, ts = t*1000). Ranges longer than 15 days are chunked.
 * `p` is Polymarket's displayed price series (not a bid/ask), so bidClose/askClose are not set.
 */
export async function getPriceHistory(tokenId: string, startMs: number, endMs: number, fidelityMinutes: number): Promise<Bar[]> {
  const startS = Math.floor(startMs / 1000);
  const endS = Math.ceil(endMs / 1000);
  const byTs = new Map<number, Bar>();
  for (let s = startS; s < endS; s += MAX_HISTORY_RANGE_S) {
    const e = Math.min(endS, s + MAX_HISTORY_RANGE_S);
    const q = new URLSearchParams({ market: tokenId, startTs: String(s), endTs: String(e), fidelity: String(fidelityMinutes) });
    const r = JSON.parse(await fetchText(`${CLOB_BASE}/prices-history?${q}`)) as { history?: { t: number; p: number }[]; error?: string };
    if (r.error) throw new Error(`prices-history ${tokenId}: ${r.error}`);
    for (const h of r.history ?? []) {
      const p = Number(h.p);
      if (Number.isFinite(p)) byTs.set(h.t * 1000, { ts: h.t * 1000, close: p });
    }
  }
  return [...byTs.values()].sort((a, b) => a.ts - b.ts);
}

// ---------------------------------------------------------------------------------------------
// Trades (data-api v2). No time filters exist: results are newest-first and paged with a cursor.
// `side` is the TAKER's side for the token in `token_id` / `outcome`. A taker SELL of YES at p proves a YES bid ≥ p
// existed at that moment; a taker BUY of YES at p proves a YES ask ≤ p. A taker BUY of NO at q is a YES sell at 1 − q.
// ---------------------------------------------------------------------------------------------
export const DATA_API_BASE = "https://data-api.polymarket.com/v2";

export interface PolymarketTrade {
  ts: number; // ms
  tokenId: string;
  outcome: string; // "Yes" | "No"
  side: "BUY" | "SELL";
  price: number;
  size: number;
  txHash: string;
}

/** Page backwards from now until trades older than `sinceMs` are reached (or `maxPages`). Newest-first output. */
export async function getTrades(conditionId: string, sinceMs: number, maxPages = 500): Promise<PolymarketTrade[]> {
  const out: PolymarketTrade[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const url = `${DATA_API_BASE}/trades?conditionId=${conditionId}&limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const r = await fetchJson<{ data: Record<string, unknown>[]; pagination?: { has_more?: boolean; next_cursor?: string } }>(url);
    for (const t of r.data ?? []) {
      out.push({
        ts: Number(t.timestamp) * 1000,
        tokenId: String(t.token_id),
        outcome: String(t.outcome),
        side: String(t.side) as "BUY" | "SELL",
        price: Number(t.price),
        size: Number(t.size),
        txHash: String(t.transaction_hash),
      });
    }
    const oldest = out.at(-1)?.ts ?? 0;
    if (!r.pagination?.has_more || !r.pagination.next_cursor || oldest < sinceMs) break;
    cursor = r.pagination.next_cursor;
  }
  return out.filter((t) => t.ts >= sinceMs);
}
