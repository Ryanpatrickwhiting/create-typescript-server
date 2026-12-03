import assert from "node:assert/strict";
import { test } from "node:test";
import { pairById, type PairGroup } from "../pairs/catalog.js";
import type { ContractPair, FeeModel, Venue } from "../types.js";
import { kalshiFeeModel } from "../venues/fees.js";
import {
  assumeListedWinner, bucketSetStructure, dominanceStructure, evaluateStructure,
  NO_LISTED_BUCKET, pairStructure, type Quote,
} from "./dominance.js";
import { evaluateDirection, type ArbOptions, type Direction } from "./engine.js";
import { synchronizedBooks } from "./scan.js";

const kalshiFee = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
const free = (venue: Venue): FeeModel => ({ venue, notes: "unit test", fee: () => 0 });
type Levels = [number, number][];
function quote(venue: Venue, asks: Levels, bids: Levels = [], fee = free(venue)): Quote {
  const levels = (xs: Levels) => xs.map(([price, size]) => ({ price, size }));
  return { book: { venue, marketId: venue, ts: 1_000, yesBids: levels(bids), yesAsks: levels(asks) }, fee };
}
function pair(id = "pair", inverted = false): ContractPair {
  return {
    id, topic: "other", resolution: "identical", resolutionDifferences: [], rationale: "",
    settlesAt: 1_000 + 10 * 86_400_000,
    a: { venue: "kalshi", marketId: id + "-a", label: id + " A" },
    b: { venue: "polymarket", marketId: id + "-b", label: id + " B", inverted },
  };
}

function parity(p: ContractPair, d: Direction, a: Quote, b: Quote, opts: ArbOptions = {}) {
  const old = evaluateDirection(d, p, a.book, b.book, a.fee, b.fee, opts);
  const fill = evaluateStructure(pairStructure(p, d, a, b), opts);
  if (!old) {
    assert.equal(fill, null);
    return null;
  }
  assert.ok(fill);
  assert.deepEqual(
    [fill.contracts, fill.premium, fill.fees, fill.netProfit, fill.netReturn, fill.daysToSettlement, fill.annualizedReturn],
    [old.contracts, old.cost, old.fees, old.netProfit, old.netReturn, old.daysToSettlement, old.annualizedReturn],
  );
  assert.deepEqual(fill.legs.map((l) => [l.vwap, l.levelsUsed, l.orders[0].side]), [
    [old.vwapA, old.legA.levelsUsed, old.legA.side], [old.vwapB, old.legB.levelsUsed, old.legB.side],
  ]);
  assert.equal(fill.states.length, 2);
  for (const state of fill.states) {
    assert.equal(state.payoff, fill.contracts);
    assert.equal(state.netProfit, old.netProfit);
    assert.equal(state.excludedReason, undefined);
  }
  return fill;
}

test("both pair directions match the engine exactly across depth, inversion, steps and caps", () => {
  const a = quote("kalshi", [[0.45, 15], [0.22, 3.5]], [[0.79, 6], [0.55, 20]], kalshiFee);
  const b = quote("polymarket", [[0.47, 11], [0.28, 5.5]], [[0.72, 7], [0.48, 15]]);
  for (const inverted of [false, true]) {
    const p = pair("test", inverted);
    for (const dir of ["yesA_noB", "noA_yesB"] as const) {
      for (const opts of [{}, { step: 0.75 }, { maxContracts: 8.25, step: 2 }, { now: p.settlesAt - 3_600_000 }]) {
        const fill = parity(p, dir, a, b, opts);
        assert.ok(fill && fill.legs.every((l) => l.levelsUsed === 2));
      }
    }
  }
});

test("empty books, fees, zero cap and sub-rounding initial edges match engine refusals", () => {
  const a = quote("kalshi", [[0.5, 20]], [], kalshiFee);
  for (const b of [quote("polymarket", []), quote("polymarket", [], [[0.505, 20]]), quote("polymarket", [], [[0.49, 2]])]) {
    assert.equal(parity(pair(), "yesA_noB", a, b), null);
  }
  const b = quote("polymarket", [], [[0.6, 20]]);
  assert.equal(parity(pair(), "yesA_noB", a, b, { maxContracts: 0 }), null);
  assert.equal(parity(pair(), "yesA_noB", quote("kalshi", [[0.5999996, 2]]), b), null);
});

test("Kalshi cent rounding can erase an early fill and dip again before the optimum", () => {
  const a = quote("kalshi", [[0.25, 12]], [], kalshiFee);
  const b = quote("polymarket", [], [[0.265, 12]]);
  const run = (maxContracts: number) => parity(pair(), "yesA_noB", a, b, { maxContracts, step: 1 });
  assert.equal(run(1), null);
  assert.equal(run(4)!.contracts, 3);
  const best = run(12)!;
  assert.equal(best.contracts, 12);
  assert.equal(best.fees, 0.16);
});

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
test("shutdown implication prices every possible state and the excluded loss", () => {
  const p = pairById("shutdown-2026dec12")!;
  const s = dominanceStructure(p, quote("kalshi", [], [[0.45, 10]]), quote("polymarket", [[0.35, 12]]));
  const f = evaluateStructure(s)!;
  assert.equal(f.guaranteedPayoff, 1);
  near(f.netProfit, 1);
  assert.deepEqual(f.states.map((row) => row.payoff), [10, 0, 20, 10]);
  assert.deepEqual(f.states.map((row) => row.excludedReason), [undefined, p.dominance!.excludedState, undefined, undefined]);
  assert.deepEqual(f.states.map((row) => row.netProfit), [1, -9, 11, 1]);
});

test("reverse implication buys native A YES and B NO and excludes only B YES / A NO", () => {
  const p = pair();
  p.dominance = { implies: "b_implies_a", excludedState: "reverse implication" };
  const s = dominanceStructure(p, quote("kalshi", [[0.25, 4]]), quote("polymarket", [], [[0.5, 4]]));
  const f = evaluateStructure(s)!;
  assert.deepEqual(f.legs.map((l) => l.orders[0].side), ["YES", "NO"]);
  assert.deepEqual(f.states.map((row) => row.netProfit), [1, 5, -3, 1]);
  assert.equal(f.states[2].excludedReason, p.dominance.excludedState);
});

function group(ids: string[]): PairGroup {
  return { name: "test", pairIds: ids, description: "", notes: "", mutuallyExclusive: true,
    allBucketsIncluded: true, exhaustive: { kalshi: true, polymarket: true } };
}
function bucket(id: string, asksA: Levels, asksB: Levels, fee = free("kalshi")) {
  return { pair: pair(id), a: quote("kalshi", asksA, [], fee), b: quote("polymarket", asksB) };
}

test("three buckets switch venues at depth and peak before the gross edge disappears", () => {
  const buckets = [
    bucket("a", [[0.20, 2], [0.389, 8]], [[0.25, 2]]),
    bucket("b", [[0.31, 3], [0.32, 10]], [], { ...free("kalshi"), fee: (_p, n) => 0.02 * n }),
    bucket("c", [], [[0.28, 20]]),
  ];
  const f = evaluateStructure(bucketSetStructure(group(["a", "b", "c"]), buckets))!;
  assert.equal(f.contracts, 4);
  assert.deepEqual(f.legs.map((l) => l.levelsUsed), [2, 2, 1]);
  near(f.legs[0].vwap, 0.225);
  assert.deepEqual(f.legs[0].orders.map((o) => [o.ref.venue, o.contracts]), [["kalshi", 2], ["polymarket", 2]]);
  near(f.netProfit, 0.65);
  assert.deepEqual(f.states.map((row) => row.payoff), [4, 4, 4]);
});

test("switching away from and back to a venue rounds one cumulative order per contract", () => {
  const buckets = [bucket("a", [[0.30, 1], [0.32, 1]], [[0.31, 1]], kalshiFee), bucket("b", [], [[0.1, 10]])];
  const f = evaluateStructure(bucketSetStructure(group(["a", "b"]), buckets))!;
  assert.equal(f.contracts, 3);
  near(f.legs[0].orders[0].vwap, 0.31);
  assert.equal(f.fees, 0.03);
});

test("a missing bucket or a used non-exhaustive venue gives no guaranteed fill and a visible conditional loss", () => {
  const g = group(["a", "b"]);
  const buckets = [bucket("a", [[0.3, 10]], []), bucket("b", [], [[0.3, 10]])];
  for (const incomplete of [{ ...g, allBucketsIncluded: false }, { ...g, exhaustive: { kalshi: false, polymarket: true } }]) {
    const s = bucketSetStructure(incomplete, buckets);
    assert.equal(evaluateStructure(s), null);
    const conditional = evaluateStructure(assumeListedWinner(s))!;
    assert.equal(conditional.netProfit, 4);
    const gap = conditional.states.find((row) => row.name === NO_LISTED_BUCKET)!;
    assert.equal(gap.payoff, 0);
    assert.equal(gap.netProfit, -6);
    assert.ok(gap.excludedReason);
  }
  assert.throws(() => bucketSetStructure(g, buckets.slice(1)), /Missing bucket a/);
});

test("an unused non-exhaustive venue cannot invalidate a safe prefix of the depth walk", () => {
  const g = group(["a", "b"]);
  g.exhaustive.kalshi = false;
  const s = bucketSetStructure(g, [bucket("a", [[0.3, 4]], [[0.2, 2]]), bucket("b", [], [[0.5, 10]])]);
  const f = evaluateStructure(s)!;
  assert.equal(f.contracts, 2);
  near(f.netProfit, 0.6);
  assert.equal(evaluateStructure(assumeListedWinner(s))!.contracts, 6);
});

test("restricting to exhaustive venues keeps the guarantee when a non-exhaustive venue is cheaper on one leg", () => {
  const g = group(["a", "b"]);
  g.exhaustive.kalshi = false;
  // Kalshi is cheapest on bucket a (0.30 < 0.40), so the mixed walk uses it at once and has no guaranteed fill,
  // yet the exhaustive venue's own asks sum to 0.40 + 0.50 = 0.90.
  const buckets = [bucket("a", [[0.3, 10]], [[0.4, 5], [0.55, 5]]), bucket("b", [], [[0.5, 10]])];
  assert.equal(evaluateStructure(bucketSetStructure(g, buckets)), null);
  const safe = evaluateStructure(bucketSetStructure(g, buckets, { onlyExhaustive: true })!)!;
  assert.equal(safe.contracts, 5);
  near(safe.netProfit, 0.5);
  assert.deepEqual(safe.legs.flatMap((l) => l.orders.map((o) => o.ref.venue)), ["polymarket", "polymarket"]);
  assert.ok(safe.states.every((row) => row.excludedReason === undefined || row.name === NO_LISTED_BUCKET));
  // A bucket quoted only on the non-exhaustive venue cannot be covered.
  assert.equal(bucketSetStructure(g, [bucket("a", [[0.3, 10]], []), bucket("b", [], [[0.5, 10]])], { onlyExhaustive: true }) && "built", "built");
  assert.equal(evaluateStructure(bucketSetStructure(g, [bucket("a", [[0.3, 10]], []), bucket("b", [], [[0.5, 10]])], { onlyExhaustive: true })!), null);
});

test("a general matrix uses its declared floor even when multiple legs pay in every state", () => {
  const s = pairStructure(pair(), "yesA_noB", quote("kalshi", [[0.8, 3]]), quote("polymarket", [], [[0.2, 3]]));
  s.states = [{ name: "both pay", payoffs: [1, 1] }];
  const f = evaluateStructure(s)!;
  assert.equal(f.guaranteedPayoff, 2);
  near(f.netProfit, 1.2);
});

test("DB matching enforces full timestamp span, requires every book, and consumes each snapshot once", () => {
  const books = (...times: number[]) => times.map((ts) => ({ ...quote("kalshi", []).book, ts }));
  const matches = [...synchronizedBooks([books(4, 11, 12), books(2, 10, 12), books(6, 13)], 3)];
  assert.deepEqual(matches.map((tuple) => tuple.map((b) => b.ts)), [[11, 10, 13]]);
  assert.deepEqual([...synchronizedBooks([books(4), books(2), books(6)], 3)], []);
  assert.deepEqual([...synchronizedBooks([books(4), books()], 3)], []);
});
