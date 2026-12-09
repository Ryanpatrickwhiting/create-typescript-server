import { K, U, PublicData, Stop } from "./public.js";
import { normalizePolymarketUsBook, cacheInfo, type PolymarketUsBookResponse } from "../venues/polymarketUs.js";
import type { Quote } from "../makertaker/rules.js";
import type { Level } from "../types.js";
export type Venue = "kalshi" | "pmus";

export interface Snapshot extends Quote {
  venue: Venue;
  id: string;
  t0: number;
  t1: number;
  slot: number;
}
type Rows = [
  string,
  string
][] | null;
interface KBook {
  ticker: string;
  orderbook_fp?: {
    yes_dollars?: Rows;
    no_dollars?: Rows;
  };
}
export const top = (rows: Level[]) => rows.filter(l => l.price > 0 && l.price < 1 && l.size > 0 && Number.isFinite(l.size))
  .sort((a, b) => b.price - a.price).slice(0, 10);
export const kalshiSide = (rows: Rows | undefined) => top((rows ?? []).map(([p, s]) => ({ price: Number(p), size: Number(s) })));

export async function kalshiBooks(h: PublicData, ids: string[], slot: number) {
  if (!ids.length || ids.length > 99)
    throw Error("Expected 1 to 99 Kalshi tickers");
  const { body, t0, t1 } = await h.json<{
    orderbooks: KBook[];
  }>(K + "/markets/orderbooks?" + new URLSearchParams(ids.map(t => ["tickers", t])));
  if (!Array.isArray(body.orderbooks))
    throw Error("Missing orderbooks");
  return body.orderbooks.filter(b => ids.includes(b.ticker) && b.orderbook_fp && "yes_dollars" in b.orderbook_fp && "no_dollars" in b.orderbook_fp)
    .map(b => ({ venue: "kalshi" as const, id: b.ticker, t0, t1, slot, time: t0, YES: kalshiSide(b.orderbook_fp?.yes_dollars), NO: kalshiSide(b.orderbook_fp?.no_dollars) }));
}

export async function usBook(h: PublicData, id: string, slot: number): Promise<Snapshot> {
  const { body, t0, t1, headers } = await h.json<PolymarketUsBookResponse>(U + "/v1/markets/" + encodeURIComponent(id) + "/book");
  const cache = cacheInfo(headers);
  if (body.marketData?.marketSlug !== id || body.marketData.state !== "MARKET_STATE_OPEN")
    throw Error("Wrong market or closed book");
  const time = cache.storedTs ?? (cache.ageS === null ? NaN : t1 - cache.ageS * 1000);
  if (!Number.isFinite(time) || time > t1 + 2000)
    throw Error("Unverified quote timestamp");
  const b = normalizePolymarketUsBook(id, body, t1);
  return { venue: "pmus", id, t0, t1, time: Math.min(t1, time), slot, YES: top(b.yesBids), NO: top(b.yesAsks.map(l => ({ price: Math.round((1 - l.price) * 1e8) / 1e8, size: l.size }))) };
}

export async function snapshot(h: PublicData, pairs: {
  ticker: string;
  slug: string;
}[], slot: number, write: (s: Snapshot) => void, error: (venue: Venue, ids: string[], reason: string) => void, active: () => boolean) {
  const ks = [...new Set(pairs.map(p => p.ticker))], us = [...new Set(pairs.map(p => p.slug))];
  // Send the two venues independently. Each venue has one strictly sequential request stream.
  const results = await Promise.allSettled([
    (async () => {
      for (let i = 0; i < ks.length && active(); i += 99) {
        const ids = ks.slice(i, i + 99);
        let books: Snapshot[];
        try {
          books = await kalshiBooks(h, ids, slot);
        }
        catch (e) {
          if (e instanceof Stop)
            throw e;
          error("kalshi", ids, String(e));
          continue;
        }
        books.forEach(write);
        const missing = ids.filter(id => !books.some(s => s.id === id));
        if (missing.length)
          error("kalshi", missing, "book absent from batch");
      }
    })(),
    (async () => {
      for (const id of us) {
        if (!active())
          break;
        let book: Snapshot;
        try {
          book = await usBook(h, id, slot);
        }
        catch (e) {
          if (e instanceof Stop)
            throw e;
          error("pmus", [id], String(e));
          continue;
        }
        write(book);
      }
    })(),
  ]);
  for (const result of results)
    if (result.status === "rejected")
      throw result.reason;
}
