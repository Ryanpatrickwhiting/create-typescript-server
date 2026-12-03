/**
 * Polymarket US (polymarket.us, operated by QCX LLC, a CFTC-regulated exchange) — public, read-only market data.
 *
 * This is a different venue from international Polymarket (`polymarket.ts`): separate order books, separate market
 * identifiers (slugs), USD-settled contracts and exchange-determined resolution. See reports/access.md.
 *
 * Endpoints used (unauthenticated GET, verified 2026-12-02):
 *   GET {base}/v1/events/slug/{eventSlug}      → { event: { markets: [{ slug, question, description, endDate, active, closed }] } }
 *   GET {base}/v1/markets/{marketSlug}/book    → { marketData: { marketSlug, bids: [{ px: { value }, qty }], offers: [...], state } }
 * A market's book is quoted for its "long" side, which is the YES outcome named by the market slug
 * (e.g. rdc-usfed-fomc-2026-12-09-hike25 = "25 bps increase"). There is no batch book endpoint, so one request is
 * made per market.
 */
import type { BinaryBook, Level } from "../types.js";
import { fetchJson, fetchWithHeaders } from "../lib/http.js";

export const POLYMARKET_US_BASE = "https://gateway.polymarket.us";

export interface PolymarketUsBookResponse {
  marketData?: {
    marketSlug?: string;
    bids?: { px?: { value?: string }; qty?: string }[];
    offers?: { px?: { value?: string }; qty?: string }[];
    state?: string;
  };
}

export interface PolymarketUsBook extends BinaryBook {
  /** Exchange market state, e.g. MARKET_STATE_OPEN. */
  state?: string;
  /** Local receive time, UTC ms (set by getBook, whose ts is the earlier time the CDN stored the copy). */
  receivedTs?: number;
  /** Seconds the copy had been in the CDN cache when received; null if the headers did not say. */
  cacheAgeS?: number | null;
}

/** Normalize a Polymarket US book to the YES side. Sorts explicitly; drops zero-size and out-of-range levels. */
export function normalizePolymarketUsBook(slug: string, r: PolymarketUsBookResponse, ts: number): PolymarketUsBook {
  const md = r.marketData;
  if (!md) throw new Error(`polymarket_us:${slug} response has no marketData`);
  const lv = (rows: { px?: { value?: string }; qty?: string }[] | undefined): Level[] =>
    (rows ?? [])
      .map((x) => ({ price: Number(x.px?.value), size: Number(x.qty) }))
      .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.size > 0 && l.price > 0 && l.price < 1);
  return {
    venue: "polymarket_us",
    marketId: slug,
    ts,
    yesBids: lv(md.bids).sort((a, b) => b.price - a.price),
    yesAsks: lv(md.offers).sort((a, b) => a.price - b.price),
    state: md.state,
  };
}

/**
 * Book for one market slug. The gateway serves /book and /bbo through a CDN cache with
 * `cache-control: public, max-age=30` (measured 2026-12-03 with scripts/book-freshness.mjs: the payload changed
 * exactly every 30.2 s while Kalshi's book changed about 3 times a second), so the quotes are up to 30 s older than
 * the moment they are received.
 *
 * ts = the time the CDN stored the copy (its Last-Modified stamp, whole seconds), i.e. the time of the quotes, so
 * that skew checks against other venues' books are honest and two reads of the same cached copy carry the same ts.
 * If the headers are missing or implausible, ts falls back to the receive time. receivedTs is always the receive
 * time. (Until 2026-12-03 this function returned ts = receive time; snapshots stored before the cut-over noted in
 * reports/structural-scan.md therefore show quotes up to 30 s older than their ts.)
 */
export async function getBook(slug: string): Promise<PolymarketUsBook> {
  const { text, headers } = await fetchWithHeaders(`${POLYMARKET_US_BASE}/v1/markets/${encodeURIComponent(slug)}/book`, { retries: 2, timeoutMs: 15_000 });
  const receivedTs = Date.now();
  const info = cacheInfo(headers);
  const book = normalizePolymarketUsBook(slug, JSON.parse(text) as PolymarketUsBookResponse, quoteTs(receivedTs, info));
  return { ...book, receivedTs, cacheAgeS: info.ageS };
}

/** Time of the quotes in a gateway response received at receivedTs: when the CDN stored the copy, if that is plausible. */
export function quoteTs(receivedTs: number, info: { ageS: number | null; storedTs: number | null }): number {
  // Plausible = not in the future by more than clock jitter, and not older than a few cache lifetimes.
  if (info.storedTs !== null && info.storedTs <= receivedTs + 2_000 && receivedTs - info.storedTs <= 120_000) return Math.min(info.storedTs, receivedTs);
  if (info.ageS !== null && info.ageS >= 0 && info.ageS <= 120) return receivedTs - info.ageS * 1000;
  return receivedTs;
}

export interface PolymarketUsCachedBook {
  book: PolymarketUsBook;
  /** Seconds the response had been in the CDN cache (Age header); 0 when the CDN fetched it for this request; null if unknown. */
  ageS: number | null;
  /** cf-cache-status: HIT (served from cache), MISS / EXPIRED / REVALIDATED (fetched from the origin for this request), ... */
  cacheStatus: string | null;
  /** max-age of the response in seconds, null if absent. */
  maxAgeS: number | null;
  /** When the CDN stored the copy (Last-Modified), ms since epoch; null if absent. */
  storedTs: number | null;
  /** The exchange's own timestamp in the payload (marketData.transactTime), ms since epoch; null if absent. */
  transactTs: number | null;
}

/** Interpret the CDN cache headers of a gateway response. */
export function cacheInfo(headers: { get(name: string): string | null }): { ageS: number | null; cacheStatus: string | null; maxAgeS: number | null; storedTs: number | null } {
  const cacheStatus = headers.get("cf-cache-status");
  const ageHeader = headers.get("age");
  const fromOrigin = cacheStatus !== null && ["MISS", "EXPIRED", "REVALIDATED", "DYNAMIC", "BYPASS"].includes(cacheStatus);
  // The CDN stamps Last-Modified with the second it stored the copy; the payload changes exactly when that stamp
  // does (measured 2026-12-03), so Date - Last-Modified is the age. The Age header runs a few seconds ahead of it
  // and is absent in the first second, so it is only the fallback.
  const date = Date.parse(headers.get("date") ?? ""), stored = Date.parse(headers.get("last-modified") ?? "");
  const ageS = Number.isFinite(date) && Number.isFinite(stored) ? Math.max(0, Math.round((date - stored) / 1000))
    : ageHeader !== null && Number.isFinite(Number(ageHeader)) ? Number(ageHeader) : fromOrigin ? 0 : null;
  const m = /max-age=(\d+)/.exec(headers.get("cache-control") ?? "");
  return { ageS, cacheStatus, maxAgeS: m ? Number(m[1]) : null, storedTs: Number.isFinite(stored) ? stored : null };
}

/**
 * Book for one market slug together with how stale the CDN copy was. One attempt, no retries (timing matters).
 * Unlike getBook, book.ts here is the local RECEIVE time; the staleness is in ageS.
 */
export async function getBookWithCacheInfo(slug: string): Promise<PolymarketUsCachedBook> {
  const { text, headers } = await fetchWithHeaders(`${POLYMARKET_US_BASE}/v1/markets/${encodeURIComponent(slug)}/book`, { retries: 0, timeoutMs: 8_000 });
  const body = JSON.parse(text) as PolymarketUsBookResponse & { marketData?: { transactTime?: string } };
  const tt = Date.parse(body.marketData?.transactTime ?? "");
  return { book: normalizePolymarketUsBook(slug, body, Date.now()), ...cacheInfo(headers), transactTs: Number.isFinite(tt) ? tt : null };
}

export interface PolymarketUsBooksResult {
  books: PolymarketUsBook[];
  /** One entry per slug whose request failed. */
  errors: { slug: string; message: string }[];
}

/**
 * Books for many slugs, one request each. lib/http.ts spaces requests per host, so the books of one call are
 * spread over roughly slugs × spacing; each book carries its own receive time.
 */
export async function getBooks(slugs: string[]): Promise<PolymarketUsBooksResult> {
  const books: PolymarketUsBook[] = [];
  const errors: { slug: string; message: string }[] = [];
  await Promise.all(
    slugs.map(async (slug) => {
      try {
        books.push(await getBook(slug));
      } catch (e) {
        errors.push({ slug, message: e instanceof Error ? e.message.slice(0, 160) : String(e) });
      }
    }),
  );
  return { books, errors };
}

export interface PolymarketUsMarket {
  slug: string;
  question: string;
  description: string;
  endDate?: string;
  active?: boolean;
  closed?: boolean;
}

/** Markets of an event, by event slug. */
export async function getEventMarkets(eventSlug: string): Promise<PolymarketUsMarket[]> {
  const r = await fetchJson<{ event?: { markets?: Record<string, unknown>[] } }>(`${POLYMARKET_US_BASE}/v1/events/slug/${encodeURIComponent(eventSlug)}`);
  return (r.event?.markets ?? []).map((m) => ({
    slug: String(m.slug),
    question: String(m.question ?? ""),
    description: String(m.description ?? ""),
    endDate: m.endDate == null ? undefined : String(m.endDate),
    active: m.active == null ? undefined : Boolean(m.active),
    closed: m.closed == null ? undefined : Boolean(m.closed),
  }));
}
