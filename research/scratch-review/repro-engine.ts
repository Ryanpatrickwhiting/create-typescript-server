/**
 * Synthetic verification scripts for defects in research/src/arb/engine.ts.
 * All books below are SYNTHETIC fixtures (no DB, no network).
 */
import { findArb, evaluateDirection, topOfBookEdges, bucketSetYesArb } from "../src/arb/engine.js";
import { kalshiFeeModel, polymarketFeeModel, kalshiRawFee, ceilCents } from "../src/venues/fees.js";
import type { BinaryBook, ContractPair, FeeModel } from "../src/types.js";

const zeroFee: FeeModel = { venue: "kalshi", fee: () => 0, notes: "synthetic zero fee" };
const kalshiFee = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1, ticker: "SYNTH" });
const polyEconFee = polymarketFeeModel({ feesEnabled: true, feeSchedule: { rate: 0.01, exponent: 1, takerOnly: true } });

const mkBook = (venue: BinaryBook["venue"], bids: [number, number][], asks: [number, number][], ts = 1_700_000_000_000): BinaryBook => ({
  venue,
  marketId: `${venue}-synth`,
  ts,
  yesBids: bids.map(([price, size]) => ({ price, size })),
  yesAsks: asks.map(([price, size]) => ({ price, size })),
});

const mkPair = (overrides: Partial<ContractPair> = {}): ContractPair => ({
  id: "synth-pair",
  topic: "other",
  a: { venue: "kalshi", marketId: "A", label: "A" },
  b: { venue: "polymarket", marketId: "B", label: "B" },
  settlesAt: 1_700_000_000_000 + 30 * 86_400_000,
  resolution: "identical",
  rationale: "synthetic",
  resolutionDifferences: [],
  ...overrides,
});

console.log("=== E1: VWAP fee evaluation (Jensen's inequality) overstates fees and rejects a profitable 2nd level ===");
{
  // Synthetic 2-level Kalshi ask ladder vs 1-level Polymarket YES bid (NO ask = 0.49).
  const bookA = mkBook("kalshi", [[0.10, 100]], [[0.15, 100], [0.488, 100]]);
  const bookB = mkBook("polymarket", [[0.51, 200]], [[0.60, 100]]);
  const [fill] = findArb(mkPair(), bookA, bookB, kalshiFee, polyEconFee);

  // True per-level fees if filling both levels (200 contracts):
  const kRawL1 = kalshiRawFee(0.15, 100, "taker", "quadratic", 1); // 0.8925
  const kRawL2 = kalshiRawFee(0.488, 100, "taker", "quadratic", 1); // 1.748992
  const trueKalshiFee200 = ceilCents(kRawL1 + kRawL2); // 2.65 (per-order accumulator over fills)
  const truePolyFee200 = polyEconFee.fee(0.49, 200, "taker"); // 0.4998
  const trueProfit100 = 100 * (1 - 0.15 - 0.49) - ceilCents(kRawL1) - polyEconFee.fee(0.49, 100, "taker");
  const trueProfit200 = 100 * (1 - 0.15 - 0.49) + 100 * (1 - 0.488 - 0.49) - trueKalshiFee200 - truePolyFee200;
  const engineVwapFee200 = kalshiFee.fee((15 + 48.8) / 200, 200, "taker");

  console.log("Engine output:", {
    contracts: fill.contracts,
    fees: fill.fees,
    netProfit: Number(fill.netProfit.toFixed(6)),
    levelsA: fill.legA.levelsUsed,
  });
  console.log("True per-level evaluation at 100c vs 200c:", {
    trueProfit100: Number(trueProfit100.toFixed(6)),
    trueProfit200: Number(trueProfit200.toFixed(6)),
    trueKalshiFee200,
    engineVwapKalshiFeeAt200: engineVwapFee200,
    vwapOverstatementDollars: Number((engineVwapFee200 - trueKalshiFee200).toFixed(4)),
    marginalTrueProfitL2: Number((trueProfit200 - trueProfit100).toFixed(6)),
  });
}

console.log("\n=== E2: Default step=Infinity misses intra-level optima under ceilCents ===");
{
  // Synthetic single level: 10 contracts @ pa=0.50, pb=0.482 -> gross edge 0.018/c, raw Kalshi fee 0.0175/c.
  // At n=10: gross = 0.180, fee = ceilCents(0.175) = 0.18 -> profit = 0.000 (rejected!).
  // At n=8:  gross = 0.144, fee = ceilCents(0.140) = 0.14 -> profit = +0.004 (profitable!).
  const bookA = mkBook("kalshi", [], [[0.50, 10]]);
  const bookB = mkBook("polymarket", [[0.518, 10]], []);
  const defaultRes = findArb(mkPair(), bookA, bookB, kalshiFee, zeroFee);
  const step1Res = findArb(mkPair(), bookA, bookB, kalshiFee, zeroFee, { step: 1 });
  console.log("Single-level (10c @ 0.50 + 0.482):");
  console.log("  default (step=Infinity):", defaultRes);
  console.log("  step=1:", step1Res.map((f) => ({ contracts: f.contracts, fees: f.fees, netProfit: Number(f.netProfit.toFixed(6)) })));

  // Two-level synthetic book where optimal fill is strictly inside level 2 (n=8 vs n=5 or n=10).
  const bookA2 = mkBook("kalshi", [], [[0.50, 10]]);
  const bookB2 = mkBook("polymarket", [[0.52, 5], [0.518, 5]], []);
  const def2 = findArb(mkPair(), bookA2, bookB2, kalshiFee, zeroFee);
  const s1_2 = findArb(mkPair(), bookA2, bookB2, kalshiFee, zeroFee, { step: 1 });
  console.log("Two-level (5c @ 0.48 + 5c @ 0.482 vs 10c @ 0.50):");
  console.log("  default (step=Infinity):", def2.map((f) => ({ contracts: f.contracts, fees: f.fees, netProfit: Number(f.netProfit.toFixed(6)) })));
  console.log("  step=1:", s1_2.map((f) => ({ contracts: f.contracts, fees: f.fees, netProfit: Number(f.netProfit.toFixed(6)) })));
}

console.log("\n=== E3: bucketSetYesArb picks by pre-fee price, lacks skew check, and breaks on empty buckets ===");
{
  // Bucket 1: Kalshi ask 0.50 (+1.75c fee = 0.5175) vs Poly ask 0.51 (+0.25c fee = 0.5125).
  // Bucket 2: Poly ask 0.482 (+0.25c fee = 0.4845) -> Poly+Poly = 0.9970 (+0.30c net); Kalshi+Poly = 1.0020 (-0.20c net!).
  const k1 = mkBook("kalshi", [], [[0.50, 100]], 1_700_000_000_000);
  const p1 = mkBook("polymarket", [], [[0.51, 100]], 1_700_000_000_000);
  const p2 = mkBook("polymarket", [], [[0.482, 100]], 1_700_000_000_000);
  const res = bucketSetYesArb([
    { label: "outcome1", options: [{ book: k1, fee: kalshiFee }, { book: p1, fee: polyEconFee }] },
    { label: "outcome2", options: [{ book: p2, fee: polyEconFee }] },
  ])!;
  // If Poly had been chosen for outcome1:
  const polyOnly = bucketSetYesArb([
    { label: "outcome1", options: [{ book: p1, fee: polyEconFee }] },
    { label: "outcome2", options: [{ book: p2, fee: polyEconFee }] },
  ])!;
  console.log("Engine choice (mixes Kalshi+Poly):", {
    chosenVenues: res.choice.map((c) => `${c.label}:${c.venue}@${c.ask}`),
    sumAsk: res.sumAsk,
    fees: res.fees,
    netPerContract: Number(res.netPerContract.toFixed(6)),
  });
  console.log("Optimal choice (Poly+Poly):", {
    chosenVenues: polyOnly.choice.map((c) => `${c.label}:${c.venue}@${c.ask}`),
    sumAsk: polyOnly.sumAsk,
    fees: polyOnly.fees,
    netPerContract: Number(polyOnly.netPerContract.toFixed(6)),
  });

  // Skewed timestamps (24 hours apart) accepted silently:
  const staleK = mkBook("kalshi", [], [[0.40, 100]], 1_700_000_000_000 - 86_400_000);
  const freshP = mkBook("polymarket", [], [[0.40, 100]], 1_700_000_000_000);
  const skewed = bucketSetYesArb([
    { label: "outcome1", options: [{ book: staleK, fee: zeroFee }] },
    { label: "outcome2", options: [{ book: freshP, fee: zeroFee }] },
  ]);
  console.log("24h-skewed books accepted by bucketSetYesArb:", skewed);
  console.log("Empty buckets []:", bucketSetYesArb([]));
}

console.log("\n=== E4: Float-noise stopping bug (1 - 0.43 - 0.57 > 0) absorbs zero-edge level ===");
{
  console.log("IEEE-754 check: 1 - 0.43 - 0.57 =", 1 - 0.43 - 0.57);
  // Level 1: 10c @ (0.40 + 0.50 = 0.90) -> $1.00 profit, 11.11% return.
  // Level 2: 100c @ (0.43 + 0.57 = 1.00) -> $0.00 true edge (20 of 99 two-decimal pairs have 1-a-b > 0).
  const bookA = mkBook("kalshi", [], [[0.40, 10], [0.43, 100]]);
  const bookB = mkBook("polymarket", [[0.50, 10], [0.43, 100]], []); // NO asks: 0.50 (10), 0.57 (100)
  const [fill] = findArb(mkPair(), bookA, bookB, zeroFee, zeroFee);
  console.log("Engine output (expected contracts=10, cost=9, netReturn=0.111111, levels=1):");
  console.log({
    contracts: fill.contracts,
    cost: fill.cost,
    netProfit: fill.netProfit,
    netReturn: Number(fill.netReturn.toFixed(6)),
    levelsA: fill.legA.levelsUsed,
    levelsB: fill.legB.levelsUsed,
  });
}

console.log("\n=== E5: pair.a.inverted is ignored by evaluateDirection and topOfBookEdges ===");
{
  // Synthetic pair where a.YES == b.NO, marked via a.inverted = true instead of b.inverted = true.
  // Consistent books: a.YES = 0.20, b.YES = 0.80 -> no arb should exist!
  const pairAInv = mkPair({
    a: { venue: "kalshi", marketId: "A", label: "A", inverted: true },
    b: { venue: "polymarket", marketId: "B", label: "B" },
  });
  const bookA = mkBook("kalshi", [[0.19, 100]], [[0.20, 100]]);
  const bookB = mkBook("polymarket", [[0.79, 100]], [[0.80, 100]]);
  console.log("Consistent books with a.inverted=true (expected edges <= 0, fills = []):");
  console.log("  topOfBookEdges:", topOfBookEdges(pairAInv, bookA, bookB));
  console.log("  findArb:", findArb(pairAInv, bookA, bookB, zeroFee, zeroFee).map((f) => ({
    direction: f.direction,
    legA: f.legA,
    legB: f.legB,
    netProfit: Number(f.netProfit.toFixed(4)),
  })));
}
