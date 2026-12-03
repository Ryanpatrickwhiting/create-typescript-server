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
import { fetchJson } from "../lib/http.js";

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

/** Book for one market slug. ts = local receive time. */
export async function getBook(slug: string): Promise<PolymarketUsBook> {
  const r = await fetchJson<PolymarketUsBookResponse>(`${POLYMARKET_US_BASE}/v1/markets/${encodeURIComponent(slug)}/book`, { retries: 2, timeoutMs: 15_000 });
  return normalizePolymarketUsBook(slug, r, Date.now());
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
