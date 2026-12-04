/**
 * Would a resting order that SELLS a long shot have been filled, and what did it earn? (Read-only research: these are
 * hypothetical orders scored against recorded books and the public trade tape; nothing here places an order.)
 *
 * Background: takers who buy 1 to 10 cent contracts on Kalshi lose about 2.2 cents a contract, far more than the fee
 * (reports/ideas-gemini.md). That money goes to whoever was resting on the other side. Whether a newcomer can collect
 * it depends on the queue: a new order joins BEHIND everything already displayed at that price.
 *
 * THE RULE BELOW WAS FIXED ON 2026-12-04, BEFORE ANY RECORDED BOOK WAS LOOKED AT. Do not change the constants after
 * looking at results; add a new, separately reported variant instead.
 *   1. Eligible market at a snapshot: the long-shot side's best ask is between MIN_PRICE and MAX_PRICE inclusive.
 *      "Sell YES" when the YES ask is that cheap; "sell NO" when the YES bid is at or above 1 - MAX_PRICE (the NO
 *      side is the long shot). A market can be eligible on one side only.
 *   2. Post ORDER_SIZE contracts at the best ask of the long shot, behind the size displayed there at the snapshot.
 *   3. The order rests ORDER_LIFE_MS, then is cancelled. One order per market at a time: the next one is posted at
 *      the first snapshot after the previous one expired.
 *   4. Fills come only from public trades after the snapshot was received: a taker buying the long shot at our price
 *      first eats the queue ahead of us, then us. A taker paying MORE than our price means our level was swept: we
 *      are filled in full. Cancellations ahead of us are never assumed (the queue shrinks only by trades).
 *   5. Filled contracts are held to settlement. No maker fee is charged only where the series' fee type is
 *      "quadratic"; other series are excluded.
 */
export const MIN_PRICE = 0.01;
export const MAX_PRICE = 0.1;
export const ORDER_SIZE = 100;
export const ORDER_LIFE_MS = 30 * 60_000;

export interface Trade {
  ts: number;
  /** YES price of the trade, dollars. */
  yesPrice: number;
  count: number;
  takerSide: "yes" | "no";
}

export interface PostedOrder {
  /** sellYes: we rest on the YES ask at `yesPrice`. sellNo: we rest on the YES bid at `yesPrice` (selling NO at 1 − yesPrice). */
  side: "sellYes" | "sellNo";
  yesPrice: number;
  queueAhead: number;
  size: number;
  postedAt: number;
  expiresAt: number;
}

const cents = (x: number) => Math.round(x * 100);

/** Which side (if any) is a long shot at this top of book. Sizes are the displayed sizes at the best bid and ask. */
export function eligible(bestBid: { price: number; size: number } | undefined, bestAsk: { price: number; size: number } | undefined, postedAt: number): PostedOrder | null {
  const lo = cents(MIN_PRICE);
  const hi = cents(MAX_PRICE);
  if (bestAsk && cents(bestAsk.price) >= lo && cents(bestAsk.price) <= hi) {
    return { side: "sellYes", yesPrice: bestAsk.price, queueAhead: bestAsk.size, size: ORDER_SIZE, postedAt, expiresAt: postedAt + ORDER_LIFE_MS };
  }
  if (bestBid && cents(1 - bestBid.price) >= lo && cents(1 - bestBid.price) <= hi) {
    return { side: "sellNo", yesPrice: bestBid.price, queueAhead: bestBid.size, size: ORDER_SIZE, postedAt, expiresAt: postedAt + ORDER_LIFE_MS };
  }
  return null;
}

/** Contracts of the order filled by the tape under rule 4. Trades may be in any order. */
export function queueFill(order: PostedOrder, trades: readonly Trade[]): { filled: number; firstFillTs?: number } {
  const want = order.side === "sellYes" ? "yes" : "no";
  const p = cents(order.yesPrice);
  let ahead = order.queueAhead;
  let filled = 0;
  let firstFillTs: number | undefined;
  const live = trades.filter((t) => t.ts > order.postedAt && t.ts <= order.expiresAt && t.takerSide === want).sort((a, b) => a.ts - b.ts);
  for (const t of live) {
    if (filled >= order.size) break;
    const tp = cents(t.yesPrice);
    const through = order.side === "sellYes" ? tp > p : tp < p;
    let take = 0;
    if (through) take = order.size - filled;
    else if (tp === p) {
      const eaten = Math.min(ahead, t.count);
      ahead -= eaten;
      take = Math.min(t.count - eaten, order.size - filled);
    }
    if (take > 0) {
      filled += take;
      firstFillTs ??= t.ts;
    }
  }
  return { filled, firstFillTs };
}

/** Profit in dollars of `filled` contracts held to settlement (no maker fee: rule 5). */
export function settle(order: PostedOrder, filled: number, result: "yes" | "no"): number {
  const yes = result === "yes" ? 1 : 0;
  // sellYes: receive yesPrice, owe 1 if YES. sellNo (= buy YES at yesPrice): pay yesPrice, receive 1 if YES.
  return order.side === "sellYes" ? filled * (order.yesPrice - yes) : filled * (yes - order.yesPrice);
}

/** Dollars at risk (collateral) for `filled` contracts. */
export function collateral(order: PostedOrder, filled: number): number {
  return order.side === "sellYes" ? filled * (1 - order.yesPrice) : filled * order.yesPrice;
}

/** Mean of per-cluster sums over the number of observations, with a cluster-robust standard error. */
export function clusteredMean(rows: readonly { cluster: string; value: number; weight: number }[]): { mean: number; se: number; clusters: number; weight: number } {
  const by = new Map<string, { v: number; w: number }>();
  for (const r of rows) {
    const c = by.get(r.cluster) ?? { v: 0, w: 0 };
    c.v += r.value;
    c.w += r.weight;
    by.set(r.cluster, c);
  }
  const W = [...by.values()].reduce((s, c) => s + c.w, 0);
  const V = [...by.values()].reduce((s, c) => s + c.v, 0);
  const G = by.size;
  if (!W || G < 2) return { mean: W ? V / W : NaN, se: NaN, clusters: G, weight: W };
  const mean = V / W;
  // Ratio estimator: residual of each cluster's total against mean × its weight.
  const ss = [...by.values()].reduce((s, c) => s + (c.v - mean * c.w) ** 2, 0);
  return { mean, se: Math.sqrt((G / (G - 1)) * ss) / W, clusters: G, weight: W };
}
