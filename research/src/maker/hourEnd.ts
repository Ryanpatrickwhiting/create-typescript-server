/**
 * Same-fixing hedge between a Kalshi 15-minute "up or down" contract and the hourly threshold contracts that close at
 * the same instant on the same closing average (read-only research; nothing here places an order).
 *
 * Two contracts on one settlement value V with thresholds L < H: YES on the lower one pays when V is above L, NO on
 * the higher one pays when V is not above H. Every V is above L or not above H (or both), so the two legs together pay
 * at least $1, and $2 when V lands between the thresholds. The pair is worth buying when YES(L) + NO(H) + fees < $1.
 *
 * THE RULE BELOW WAS FIXED ON 2026-12-04, BEFORE ANY RECORDED BOOK WAS LOOKED AT. Do not change the constants after
 * looking at results; add a new, separately reported variant instead.
 *   1. At a snapshot, take the size-maximal fill on displayed depth after Kalshi's taker fee on each leg.
 *   2. It is a candidate only if that fill nets at least MIN_NET dollars.
 *   3. It counts only if the SAME number of contracts still nets at least MIN_NET in every one of three re-pricings
 *      against the first snapshot at least RECHECK_MS later: both legs at the later prices, and each leg alone at the
 *      later prices with the other at the earlier ones (one leg filled, the other late). A leg that no longer has the
 *      depth counts as a failure.
 *   4. Consecutive qualifying snapshots of the same pair are one episode; the episode is valued at its first snapshot's
 *      worst re-pricing.
 */
import { evaluateDirection, buyLadder, LadderWalker } from "../arb/engine.js";
import { orderFee } from "../venues/fees.js";
import type { BinaryBook, ContractPair, FeeModel } from "../types.js";

export const MIN_NET = 20;
export const RECHECK_MS = 1000;
/** Thresholds closer than this are treated as equal and never paired (prices are quoted to the cent). */
export const MIN_STRIKE_GAP = 0.005;

export interface Threshold {
  ticker: string;
  strike: number;
}

/** The `perSide` hourly strikes nearest the 15-minute target on each side, nearest first. */
export function pickStrikes(target: number, hourly: readonly Threshold[], perSide = 3): { below: Threshold[]; above: Threshold[] } {
  const ok = hourly.filter((h) => Number.isFinite(h.strike));
  const below = ok.filter((h) => h.strike <= target - MIN_STRIKE_GAP).sort((a, b) => b.strike - a.strike).slice(0, perSide);
  const above = ok.filter((h) => h.strike >= target + MIN_STRIKE_GAP).sort((a, b) => a.strike - b.strike).slice(0, perSide);
  return { below, above };
}

export interface HedgeFill {
  contracts: number;
  /** Premium paid for YES on the lower threshold and NO on the higher one, dollars, before fees. */
  costLow: number;
  costHigh: number;
  fees: number;
  net: number;
}

/** Size-maximal profitable fill buying YES on `low` and NO on `high` against displayed depth. null if none. */
export function hedgeFill(low: BinaryBook, high: BinaryBook, feeLow: FeeModel, feeHigh: FeeModel, maxContracts = Infinity): HedgeFill | null {
  const pair: ContractPair = {
    id: `${low.marketId}|${high.marketId}`,
    topic: "crypto",
    a: { venue: "kalshi", marketId: low.marketId, label: "lower threshold" },
    b: { venue: "kalshi", marketId: high.marketId, label: "higher threshold" },
    settlesAt: Math.max(low.ts, high.ts),
    resolution: "identical",
    rationale: "same settlement value, lower and higher threshold",
    resolutionDifferences: [],
  };
  const f = evaluateDirection("yesA_noB", pair, low, high, feeLow, feeHigh, { maxContracts });
  if (!f) return null;
  return { contracts: f.contracts, costLow: f.vwapA * f.contracts, costHigh: f.vwapB * f.contracts, fees: f.fees, net: f.netProfit };
}

/** Premium plus taker fee for buying exactly `n` contracts of one side; null when the displayed depth is short. */
export function legCost(book: BinaryBook, side: "YES" | "NO", n: number, fee: FeeModel): number | null {
  const ladder = buyLadder(book, side);
  const depth = ladder.reduce((s, l) => s + l.size, 0);
  if (n <= 0 || depth + 1e-9 < n) return null;
  const w = new LadderWalker(ladder);
  w.take(n);
  return w.cost + orderFee(fee, w.fills());
}

export interface Recheck {
  /** Net with both legs at the later books. */
  bothLater: number | null;
  /** YES(low) filled at the earlier book, NO(high) at the later one. */
  highLate: number | null;
  /** NO(high) filled at the earlier book, YES(low) at the later one. */
  lowLate: number | null;
  /** Smallest of the three; null if any leg lost its depth. */
  worst: number | null;
}

/** Re-price a fixed size against the next books (rule 3). */
export function recheck(n: number, lowNow: BinaryBook, highNow: BinaryBook, lowNext: BinaryBook, highNext: BinaryBook, feeLow: FeeModel, feeHigh: FeeModel): Recheck {
  const l0 = legCost(lowNow, "YES", n, feeLow);
  const h0 = legCost(highNow, "NO", n, feeHigh);
  const l1 = legCost(lowNext, "YES", n, feeLow);
  const h1 = legCost(highNext, "NO", n, feeHigh);
  const net = (a: number | null, b: number | null) => (a === null || b === null ? null : n - a - b);
  const bothLater = net(l1, h1);
  const highLate = net(l0, h1);
  const lowLate = net(l1, h0);
  const worst = bothLater === null || highLate === null || lowLate === null ? null : Math.min(bothLater, highLate, lowLate);
  return { bothLater, highLate, lowLate, worst };
}

/** Does a candidate count under the pre-declared rule? */
export function counts(fill: HedgeFill | null, r: Recheck | null): boolean {
  return !!fill && fill.net >= MIN_NET && !!r && r.worst !== null && r.worst >= MIN_NET;
}
