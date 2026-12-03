/**
 * Executable cross-venue arbitrage on matched binary contracts.
 *
 * For a pair (a, b) that should resolve identically (YES_a ⇔ YES_b, or YES_a ⇔ NO_b if b.inverted),
 * there are two riskless-if-rules-match trades, each paying exactly $1 per contract pair at settlement:
 *   "yesA_noB": buy YES on a (lift a's YES asks) + buy NO on b (= hit b's YES bids; NO price = 1 − yesBid)
 *   "noA_yesB": buy NO on a + buy YES on b
 * (With b inverted, "NO on b" and "YES on b" swap, since b's YES already corresponds to a's NO.)
 *
 * We walk both books level by level and keep adding size while the MARGINAL contract is profitable after fees,
 * so the result is the size-maximal profitable fill against displayed depth at that instant — not a midpoint gap.
 *
 * What this deliberately does NOT model (reported as caveats, not silently assumed away):
 *  - resolution mismatch risk (pair.resolution !== "identical") — callers should filter or flag;
 *  - latency / the book moving between the two legs (legging risk);
 *  - deposit/withdrawal costs and transfer time between venues; position limits; KYC/jurisdiction.
 */
import type { BinaryBook, ContractPair, FeeModel, Level } from "../types.js";
import { orderFee } from "../venues/fees.js";

export type Direction = "yesA_noB" | "noA_yesB";

export interface ArbFill {
  direction: Direction;
  contracts: number;
  /** Total premium paid on both legs, dollars (excluding fees). */
  cost: number;
  fees: number;
  /** contracts × $1 payout − cost − fees */
  netProfit: number;
  /** netProfit / (cost + fees) */
  netReturn: number;
  /** Simple annualization: netReturn × 365 / daysToSettlement. null if settlement is < 1 hour away. */
  annualizedReturn: number | null;
  daysToSettlement: number;
  /** Best (first-contract) gross edge in dollars: 1 − priceLegA − priceLegB, before fees. */
  topOfBookGrossEdge: number;
  /** Volume-weighted average prices paid on each leg. */
  vwapA: number;
  vwapB: number;
  legA: { side: "YES" | "NO"; levelsUsed: number };
  legB: { side: "YES" | "NO"; levelsUsed: number };
}

export interface ArbOptions {
  /** Cap on contracts per trade (e.g. to respect position limits). Default Infinity. */
  maxContracts?: number;
  /** Max chunk size when walking depth. Default: whole price levels. Use a small step to find intra-level optima. */
  step?: number;
  /** Max allowed |tsA − tsB| in ms between the two book snapshots; otherwise return null. Default 10s. */
  maxSkewMs?: number;
  /** Evaluation time (for days to settlement). Default: max(book timestamps). */
  now?: number;
  /** Also evaluate directions listed in pair.unsafeDirections (basis trades, not arbitrage). Default false. */
  includeUnsafe?: boolean;
}

/** Price ladder for BUYING one side of a binary: YES uses yesAsks; NO uses yesBids mapped to 1 − bid. Best first. */
export function buyLadder(book: BinaryBook, side: "YES" | "NO"): Level[] {
  if (side === "YES") return book.yesAsks.filter((l) => l.size > 0).slice().sort((x, y) => x.price - y.price);
  return book.yesBids
    .filter((l) => l.size > 0)
    .map((l) => ({ price: round6(1 - l.price), size: l.size }))
    .sort((x, y) => x.price - y.price);
}

export const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Incrementally consumes a ladder and tracks cost. */
export class LadderWalker {
  private i = 0;
  private usedAtLevel = 0;
  private readonly taken: number[] = [];
  filled = 0;
  cost = 0;
  constructor(private readonly ladder: Level[]) {}
  /** Price of the next unit, or undefined if exhausted. */
  nextPrice(): number | undefined {
    return this.ladder[this.i]?.price;
  }
  /** Remaining size at current level. */
  remainingAtLevel(): number {
    const l = this.ladder[this.i];
    return l ? l.size - this.usedAtLevel : 0;
  }
  take(qty: number): void {
    let left = qty;
    while (left > 1e-9) {
      const l = this.ladder[this.i];
      if (!l) throw new Error("ladder exhausted");
      const q = Math.min(left, l.size - this.usedAtLevel);
      this.cost += q * l.price;
      this.taken[this.i] = (this.taken[this.i] ?? 0) + q;
      this.usedAtLevel += q;
      this.filled += q;
      left -= q;
      if (l.size - this.usedAtLevel <= 1e-9) {
        this.i++;
        this.usedAtLevel = 0;
      }
    }
  }
  levelsUsed(): number {
    return this.i + (this.usedAtLevel > 0 ? 1 : 0);
  }
  /** What has been bought so far, one entry per price level touched. */
  fills(): Level[] {
    return this.taken.map((size, k) => ({ price: this.ladder[k].price, size }));
  }
}

/** True when YES on one leg corresponds to NO on the other (exactly one of the two refs is marked inverted). */
export const pairInverted = (pair: ContractPair): boolean => Boolean(pair.a.inverted) !== Boolean(pair.b.inverted);

export function sidesFor(direction: Direction, bInverted: boolean): { a: "YES" | "NO"; b: "YES" | "NO" } {
  const a: "YES" | "NO" = direction === "yesA_noB" ? "YES" : "NO";
  // We need leg B to pay when leg A does NOT. Non-inverted: opposite side. Inverted: same side.
  const opposite: "YES" | "NO" = a === "YES" ? "NO" : "YES";
  return { a, b: bInverted ? a : opposite };
}

/** Evaluate one direction. Returns null when no profitable contract exists. */
export function evaluateDirection(
  direction: Direction,
  pair: ContractPair,
  bookA: BinaryBook,
  bookB: BinaryBook,
  feeA: FeeModel,
  feeB: FeeModel,
  opts: ArbOptions = {},
): ArbFill | null {
  const { maxContracts = Infinity, step = Infinity } = opts;
  const sides = sidesFor(direction, pairInverted(pair));
  const wa = new LadderWalker(buyLadder(bookA, sides.a));
  const wb = new LadderWalker(buyLadder(bookB, sides.b));
  const pa0 = wa.nextPrice();
  const pb0 = wb.nextPrice();
  if (pa0 === undefined || pb0 === undefined) return null;
  const topEdge = round6(1 - pa0 - pb0);
  if (topEdge <= 0) return null;

  // Walk both books in chunks (whole price levels by default, or `step` contracts) while the marginal gross edge
  // 1 − pa − pb is positive; keep the cumulative size with the highest net profit after fees. Fees are evaluated on
  // the cumulative fill, each price level charged at its own price as the venues do (Kalshi rounds per order, so
  // profit can dip and recover — we therefore never stop early on a non-improving chunk, only when the gross edge
  // is gone or size is capped).
  let best: { n: number; costA: number; costB: number; fees: number; profit: number; levelsA: number; levelsB: number } | null = null;
  let n = 0;
  while (n < maxContracts) {
    const avail = Math.min(wa.remainingAtLevel(), wb.remainingAtLevel(), step, maxContracts - n);
    if (avail <= 1e-9) break;
    const pa = wa.nextPrice()!;
    const pb = wb.nextPrice()!;
    if (round6(1 - pa - pb) <= 0) break; // marginal gross edge gone (rounded: 1 − 0.43 − 0.57 is 1e-16 in floats)
    wa.take(avail);
    wb.take(avail);
    n += avail;
    const fees = orderFee(feeA, wa.fills()) + orderFee(feeB, wb.fills());
    const profit = n - wa.cost - wb.cost - fees;
    if (profit > 0 && (!best || profit > best.profit)) {
      best = { n, costA: wa.cost, costB: wb.cost, fees, profit, levelsA: wa.levelsUsed(), levelsB: wb.levelsUsed() };
    }
  }
  if (!best) return null;

  const now = opts.now ?? Math.max(bookA.ts, bookB.ts);
  const days = (pair.settlesAt - now) / 86_400_000;
  const cost = best.costA + best.costB;
  const netReturn = best.profit / (cost + best.fees);
  return {
    direction,
    contracts: best.n,
    cost,
    fees: best.fees,
    netProfit: best.profit,
    netReturn,
    annualizedReturn: days > 1 / 24 ? (netReturn * 365) / days : null,
    daysToSettlement: days,
    topOfBookGrossEdge: topEdge,
    vwapA: best.costA / best.n,
    vwapB: best.costB / best.n,
    legA: { side: sides.a, levelsUsed: best.levelsA },
    legB: { side: sides.b, levelsUsed: best.levelsB },
  };
}

/** Evaluate both directions; returns the profitable ones (0, 1, or — only if books are crossed weirdly — 2). */
export function findArb(
  pair: ContractPair,
  bookA: BinaryBook,
  bookB: BinaryBook,
  feeA: FeeModel,
  feeB: FeeModel,
  opts: ArbOptions = {},
): ArbFill[] {
  const maxSkew = opts.maxSkewMs ?? 10_000;
  if (Math.abs(bookA.ts - bookB.ts) > maxSkew) return [];
  const out: ArbFill[] = [];
  for (const d of ["yesA_noB", "noA_yesB"] as const) {
    if (!opts.includeUnsafe && pair.unsafeDirections?.includes(d)) continue;
    const f = evaluateDirection(d, pair, bookA, bookB, feeA, feeB, opts);
    if (f) out.push(f);
  }
  return out;
}

/** Gross (pre-fee) top-of-book edge for both directions — useful for "how close to arb" distributions. */
export function topOfBookEdges(pair: ContractPair, bookA: BinaryBook, bookB: BinaryBook): Record<Direction, number | null> {
  const res = {} as Record<Direction, number | null>;
  for (const d of ["yesA_noB", "noA_yesB"] as const) {
    const s = sidesFor(d, pairInverted(pair));
    const pa = buyLadder(bookA, s.a)[0]?.price;
    const pb = buyLadder(bookB, s.b)[0]?.price;
    res[d] = pa === undefined || pb === undefined ? null : round6(1 - pa - pb);
  }
  return res;
}

/**
 * Bucket-set arbitrage across an exhaustive, mutually exclusive set of outcomes (e.g. all FOMC decision buckets),
 * possibly mixing venues per bucket: buying YES on every bucket pays exactly $1. If the cheapest asks sum to < $1
 * after fees, that's an arb — but ONLY if both venues' bucket definitions partition outcomes identically.
 * Top-of-book only, with size = min displayed size across the chosen legs. Per bucket the venue with the lowest
 * ask INCLUDING its taker fee is chosen. Returns null for an empty set, a bucket with no ask, or books further
 * apart in time than maxSkewMs. scan.ts now uses the depth-walking evaluator in dominance.ts instead.
 */
export function bucketSetYesArb(
  buckets: { label: string; options: { book: BinaryBook; fee: FeeModel }[] }[],
  opts: { maxSkewMs?: number } = {},
): { sumAsk: number; fees: number; contracts: number; netPerContract: number; choice: { label: string; venue: string; ask: number }[] } | null {
  if (!buckets.length) return null;
  const stamps = buckets.flatMap((b) => b.options.map((o) => o.book.ts));
  if (stamps.length && Math.max(...stamps) - Math.min(...stamps) > (opts.maxSkewMs ?? 10_000)) return null;
  const choice: { label: string; venue: string; ask: number; allIn: number; size: number; fee: FeeModel }[] = [];
  for (const b of buckets) {
    let best: (typeof choice)[number] | null = null;
    for (const o of b.options) {
      const top = buyLadder(o.book, "YES")[0];
      if (!top) continue;
      const allIn = top.price + o.fee.fee(top.price, top.size, "taker") / top.size;
      if (!best || allIn < best.allIn) best = { label: b.label, venue: o.book.venue, ask: top.price, allIn, size: top.size, fee: o.fee };
    }
    if (!best) return null;
    choice.push(best);
  }
  const contracts = Math.min(...choice.map((c) => c.size));
  const sumAsk = choice.reduce((s, c) => s + c.ask, 0);
  const fees = choice.reduce((s, c) => s + c.fee.fee(c.ask, contracts, "taker"), 0);
  return {
    sumAsk: round6(sumAsk),
    fees,
    contracts,
    netPerContract: contracts > 0 ? (contracts * (1 - sumAsk) - fees) / contracts : 1 - sumAsk,
    choice: choice.map(({ label, venue, ask }) => ({ label, venue, ask })),
  };
}
