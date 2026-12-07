/**
 * "Follow the large bet" study: do large, aggressive purchases of a cheap side predict the outcome in Kalshi markets
 * whose answer a small group of people knows in advance (cabinet exits, nominations, pardons, appointments)?
 * Everything used is public: Kalshi's anonymous trade tape and its settlement results. No account, no order.
 *
 * RULE, FIXED ON 2026-12-07 BEFORE ANY TAPE FOR THIS STUDY WAS READ. Do not tune after seeing results; a variant
 * added later must be labelled as added later and cannot rescue a failed primary test.
 *
 * Universe: series in Kalshi's Politics category whose ticker matches UNIVERSE; their markets that settled yes or no
 *   with a close time on or after 2026-01-01 and at least MIN_VOLUME contracts traded.
 * Signal ("burst"): consecutive taker trades on the same side of one market, each within BURST_GAP_MS of the one
 *   before, whose combined cost is at least MIN_COST dollars and whose average price for the side bought is at most
 *   MAX_PRICE. Only the first burst per market and side in any 24 hours counts.
 * Entry for someone following it: the HIGHEST price paid for that side by anyone in the FOLLOW_MS after the burst
 *   ends (if nobody trades, the burst's own highest price plus one cent). This is deliberately the worst print, so a
 *   burst that is itself a reaction to public news earns about nothing instead of a fictitious gain.
 * Profit per contract: 1 if that side won, minus the entry price, minus Kalshi's taker fee 0.07 x p x (1 - p).
 * PASS only if all hold: at least 30 events with a signal; mean profit per contract above 2 cents with a t-statistic
 *   of 2.5 or more, clustered by event; and a positive mean in both halves of the signals ordered by time.
 * Comparison (reported, not part of the pass rule): the same entry rule applied to small bursts (cost under
 *   SMALL_COST dollars) at the same price cap in the same markets.
 */
export const UNIVERSE = /OUT$|PARDON|NOM|PICK|APPOINT|CHAIR|RESIGN|FIRE|LEAVE|CABINET|CONFIRM/;
export const MIN_VOLUME = 2000;
export const BURST_GAP_MS = 60_000;
export const MIN_COST = 500;
export const SMALL_COST = 50;
export const MAX_PRICE = 0.4;
export const FOLLOW_MS = 5 * 60_000;
export const TAKER_FEE = 0.07;

export interface Trade { ts: number; yesPrice: number; count: number; takerSide: "yes" | "no" }
export interface Burst { side: "yes" | "no"; start: number; end: number; contracts: number; cost: number; avgPrice: number; maxPrice: number }

const sidePrice = (t: Trade, side: "yes" | "no") => (side === "yes" ? t.yesPrice : 1 - t.yesPrice);

/** Group a time-sorted tape into runs of same-side taker trades no more than BURST_GAP_MS apart. */
export function bursts(trades: readonly Trade[]): Burst[] {
  const out: Burst[] = [];
  let cur: Burst | undefined;
  for (const t of trades) {
    const p = sidePrice(t, t.takerSide);
    if (cur && cur.side === t.takerSide && t.ts - cur.end <= BURST_GAP_MS) {
      cur.end = t.ts;
      cur.contracts += t.count;
      cur.cost += t.count * p;
      cur.maxPrice = Math.max(cur.maxPrice, p);
    } else {
      if (cur) out.push(cur);
      cur = { side: t.takerSide, start: t.ts, end: t.ts, contracts: t.count, cost: t.count * p, avgPrice: p, maxPrice: p };
    }
  }
  if (cur) out.push(cur);
  for (const b of out) b.avgPrice = b.contracts > 0 ? b.cost / b.contracts : b.avgPrice;
  return out;
}

/** Bursts that qualify by cost and price, keeping only the first per side in any 24 hours. */
export function signals(all: readonly Burst[], accept: (b: Burst) => boolean): Burst[] {
  const out: Burst[] = [];
  const last: Record<string, number> = {};
  for (const b of all) {
    if (b.avgPrice > MAX_PRICE || !accept(b)) continue;
    if (last[b.side] !== undefined && b.start - last[b.side] < 86_400_000) continue;
    last[b.side] = b.start;
    out.push(b);
  }
  return out;
}

/** The follower's entry price: the worst print for that side in the FOLLOW_MS after the burst. */
export function entryPrice(b: Burst, trades: readonly Trade[]): number {
  let worst = -1;
  for (const t of trades) {
    if (t.ts <= b.end) continue;
    if (t.ts > b.end + FOLLOW_MS) break;
    worst = Math.max(worst, sidePrice(t, b.side));
  }
  return worst < 0 ? Math.min(0.99, b.maxPrice + 0.01) : worst;
}

export function profitPerContract(entry: number, side: "yes" | "no", result: "yes" | "no"): number {
  return (side === result ? 1 : 0) - entry - TAKER_FEE * entry * (1 - entry);
}
