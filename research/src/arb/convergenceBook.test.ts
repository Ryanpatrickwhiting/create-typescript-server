import assert from "node:assert/strict";
import { test } from "node:test";
import type { BinaryBook, ContractPair, FeeModel } from "../types.js";
import { kalshiFeeModel, polymarketFeeModel } from "../venues/fees.js";
import { findArb } from "./engine.js";
import { coverage, matchBooks, quoteExit, replayPair, summarize, type MatchedBooks, type Strategy } from "./convergenceBook.js";

const day = 86_400_000;
const pair: ContractPair = {
  id: "test", topic: "other", a: { venue: "kalshi", marketId: "A", label: "A" },
  b: { venue: "polymarket", marketId: "B", label: "B" }, settlesAt: 4 * day,
  resolution: "identical", rationale: "", resolutionDifferences: [],
};
const free: FeeModel = { venue: "kalshi", fee: () => 0, notes: "" };
const kalshi = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
const poly = polymarketFeeModel({ feesEnabled: true, feeSchedule: { rate: 0.01, exponent: 1, takerOnly: true, rebateRate: 0 } });
const options = { theta: 0, maxContracts: 1000, maxSkewMs: 5000 };
const hold: Strategy = { fill: "same", maxOpen: 1, target: "hold" };
type Levels = [number, number][];
function book(ts: number, venue: "kalshi" | "polymarket", bids: Levels, asks: Levels): BinaryBook {
  const levels = (rows: Levels) => rows.map(([price, size]) => ({ price, size }));
  return { ts, venue, marketId: venue === "kalshi" ? "A" : "B", yesBids: levels(bids), yesAsks: levels(asks) };
}
function snapshot(ts: number, ask = 0.4, bid = 0.6, size = 10, sellYes = 0.25, buyYes = 0.75): MatchedBooks {
  return { ts, a: book(ts, "kalshi", [[sellYes, size]], [[ask, size]]), b: book(ts, "polymarket", [[bid, size]], [[buyYes, size]]) };
}
const close = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-9, `${x} differs from ${y}`);
const run = (books: MatchedBooks[], strategy = hold, theta = 0) =>
  replayPair(pair, books, free, free, { ...options, theta }, [strategy])[0].trades;

test("nearest B matches scanDb ties, permits reuse, includes the skew boundary and counts gaps over five minutes", () => {
  const a = [0, 4, 9, 16, 300_011, 600_012].map(t => snapshot(t).a);
  const b = [-5, 5, 11, 300_011, 600_012].map(t => snapshot(t).b);
  const matches = matchBooks(a, b, 5);
  assert.deepEqual(matches.map(m => m.b.ts), [5, 5, 11, 11, 300_011, 600_012]);
  assert.deepEqual(coverage(matches), { first: 5, last: 600_012, matched: 6, gaps: 1 });
  assert.deepEqual(matchBooks([snapshot(17).a], [snapshot(11).b], 5), []);
  assert.deepEqual(coverage([]), { first: null, last: null, matched: 0, gaps: 0 });
});

test("entry uses the engine's best safe fill, including depth, fees and the contract cap", () => {
  const a = book(10, "kalshi", [[0.75, 20]], [[0.28, 4], [0.35, 10]]);
  const b = book(12, "polymarket", [[0.59, 10]], [[0.50, 10]]);
  const limited = { ...options, maxContracts: 8 };
  for (const p of [pair, { ...pair, unsafeDirections: ["yesA_noB" as const] }]) {
    const [best] = findArb(p, a, b, kalshi, poly, limited).sort((x, y) => y.netProfit - x.netProfit);
    const [trade] = replayPair(p, matchBooks([a], [b], 5), kalshi, poly, limited, [hold])[0].trades;
    assert.deepEqual(trade.entry, best);
    assert.equal(trade.entry.contracts, 8);
    assert.equal(trade.entryTs, 12);
    assert.equal(trade.pnl, best.netProfit);
    close(trade.entry.cost + trade.entry.fees, 8 - trade.pnl);
    assert.ok(!p.unsafeDirections?.includes(trade.entry.direction));
  }
});

test("a full exit sells YES into bids and NO via YES asks, fees each price and rounds Kalshi once", () => {
  const entry = snapshot(0);
  const [fill] = findArb(pair, entry.a, entry.b, kalshi, poly);
  const a = book(1, "kalshi", [[0.8, 4], [0.5, 8]], []);
  const b = book(1, "polymarket", [], [[0.1, 3], [0.4, 9]]);
  const exit = quoteExit(fill, a, b, kalshi, poly)!;
  close(exit.proceeds, 4 * 0.8 + 6 * 0.5 + 3 * 0.9 + 7 * 0.6);
  // Kalshi ceil_cent(0.07 * (4*.16 + 6*.25)) and Poly .01 * (3*.09 + 7*.24).
  close(exit.fees, 0.15 + 0.0195);
  close(exit.pnl, 13.1 - 0.1695 - 8 - 0.17 - 0.024);
  assert.equal(quoteExit(fill, book(1, "kalshi", [[0.8, 9]], []), b, kalshi, poly), null);
  assert.equal(quoteExit(fill, a, book(1, "polymarket", [], [[0.1, 9.99]]), kalshi, poly), null);
});

test("an inverted contract sells the native sides recorded by the engine", () => {
  const p = { ...pair, a: { ...pair.a, inverted: true } };
  const entry = snapshot(0, 0.3, 0.25, 10, 0.2, 0.4);
  const exit = snapshot(1, 0.6, 0.55, 10, 0.5, 0.65);
  const [trade] = replayPair(p, [entry, exit], free, free, options, [{ ...hold, target: 1 }])[0].trades;
  assert.equal(trade.entry.legB.side, "YES");
  assert.equal(trade.early, true);
  close(trade.pnl, 10.5 - 7);
});

test("a later nonpositive fill re-arms a direction, while a positive fill below theta keeps it blocked", () => {
  const books = [snapshot(1), snapshot(2, 0.59), snapshot(3), snapshot(4, 0.61), snapshot(5)];
  const trades = run(books, { ...hold, maxOpen: 5 }, 0.05);
  assert.deepEqual(trades.map(t => t.entryTs), [1, 5]);
  assert.deepEqual(run(books, hold, 0.05).map(t => t.entryTs), [1]);
});

test("next reprices and resizes at the next matched pair and skips expired, sub-threshold or final signals", () => {
  const strategy = { ...hold, fill: "next" as const };
  const entry = snapshot(1);
  const fill = snapshot(60_000, 0.45, 0.6, 3);
  const [trade] = run([entry, fill], strategy, 0.15);
  assert.equal(trade.entryTs, 60_000);
  assert.equal(trade.entry.contracts, 3);
  close(trade.entry.netProfit, 0.45);
  assert.deepEqual(run([entry, fill], strategy, 0.16), []);
  const reversed = snapshot(2, 0.8, 0.4, 10, 0.7, 0.5);
  assert.deepEqual(run([entry, reversed], strategy), []);
  assert.deepEqual(run([entry], strategy), []);
  assert.deepEqual(run([entry, snapshot(pair.settlesAt)], strategy), []);
});

test("all exit targets apply to net dollars at later snapshots, with open positions held to settlement", () => {
  const books = [snapshot(0), snapshot(1, 0.6, 0.4, 10, 0.41, 0.59),
    snapshot(2, 0.6, 0.4, 10, 0.48, 0.55), snapshot(3, 0.6, 0.4, 10, 0.5, 0.5)];
  const results = replayPair(pair, books, free, free, options,
    (["hold", 1, 0.5, 0] as const).map(target => ({ ...hold, target })));
  assert.deepEqual(results.map(r => r.trades[0].endTs), [pair.settlesAt, 3, 2, 1]);
  const held = summarize(results[0].trades);
  assert.deepEqual([held.entries, held.early, held.held, held.medianEarlyHours], [1, 0, 1, null]);
  close(held.pnl, 2);
  close(held.capitalDays, 32);
  assert.equal(run([snapshot(1)], { ...hold, target: 0 })[0].early, false);
});

test("concurrent exits and a new entry share depth, including when the nearest B snapshot is reused", () => {
  const crossBack = snapshot(4, 0.8, 0.5, 10, 0.72, 0.66);
  const books = [snapshot(1), snapshot(2, 0.7), snapshot(3), crossBack,
    { ...crossBack, a: { ...crossBack.a, ts: 5 }, ts: 5 }];
  const trades = run(books, { ...hold, target: 1, maxOpen: 5 });
  assert.deepEqual(trades.map(t => [t.entryTs, t.endTs, t.early]), [[1, 4, true], [3, pair.settlesAt, false]]);
  assert.equal(crossBack.b.yesAsks[0].size, 10);
});

test("a failed full unwind leaves depth available to a smaller position", () => {
  const trades = run([snapshot(1), snapshot(2, 0.7), snapshot(3, 0.4, 0.6, 4),
    snapshot(4, 0.8, 0.45, 5, 0.5, 0.5)], { ...hold, target: 1, maxOpen: 5 });
  assert.deepEqual(trades.map(t => [t.entry.contracts, t.early]), [[4, true], [10, false]]);
});

test("portfolio annualization weights capital-days and the median uses individual early holding times", () => {
  const [first] = run([snapshot(0), snapshot(day, 0.6, 0.4, 10, 0.5, 0.5)], { ...hold, target: 1 });
  const [second] = run([snapshot(0), snapshot(2 * day, 0.6, 0.4, 10, 0.5, 0.5)], { ...hold, target: 1 });
  const [third] = run([snapshot(day, 0.4, 0.6, 5)]);
  const s = summarize([first, second, third]);
  close(s.pnl, 5);
  close(s.capitalDays, 8 * 1 + 8 * 2 + 4 * 3);
  close(s.annualized!, 5 / 36 * 365);
  assert.deepEqual([s.entries, s.early, s.held, s.contracts, s.medianEarlyHours], [3, 2, 1, 25, 36]);
  assert.equal(summarize([]).annualized, null);
});
