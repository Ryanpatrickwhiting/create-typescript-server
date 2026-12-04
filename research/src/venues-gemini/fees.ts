/**
 * Fee & arbitrage evaluation models for additional US-accessible prediction venues:
 *  - Gemini Titan, LLC (CFTC DCM): quadratic fee matching Kalshi's taker rate (0.07) and maker rate (0.0175), rounded up to the cent.
 *  - PredictIt (CFTC No-Action / Aristotle): 10% fee ONLY on gross profits when the PredictIt leg wins (0% on loss; 0% withdrawal fee as of 2026); $3,500 max investment per contract.
 *  - ForecastEx, LLC (CFTC DCM/DCO): $0.01/contract exchange fee per side ($0.00 IBKR commission); optional monthly Incentive Coupon on daily closing collateral value.
 *
 * Read-only research library. All monetary amounts in USD; prices in [0, 1].
 */
import type { Level } from "../types.js";

function ceilCents(x: number): number {
  return Math.ceil(x * 100 - 1e-9) / 100;
}

export function geminiTitanOrderFee(
  fills: readonly { price: number; size: number }[],
  role: "taker" | "maker" = "taker",
): number {
  const rate = role === "taker" ? 0.07 : 0.0175;
  let raw = 0;
  for (const f of fills) {
    if (f.size <= 0 || f.price <= 0 || f.price >= 1) continue;
    raw += rate * f.size * f.price * (1 - f.price);
  }
  return raw > 0 ? ceilCents(raw) : 0;
}

export function kalshiOrderFee(
  fills: readonly { price: number; size: number }[],
  feeMultiplier = 1,
  role: "taker" | "maker" = "taker",
  makerFeeEnabled = false,
): number {
  if (feeMultiplier <= 0) return 0;
  if (role === "maker" && !makerFeeEnabled) return 0;
  const rate = (role === "taker" ? 0.07 : 0.0175) * feeMultiplier;
  let raw = 0;
  for (const f of fills) {
    if (f.size <= 0 || f.price <= 0 || f.price >= 1) continue;
    raw += rate * f.size * f.price * (1 - f.price);
  }
  return raw > 0 ? ceilCents(raw) : 0;
}

export function forecastExOrderFee(contracts: number, brokerCommissionPerContract = 0): number {
  if (contracts <= 0) return 0;
  return contracts * (0.01 + brokerCommissionPerContract);
}

export interface TwoLegDepthFill {
  direction: "buyA_yes_buyB_no" | "buyB_yes_buyA_no";
  contracts: number;
  avgPriceA: number;
  avgPriceB: number;
  grossEdgePerContract: number;
  grossProfit: number;
  feeA: number;
  feeB: number;
  netProfit: number;
  capital: number;
  returnPct: number;
  annualizedPct: number | null;
}

/**
 * Walk two unified binary order books (asks = buy YES ascending; bids = sell YES descending,
 * so buy NO asks = (1 - bidPrice) ascending) to maximize after-fee two-leg arbitrage profit.
 */
export function walkCrossVenueArb(params: {
  asksA: readonly Level[]; // [price, size] ascending
  bidsA: readonly Level[]; // [price, size] descending
  asksB: readonly Level[]; // [price, size] ascending
  bidsB: readonly Level[]; // [price, size] descending
  feeA: (fills: readonly { price: number; size: number }[]) => number;
  feeB: (fills: readonly { price: number; size: number }[]) => number;
  maxContracts?: number;
  daysToExpiry?: number | null;
}): {
  buyA_yes_buyB_no: TwoLegDepthFill;
  buyB_yes_buyA_no: TwoLegDepthFill;
  best: TwoLegDepthFill;
} {
  const maxContracts = params.maxContracts ?? 10000;
  const days = params.daysToExpiry ?? null;

  const evalDir = (
    direction: "buyA_yes_buyB_no" | "buyB_yes_buyA_no",
    legAAsks: readonly Level[],
    legBAsks: readonly Level[],
  ): TwoLegDepthFill => {
    const a = legAAsks
      .filter((l) => l.price > 0 && l.price < 1 && l.size > 0)
      .map((l) => ({ price: l.price, size: l.size }))
      .sort((x, y) => x.price - y.price);
    const b = legBAsks
      .filter((l) => l.price > 0 && l.price < 1 && l.size > 0)
      .map((l) => ({ price: l.price, size: l.size }))
      .sort((x, y) => x.price - y.price);

    const fillsA: { price: number; size: number }[] = [];
    const fillsB: { price: number; size: number }[] = [];
    let i = 0;
    let j = 0;
    let remA = a[0]?.size ?? 0;
    let remB = b[0]?.size ?? 0;
    let totalQty = 0;

    let bestSnapshot: TwoLegDepthFill = {
      direction,
      contracts: 0,
      avgPriceA: a[0]?.price ?? 1,
      avgPriceB: b[0]?.price ?? 1,
      grossEdgePerContract: a[0] && b[0] ? 1 - a[0].price - b[0].price : -1,
      grossProfit: 0,
      feeA: 0,
      feeB: 0,
      netProfit: 0,
      capital: 0,
      returnPct: 0,
      annualizedPct: null,
    };

    while (i < a.length && j < b.length && totalQty < maxContracts) {
      const pA = a[i]!.price;
      const pB = b[j]!.price;
      // Stop once marginal gross edge is negative (cannot improve net profit)
      if (pA + pB >= 1) break;
      const take = Math.min(remA, remB, maxContracts - totalQty);
      if (take <= 0) break;
      fillsA.push({ price: pA, size: take });
      fillsB.push({ price: pB, size: take });
      totalQty += take;
      remA -= take;
      remB -= take;

      const costA = fillsA.reduce((s, f) => s + f.price * f.size, 0);
      const costB = fillsB.reduce((s, f) => s + f.price * f.size, 0);
      const feeA = params.feeA(fillsA);
      const feeB = params.feeB(fillsB);
      const grossProfit = totalQty - costA - costB;
      const netProfit = grossProfit - feeA - feeB;
      const capital = costA + costB + feeA + feeB;
      const returnPct = capital > 0 ? (netProfit / capital) * 100 : 0;
      const annualizedPct = days !== null && days > 0 && capital > 0 ? returnPct * (365 / days) : null;

      if (netProfit > bestSnapshot.netProfit) {
        bestSnapshot = {
          direction,
          contracts: totalQty,
          avgPriceA: costA / totalQty,
          avgPriceB: costB / totalQty,
          grossEdgePerContract: grossProfit / totalQty,
          grossProfit,
          feeA,
          feeB,
          netProfit,
          capital,
          returnPct,
          annualizedPct,
        };
      }

      if (remA <= 1e-9) {
        i++;
        remA = a[i]?.size ?? 0;
      }
      if (remB <= 1e-9) {
        j++;
        remB = b[j]?.size ?? 0;
      }
    }

    return bestSnapshot;
  };

  const noAsksB: Level[] = params.bidsB.map((l) => ({ price: Math.round((1 - l.price) * 10000) / 10000, size: l.size }));
  const noAsksA: Level[] = params.bidsA.map((l) => ({ price: Math.round((1 - l.price) * 10000) / 10000, size: l.size }));

  const d1 = evalDir("buyA_yes_buyB_no", params.asksA, noAsksB);
  const d2 = evalDir("buyB_yes_buyA_no", noAsksA, params.asksB);
  // Note: for d2, legA is NO on A (priced at 1 - bidA) and legB is YES on B (priced at askB).
  // Both quadratic fees satisfy p*(1-p) == (1-p)*p, so feeA(1-p) == feeA(p).
  return {
    buyA_yes_buyB_no: d1,
    buyB_yes_buyA_no: d2,
    best: d1.netProfit >= d2.netProfit ? d1 : d2,
  };
}

export interface PredictItHedgeResult {
  direction: "buyPI_yes_buyOther_no" | "buyPI_no_buyOther_yes";
  piPrice: number;
  otherPrice: number;
  otherFeePerContract: number;
  grossEdgePerShare: number;
  /** Optimal hedge ratio h = 0.90 + 0.10 * piPrice so both states pay identical h. */
  optimalHedgeRatio: number;
  /** Guaranteed net profit per 1 PredictIt share at optimal hedge ratio h. */
  netProfitPerPiShareOptimal: number;
  /** Guaranteed worst-case floor per 1 share at 1:1 hedge (when PredictIt wins). */
  netFloorPerShareOneToOne: number;
  /** Maximum PredictIt shares permitted under the $3,500 investment cap. */
  maxPiSharesAtCap: number;
  /** Max guaranteed net dollars at the $3,500 PredictIt cap (optimal hedge, ignoring PredictIt book depth). */
  maxNetDollarsAtCap: number;
  /** Total capital across PredictIt ($3,500 max) + other venue at cap. */
  capitalAtCap: number;
  returnPct: number;
  annualizedPct: number | null;
}

/**
 * Exact after-fee arbitrage evaluation between PredictIt (10% fee on gross profit ONLY when
 * PredictIt wins; 0% on loss; 0% withdrawal fee; $3,500 max investment per contract) and
 * a second venue (e.g. Kalshi or Gemini Titan) with upfront per-contract fee.
 */
export function evalPredictItArb(params: {
  direction: "buyPI_yes_buyOther_no" | "buyPI_no_buyOther_yes";
  piPrice: number;
  otherPrice: number;
  otherFeeRate?: number; // default 0.07 for Kalshi/Gemini taker
  piCapDollars?: number; // default $3,500 per contract
  daysToExpiry?: number | null;
}): PredictItHedgeResult {
  const { direction, piPrice, otherPrice } = params;
  const otherFeeRate = params.otherFeeRate ?? 0.07;
  const piCapDollars = params.piCapDollars ?? 3500;
  const days = params.daysToExpiry ?? null;

  const otherFeePerContract = otherPrice > 0 && otherPrice < 1 ? otherFeeRate * otherPrice * (1 - otherPrice) : 0;
  const grossEdgePerShare = 1 - piPrice - otherPrice;

  // If PI wins: payout = 1 - 0.10 * (1 - piPrice) = 0.90 + 0.10 * piPrice = h.
  // Holding 1 PI share + h opposing shares on Other pays h in BOTH states.
  const h = 0.9 + 0.1 * piPrice;
  const otherAllIn = otherPrice + otherFeePerContract;
  const capitalPerPiShare = piPrice + h * otherAllIn;
  const netProfitPerPiShareOptimal = h - capitalPerPiShare;
  const netFloorPerShareOneToOne = h - piPrice - otherAllIn;

  const maxPiSharesAtCap = piPrice > 0 ? Math.floor(piCapDollars / piPrice) : 0;
  const maxNetDollarsAtCap = netProfitPerPiShareOptimal > 0 ? maxPiSharesAtCap * netProfitPerPiShareOptimal : 0;
  const capitalAtCap = maxPiSharesAtCap * capitalPerPiShare;
  const returnPct = capitalPerPiShare > 0 ? (netProfitPerPiShareOptimal / capitalPerPiShare) * 100 : 0;
  const annualizedPct = days !== null && days > 0 && capitalPerPiShare > 0 ? returnPct * (365 / days) : null;

  return {
    direction,
    piPrice,
    otherPrice,
    otherFeePerContract,
    grossEdgePerShare,
    optimalHedgeRatio: h,
    netProfitPerPiShareOptimal,
    netFloorPerShareOneToOne,
    maxPiSharesAtCap,
    maxNetDollarsAtCap,
    capitalAtCap,
    returnPct,
    annualizedPct,
  };
}
