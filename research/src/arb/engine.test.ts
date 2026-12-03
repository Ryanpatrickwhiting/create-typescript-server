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
