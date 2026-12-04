/**
 * Statistical bounds, fee helpers, and structural payoff bounds for breadth-universe studies.
 * Read-only research helpers.
 */
import { ceilCents, KALSHI_TAKER_COEF } from "../venues/fees.js";

/** Clamp probability/price to [0, 1]. */
export function clamp01(p: number): number {
  return Math.min(1, Math.max(0, p));
}

/** Unrounded per-contract Kalshi taker fee: feeMultiplier * 0.07 * p * (1 - p). */
export function kalshiUnitTakerFee(price: number, feeMultiplier = 1): number {
  const p = clamp01(price);
  return feeMultiplier * KALSHI_TAKER_COEF * p * (1 - p);
}

/** Order-level Kalshi taker fee rounded up to the cent. */
export function kalshiOrderTakerFee(price: number, contracts: number, feeMultiplier = 1): number {
  if (contracts <= 0) return 0;
  return ceilCents(kalshiUnitTakerFee(price, feeMultiplier) * contracts);
}

/**
 * Wilson score confidence bound for a binomial proportion.
 * Handles wins === n and wins === 0 cleanly (unlike Wald s.e., which collapses to 0).
 */
export function wilsonBounds(wins: number, n: number, z = 1.96): { lower: number; upper: number } {
  if (n <= 0) return { lower: 0, upper: 1 };
  const p = clamp01(wins / n);
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = p + z2 / (2 * n);
  const half = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return {
    lower: clamp01((center - half) / denom),
    upper: clamp01((center + half) / denom),
  };
}

export interface CalibrationObs {
  /** Cluster identifier (e.g., event_ticker so multiple strikes on one event are one cluster). */
  clusterId: string;
  /** Market identifier (for reporting distinct markets alongside distinct events). */
  marketId: string;
  /** Taker entry price in (0, 1). */
  price: number;
  /** Per-contract taker fee paid at entry. */
  fee: number;
  /** Whether the purchased side settled to $1. */
  won: boolean;
}

export interface ClusterStats {
  n: number;
  markets: number;
  clusters: number;
  avgPrice: number;
  avgFee: number;
  breakEven: number;
  winRate: number;
  meanNet: number;
  /** Cluster-robust standard error of meanNet (clustered by clusterId). */
  clusterSe: number;
  tStat: number;
  /**
   * Cluster-level Wilson 95% lower bound on the win rate.
   * Uses the cluster-weighted win count (k_eff = clusters, w_cluster = mean of cluster win rates)
   * AND the observation win rate evaluated at n_eff = clusters, taking the more conservative (smaller) lower bound.
   */
  wilsonLower: number;
  /** Average cluster win rate (each cluster weighted equally). */
  clusterWinRate: number;
  /** Average cluster net profit (each cluster weighted equally). */
  clusterMeanNet: number;
}

/**
 * Compute observation-level and cluster-robust statistics for a calibration cell.
 * Clustering at the event level prevents correlated strikes/minutes within one event from inflating significance.
 */
export function summarizeCalibrationCell(obs: readonly CalibrationObs[], z = 1.96): ClusterStats | null {
  const n = obs.length;
  if (n === 0) return null;

  let sumPrice = 0;
  let sumFee = 0;
  let sumWins = 0;
  let sumNet = 0;
  const marketSet = new Set<string>();
  const byCluster = new Map<string, { n: number; wins: number; net: number; be: number }>();

  for (const o of obs) {
    const net = (o.won ? 1 : 0) - o.price - o.fee;
    sumPrice += o.price;
    sumFee += o.fee;
    sumWins += o.won ? 1 : 0;
    sumNet += net;
    marketSet.add(o.marketId);

    const c = byCluster.get(o.clusterId) ?? { n: 0, wins: 0, net: 0, be: 0 };
    c.n += 1;
    c.wins += o.won ? 1 : 0;
    c.net += net;
    c.be += o.price + o.fee;
    byCluster.set(o.clusterId, c);
  }

  const avgPrice = sumPrice / n;
  const avgFee = sumFee / n;
  const breakEven = avgPrice + avgFee;
  const winRate = sumWins / n;
  const meanNet = sumNet / n;

  // Cluster-robust variance of the ratio estimator sum(net) / sum(n_c)
  const k = byCluster.size;
  let ss = 0;
  let sumClusterWin = 0;
  let sumClusterNet = 0;
  for (const c of byCluster.values()) {
    const resid = c.net - meanNet * c.n;
    ss += resid * resid;
    sumClusterWin += c.wins / c.n;
    sumClusterNet += c.net / c.n;
  }
  const dfAdj = k > 1 ? k / (k - 1) : 1;
  const clusterSe = k > 1 ? Math.sqrt(dfAdj * ss) / n : NaN;
  const tStat = Number.isFinite(clusterSe) && clusterSe > 0 ? meanNet / clusterSe : meanNet > 0 ? Infinity : -Infinity;

  const clusterWinRate = sumClusterWin / k;
  const clusterMeanNet = sumClusterNet / k;
  const lbObs = wilsonBounds(winRate * k, k, z).lower;
  const lbCluster = wilsonBounds(clusterWinRate * k, k, z).lower;
  const wilsonLower = Math.min(lbObs, lbCluster);

  return {
    n,
    markets: marketSet.size,
    clusters: k,
    avgPrice,
    avgFee,
    breakEven,
    winRate,
    meanNet,
    clusterSe,
    tStat,
    wilsonLower,
    clusterWinRate,
    clusterMeanNet,
  };
}

/**
 * Evaluate model-free Fréchet bounds for an AND-combination (parlay) of k binary legs:
 *   Combo pays $1 iff ALL legs resolve YES.
 *
 * Upper bound (overpriced combo):
 *   Buy Combo NO (cost = 1 - comboBid) + Buy cheapest Leg i YES (cost = legAsk_i).
 *   Guaranteed floor = $1 (assuming identical void rules).
 *   Gross edge = comboBid - min(legAsk_i).
 *
 * Lower bound (underpriced combo):
 *   Buy Combo YES (cost = comboAsk) + Buy NO on every Leg i (cost = sum(1 - legBid_i)).
 *   Guaranteed floor = $1 (if all YES: combo pays 1; if m>=1 NO: m leg NOs pay m >= 1).
 *   Gross edge = 1 - comboAsk - sum(1 - legBid_i) = sum(legBid_i) - (k - 1) - comboAsk.
 */
export interface LegQuote {
  ticker: string;
  /** Effective YES bid of the leg in the direction used by the combo (if combo leg is NO, pass 1 - ask). */
  bid: number;
  /** Effective YES ask of the leg in the direction used by the combo (if combo leg is NO, pass 1 - bid). */
  ask: number;
  feeMultiplier?: number;
}

export interface FrechetCheck {
  upperGross: number;
  upperNet: number;
  cheapestLegTicker: string;
  cheapestLegAsk: number;
  lowerGross: number;
  lowerNet: number;
}

export function checkFrechetBounds(
  comboBid: number,
  comboAsk: number,
  legs: readonly LegQuote[],
  comboFeeMultiplier = 1,
): FrechetCheck {
  if (legs.length === 0) throw new Error("checkFrechetBounds requires at least one leg");

  // Upper bound: find leg with minimum ask (and fee-adjusted cost)
  let bestUpperGross = -Infinity;
  let bestUpperNet = -Infinity;
  let cheapestLeg = legs[0];

  for (const leg of legs) {
    const gross = comboBid - leg.ask;
    const fee = kalshiUnitTakerFee(1 - comboBid, comboFeeMultiplier) + kalshiUnitTakerFee(leg.ask, leg.feeMultiplier ?? 1);
    const net = gross - fee;
    if (net > bestUpperNet) {
      bestUpperNet = net;
      bestUpperGross = gross;
      cheapestLeg = leg;
    }
  }

  // Lower bound: buy combo YES + NO on every leg
  const sumLegNoCost = legs.reduce((s, l) => s + (1 - l.bid), 0);
  const lowerGross = 1 - comboAsk - sumLegNoCost;
  const lowerFees =
    kalshiUnitTakerFee(comboAsk, comboFeeMultiplier) +
    legs.reduce((s, l) => s + kalshiUnitTakerFee(1 - l.bid, l.feeMultiplier ?? 1), 0);
  const lowerNet = lowerGross - lowerFees;

  return {
    upperGross: bestUpperGross,
    upperNet: bestUpperNet,
    cheapestLegTicker: cheapestLeg.ticker,
    cheapestLegAsk: cheapestLeg.ask,
    lowerGross,
    lowerNet,
  };
}

/**
 * Evaluate strict logical implication A => B (if A resolves YES, B must resolve YES).
 * Buy NO on A (1 - bidA) + Buy YES on B (askB). Guaranteed floor = $1.
 */
export function checkImplicationBound(
  bidA: number,
  askB: number,
  feeMultA = 1,
  feeMultB = 1,
): { gross: number; fee: number; net: number; capital: number } {
  const costA = 1 - bidA;
  const costB = askB;
  const fee = kalshiUnitTakerFee(costA, feeMultA) + kalshiUnitTakerFee(costB, feeMultB);
  const gross = 1 - costA - costB; // = bidA - askB
  const net = gross - fee;
  return { gross, fee, net, capital: costA + costB + fee };
}

/** Simple annualized yield matching convergence-book.md convention: (net / capital) * (365 / days). */
export function simpleAnnualized(netProfit: number, capital: number, days: number): number {
  if (capital <= 0 || days <= 0) return NaN;
  return (netProfit / capital) * (365 / days);
}
