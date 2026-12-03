import { test } from "node:test";
import assert from "node:assert/strict";
import { findArb, buyLadder, topOfBookEdges, bucketSetYesArb } from "./engine.js";
import type { BinaryBook, ContractPair, FeeModel } from "../types.js";

const zeroFee: FeeModel = { venue: "kalshi", fee: () => 0, notes: "none" };
const flatCent: FeeModel = { venue: "polymarket", fee: (_p, c) => 0.01 * c, notes: "1c/contract" };
const book = (venue: BinaryBook["venue"], bids: [number, number][], asks: [number, number][], ts = 1_000): BinaryBook => ({
  venue,
  marketId: venue,
  ts,
  yesBids: bids.map(([price, size]) => ({ price, size })),
  yesAsks: asks.map(([price, size]) => ({ price, size })),
});
const pair = (inverted = false): ContractPair => ({
  id: "t",
  topic: "other",
  a: { venue: "kalshi", marketId: "A", label: "A" },
  b: { venue: "polymarket", marketId: "B", label: "B", inverted },
  settlesAt: 1_000 + 10 * 86_400_000,
  resolution: "identical",
  rationale: "",
  resolutionDifferences: [],
});

test("buyLadder maps YES bids to NO asks", () => {
  const b = book("kalshi", [[0.6, 10], [0.62, 5]], [[0.65, 3]]);
  assert.deepEqual(buyLadder(b, "NO"), [{ price: 0.38, size: 5 }, { price: 0.4, size: 10 }]);
});

test("no arb when books are consistent", () => {
  const a = book("kalshi", [[0.6, 100]], [[0.62, 100]]);
  const b = book("polymarket", [[0.6, 100]], [[0.62, 100]]);
  assert.equal(findArb(pair(), a, b, zeroFee, zeroFee).length, 0);
});

test("walks depth until marginal edge disappears", () => {
  // Buy YES on A at 0.50 (10) then 0.55 (10); sell YES on B (buy NO) at bid 0.60 (5) then 0.53 (20).
  const a = book("kalshi", [[0.45, 50]], [[0.5, 10], [0.55, 10]]);
  const b = book("polymarket", [[0.6, 5], [0.53, 20]], [[0.7, 50]]);
  const [f] = findArb(pair(), a, b, zeroFee, zeroFee);
  // Units: 5 @ (0.50 + 0.40) edge 0.10; 5 @ (0.50 + 0.47) edge 0.03; next A level 0.55 + 0.47 = 1.02 → stop.
  assert.equal(f.direction, "yesA_noB");
  assert.equal(f.contracts, 10);
  assert.ok(Math.abs(f.netProfit - (5 * 0.1 + 5 * 0.03)) < 1e-9);
  assert.equal(f.legA.levelsUsed, 1);
  assert.equal(f.legB.levelsUsed, 2);
});

test("fees can kill a gross edge", () => {
  const a = book("kalshi", [[0.45, 50]], [[0.5, 10]]);
  const b = book("polymarket", [[0.505, 10]], [[0.7, 50]]);
  assert.equal(topOfBookEdges(pair(), a, b).yesA_noB, 0.005);
  assert.equal(findArb(pair(), a, b, zeroFee, flatCent).length, 0);
});

test("inverted pair buys the same side on both venues", () => {
  // b.YES == a.NO. Buy YES a @0.40 + buy YES b @0.50 = 0.90 → 0.10 edge.
  const a = book("kalshi", [[0.3, 10]], [[0.4, 10]]);
  const b = book("polymarket", [[0.45, 10]], [[0.5, 10]]);
  const fills = findArb(pair(true), a, b, zeroFee, zeroFee);
  assert.equal(fills.length, 1);
  assert.equal(fills[0].legB.side, "YES");
  assert.ok(Math.abs(fills[0].netProfit - 1.0) < 1e-9);
});

test("stale book pairs are rejected", () => {
  const a = book("kalshi", [[0.45, 50]], [[0.3, 10]], 0);
  const b = book("polymarket", [[0.6, 10]], [[0.7, 50]], 60_000);
  assert.equal(findArb(pair(), a, b, zeroFee, zeroFee).length, 0);
});

test("bucket set picks cheapest venue per bucket", () => {
  const r = bucketSetYesArb([
    { label: "hike", options: [{ book: book("kalshi", [], [[0.6, 5]]), fee: zeroFee }, { book: book("polymarket", [], [[0.58, 9]]), fee: zeroFee }] },
    { label: "hold", options: [{ book: book("kalshi", [], [[0.39, 7]]), fee: zeroFee }] },
  ])!;
  assert.equal(r.sumAsk, 0.97);
  assert.equal(r.contracts, 7);
  assert.equal(r.choice[0].venue, "polymarket");
});

test("unsafe directions are skipped unless includeUnsafe", () => {
  const a = book("kalshi", [[0.45, 50]], [[0.5, 10]]);
  const b = book("polymarket", [[0.6, 10]], [[0.7, 50]]);
  const p = { ...pair(), unsafeDirections: ["yesA_noB" as const] };
  assert.equal(findArb(p, a, b, zeroFee, zeroFee).length, 0);
  const fills = findArb(p, a, b, zeroFee, zeroFee, { includeUnsafe: true });
  assert.equal(fills.length, 1);
  assert.equal(fills[0].direction, "yesA_noB");
});

// Regression tests for the findings of the 2026-12-03 independent review (reports/review-engine-fees.md).
const kalshiStd: FeeModel = (await import("../venues/fees.js")).kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
const polyEcon: FeeModel = (await import("../venues/fees.js")).polymarketFeeModel({
  feesEnabled: true, feeSchedule: { rate: 0.01, exponent: 1, takerOnly: true, rebateRate: 0 },
});

test("multi-level fills are charged at each level's price, not at the average price", () => {
  // Kalshi YES asks 100 @ 0.15 and 100 @ 0.488; Polymarket YES bid 200 @ 0.51 (NO at 0.49).
  // Level 2 adds 100 × (1 − 0.488 − 0.49) = $2.20 gross; Kalshi's fee rises from $0.90 to
  // ceil(0.8925 + 1.748992) = $2.65 and Polymarket's from $0.2499 to $0.4998, so level 2 nets +$0.2001.
  // Charged at the average price 0.319 the Kalshi fee would be $3.05 and level 2 would be rejected.
  const a = book("kalshi", [], [[0.15, 100], [0.488, 100]]);
  const b = book("polymarket", [[0.51, 200]], []);
  const [f] = findArb(pair(), a, b, kalshiStd, polyEcon);
  assert.equal(f.contracts, 200);
  assert.ok(Math.abs(f.fees - (2.65 + 0.4998)) < 1e-9);
  assert.ok(Math.abs(f.netProfit - 35.0502) < 1e-9);
});

test("a level whose prices sum to exactly $1 is not taken (float dust in 1 − 0.43 − 0.57)", () => {
  const a = book("kalshi", [], [[0.4, 10], [0.43, 100]]);
  const b = book("polymarket", [[0.5, 10], [0.43, 100]], []); // NO at 0.50, then 0.57
  const [f] = findArb(pair(), a, b, zeroFee, zeroFee);
  assert.equal(f.contracts, 10);
  assert.equal(f.legA.levelsUsed, 1);
  assert.ok(Math.abs(f.cost - 9) < 1e-9);
});

test("inversion marked on leg a is honoured like inversion on leg b", () => {
  const p: ContractPair = { ...pair(), a: { ...pair().a, inverted: true } };
  // YES_a ⇔ NO_b. Consistent books (a YES ≈ 0.20, b YES ≈ 0.80) hold no arbitrage.
  const a = book("kalshi", [[0.19, 100]], [[0.2, 100]]);
  const b = book("polymarket", [[0.8, 100]], [[0.81, 100]]);
  assert.equal(findArb(p, a, b, zeroFee, zeroFee).length, 0);
  const e = topOfBookEdges(p, a, b);
  assert.ok(e.yesA_noB! <= 0 && e.noA_yesB! <= 0);
  // Both YES cheap: buying YES on a and YES on b pays $1 whichever way it resolves.
  const [f] = findArb(p, book("kalshi", [], [[0.2, 10]]), book("polymarket", [], [[0.7, 10]]), zeroFee, zeroFee);
  assert.equal(f.legA.side, "YES");
  assert.equal(f.legB.side, "YES");
  assert.ok(Math.abs(f.netProfit - 1) < 1e-9);
});

test("bucket set: venue chosen by ask plus fee; empty sets and time-skewed books give null", () => {
  // Outcome 1: Kalshi 0.50 + 1.75c fee = 0.5175 all-in; Polymarket 0.51 + 0.25c = 0.5125 all-in.
  const r = bucketSetYesArb([
    { label: "one", options: [{ book: book("kalshi", [], [[0.5, 100]]), fee: kalshiStd }, { book: book("polymarket", [], [[0.51, 100]]), fee: polyEcon }] },
    { label: "two", options: [{ book: book("polymarket", [], [[0.482, 100]]), fee: polyEcon }] },
  ])!;
  assert.equal(r.choice[0].venue, "polymarket");
  assert.ok(r.netPerContract > 0);
  assert.equal(bucketSetYesArb([]), null);
  assert.equal(bucketSetYesArb([
    { label: "one", options: [{ book: book("kalshi", [], [[0.4, 100]], 0), fee: zeroFee }] },
    { label: "two", options: [{ book: book("polymarket", [], [[0.4, 100]], 86_400_000), fee: zeroFee }] },
  ]), null);
});
