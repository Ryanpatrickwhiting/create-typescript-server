import assert from "node:assert/strict";
import { test } from "node:test";
import { kalshiFeeModel } from "../venues/fees.js";
import type { BinaryBook } from "../types.js";
import { counts, hedgeFill, legCost, pickStrikes, recheck } from "./hourEnd.js";
import { clusteredMean, collateral, eligible, queueFill, settle, ORDER_LIFE_MS, type PostedOrder } from "./longshot.js";
import { compactBook, hedgeWindow, isCandidate } from "./recorder.js";

const fee = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
const book = (id: string, bids: [number, number][], asks: [number, number][], ts = 0): BinaryBook => ({
  venue: "kalshi",
  marketId: id,
  ts,
  yesBids: bids.map(([price, size]) => ({ price, size })),
  yesAsks: asks.map(([price, size]) => ({ price, size })),
});

test("pickStrikes takes the nearest strikes on each side and never one equal to the target", () => {
  const hourly = [72999.99, 73099.99, 73199.99, 73200, 73299.99, 73399.99].map((strike, i) => ({ ticker: `K${i}`, strike }));
  const { below, above } = pickStrikes(73200, hourly, 2);
  assert.deepEqual(below.map((x) => x.strike), [73199.99, 73099.99]);
  assert.deepEqual(above.map((x) => x.strike), [73299.99, 73399.99]);
});

test("hedgeFill buys YES on the lower threshold and NO on the higher one, after both taker fees", () => {
  // YES(low) at 0.60 and NO(high) at 1 − 0.70 = 0.30: 10 cents gross a pair, 300 pairs.
  const low = book("LOW", [[0.58, 500]], [[0.6, 300]]);
  const high = book("HIGH", [[0.7, 400]], [[0.72, 500]]);
  const f = hedgeFill(low, high, fee, fee);
  assert.ok(f);
  assert.equal(f.contracts, 300);
  const feeLow = Math.ceil(0.07 * 300 * 0.6 * 0.4 * 100 - 1e-9) / 100;
  const feeHigh = Math.ceil(0.07 * 300 * 0.3 * 0.7 * 100 - 1e-9) / 100;
  assert.ok(Math.abs(f.net - (300 - 180 - 90 - feeLow - feeHigh)) < 1e-9);
  // No edge the other way round: YES(high) 0.72 + NO(low) 0.42 > 1.
  assert.equal(hedgeFill(high, low, fee, fee), null);
});

test("legCost is null when the displayed depth is short", () => {
  const b = book("X", [[0.4, 50]], [[0.6, 100]]);
  assert.equal(legCost(b, "YES", 150, fee), null);
  assert.ok(Math.abs(legCost(b, "YES", 100, fee)! - (60 + 1.68)) < 1e-9);
  assert.ok(Math.abs(legCost(b, "NO", 50, fee)! - (30 + 0.84)) < 1e-9);
});

test("a candidate counts only if every re-pricing one snapshot later still clears the threshold", () => {
  const low0 = book("LOW", [[0.58, 500]], [[0.6, 300]]);
  const high0 = book("HIGH", [[0.7, 400]], [[0.72, 500]]);
  const f = hedgeFill(low0, high0, fee, fee)!;
  // Unchanged books: counts.
  assert.equal(counts(f, recheck(f.contracts, low0, high0, low0, high0, fee, fee)), true);
  // The higher contract's bid drops to 0.62: NO now costs 0.38, the pair nets about $6 less fees: fails.
  const high1 = book("HIGH", [[0.62, 400]], [[0.72, 500]]);
  const r = recheck(f.contracts, low0, high0, low0, high1, fee, fee);
  assert.ok(r.highLate !== null && r.highLate < 20);
  assert.ok(r.lowLate !== null && r.lowLate >= 20);
  assert.equal(counts(f, r), false);
  // Depth gone on one leg: fails.
  const low1 = book("LOW", [[0.58, 500]], [[0.6, 100]]);
  assert.equal(recheck(f.contracts, low0, high0, low1, high0, fee, fee).worst, null);
});

test("eligible picks the long-shot side and joins behind the displayed size", () => {
  const yesShot = eligible({ price: 0.04, size: 900 }, { price: 0.06, size: 250 }, 1000);
  assert.deepEqual(yesShot, { side: "sellYes", yesPrice: 0.06, queueAhead: 250, size: 100, postedAt: 1000, expiresAt: 1000 + ORDER_LIFE_MS });
  const noShot = eligible({ price: 0.93, size: 400 }, { price: 0.95, size: 80 }, 0);
  assert.equal(noShot?.side, "sellNo");
  assert.equal(noShot?.yesPrice, 0.93);
  assert.equal(noShot?.queueAhead, 400);
  assert.equal(eligible({ price: 0.4, size: 10 }, { price: 0.45, size: 10 }, 0), null);
  assert.equal(eligible({ price: 0.05, size: 10 }, { price: 0.11, size: 10 }, 0), null);
});

test("queueFill: the queue ahead is eaten first, a trade through the price fills in full, other trades are ignored", () => {
  const o: PostedOrder = { side: "sellYes", yesPrice: 0.06, queueAhead: 250, size: 100, postedAt: 1000, expiresAt: 10_000 };
  const t = (ts: number, yesPrice: number, count: number, takerSide: "yes" | "no") => ({ ts, yesPrice, count, takerSide });
  assert.equal(queueFill(o, [t(2000, 0.06, 200, "yes")]).filled, 0);
  assert.deepEqual(queueFill(o, [t(2000, 0.06, 200, "yes"), t(3000, 0.06, 90, "yes")]), { filled: 40, firstFillTs: 3000 });
  assert.equal(queueFill(o, [t(2000, 0.06, 1000, "yes")]).filled, 100);
  assert.equal(queueFill(o, [t(2000, 0.07, 1, "yes")]).filled, 100); // level swept
  assert.equal(queueFill(o, [t(2000, 0.05, 500, "yes")]).filled, 0); // someone undercut us
  assert.equal(queueFill(o, [t(2000, 0.06, 500, "no")]).filled, 0); // a seller of YES does not fill a YES offer
  assert.equal(queueFill(o, [t(1000, 0.06, 500, "yes"), t(10_001, 0.06, 500, "yes")]).filled, 0); // outside the order's life
  const n: PostedOrder = { side: "sellNo", yesPrice: 0.93, queueAhead: 50, size: 100, postedAt: 0, expiresAt: 10_000 };
  assert.equal(queueFill(n, [t(5, 0.93, 80, "no")]).filled, 30);
  assert.equal(queueFill(n, [t(5, 0.92, 1, "no")]).filled, 100);
  assert.equal(queueFill(n, [t(5, 0.93, 80, "yes")]).filled, 0);
});

test("settle and collateral for both sides", () => {
  const y: PostedOrder = { side: "sellYes", yesPrice: 0.06, queueAhead: 0, size: 100, postedAt: 0, expiresAt: 1 };
  assert.ok(Math.abs(settle(y, 100, "no") - 6) < 1e-9);
  assert.ok(Math.abs(settle(y, 100, "yes") + 94) < 1e-9);
  assert.ok(Math.abs(collateral(y, 100) - 94) < 1e-9);
  const n: PostedOrder = { side: "sellNo", yesPrice: 0.93, queueAhead: 0, size: 100, postedAt: 0, expiresAt: 1 };
  assert.ok(Math.abs(settle(n, 100, "yes") - 7) < 1e-9);
  assert.ok(Math.abs(settle(n, 100, "no") + 93) < 1e-9);
  assert.ok(Math.abs(collateral(n, 100) - 93) < 1e-9);
});

test("clusteredMean weights by contracts and widens the error when one cluster carries the result", () => {
  const even = clusteredMean([
    { cluster: "a", value: 2, weight: 100 },
    { cluster: "b", value: 2, weight: 100 },
    { cluster: "c", value: 2, weight: 100 },
  ]);
  assert.ok(Math.abs(even.mean - 0.02) < 1e-12 && even.se < 1e-12 && even.clusters === 3);
  const lumpy = clusteredMean([
    { cluster: "a", value: 6, weight: 100 },
    { cluster: "a", value: 6, weight: 100 },
    { cluster: "b", value: -94, weight: 100 },
  ]);
  assert.ok(Math.abs(lumpy.mean - -82 / 300) < 1e-12);
  assert.ok(lumpy.se > 0.1);
});

test("recorder helpers: window, candidates, compact books", () => {
  const top = Date.UTC(2026, 11, 4, 22, 0, 0);
  assert.deepEqual(hedgeWindow(top - 15 * 60_000 + 19_000), { top, active: false });
  assert.deepEqual(hedgeWindow(top - 15 * 60_000 + 20_000), { top, active: true });
  assert.deepEqual(hedgeWindow(top - 1), { top, active: true });
  assert.equal(hedgeWindow(top).active, false);
  assert.equal(isCandidate(0.05, 0.07), true);
  assert.equal(isCandidate(0.85, 0.9), true);
  assert.equal(isCandidate(0.4, 0.45), false);
  assert.equal(isCandidate(0, 1), false); // empty book
  assert.equal(isCandidate(0, 0), false); // no quote reported
  const c = compactBook(book("X", [[0.5, 1], [0.4, 2], [0.3, 3]], [[0.6, 4]]), 2);
  assert.deepEqual(c, { b: [[0.5, 1], [0.4, 2]], a: [[0.6, 4]] });
});
