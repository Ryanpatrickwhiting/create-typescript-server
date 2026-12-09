import { test } from "node:test";
import assert from "node:assert/strict";
import { candidate, continuous, feeModels, firstAtOrAfter, onPrint, onQuote, perFill, verdict, walkHedge } from "./rules.js";
import type { Candidate, Order, Quote } from "./rules.js";
import { replay, type Market } from "../../scripts/maker-taker/replay.js";
import type { TapePrint } from "../../scripts/maker-taker/inputs.js";
// Arithmetic fixtures for deterministic rule tests only. These never enter the research inputs or score.
const series = { feeType: "quadratic", feeMultiplier: 1 };
const primary = feeModels("A", "primary", series);
const level = (price: number, size: number) => ({ price, size });
const base: Candidate = { price: 0.4, size: 10, queue: 12, edge: 0.02 };
const joined = (): Order => onQuote(null, base, 1000)!;
const approx = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test("edge includes both fees at intended order size, with inclusive half-cent threshold", () => {
  const fee = primary.hedge.fee(0.5, 1, "taker");
  const at = 0.5 - fee - 0.005;
  assert.equal(candidate(level(at, 200), level(0.5, 120), primary)?.size, 100);
  assert.equal(candidate(level(at + 0.00001, 200), level(0.5, 120), primary), null);
  assert.equal(candidate(undefined, level(0.5, 100), primary), null);
  assert.equal(candidate(level(at, 10), level(0.5, 0), primary), null);
  const maker = feeModels("A", "primary", { feeType: "quadratic_with_maker_fees", feeMultiplier: 1 });
  assert.equal(candidate(level(at, 2), level(0.5, 100), maker), null);
  assert.equal(candidate(level(0.49, 10), level(0.5, 4.5), feeModels("A", "rebate", series)), null);
  assert.equal(candidate(level(0.48, 10), level(0.5, 4.5), feeModels("A", "rebate", series))?.size, 4.5);
});

test("B uses the fixed rounded Kalshi taker fee even for a zero-multiplier series", () => {
  const b = feeModels("B", "rebate", { feeType: "quadratic", feeMultiplier: 0 });
  assert.equal(candidate(level(0.476, 10), level(0.50, 1), b), null);
  assert.equal(candidate(level(0.475, 10), level(0.50, 1), b)?.size, 1);
});

test("unchanged qualified price keeps queue and size; failing or repricing cancels priority", () => {
  const o = joined();
  assert.equal(onQuote(o, { ...base, queue: 0, size: 50 }, 2000), o);
  assert.equal(onQuote(o, null, 2000), null);
  const rejoined = onQuote(null, { ...base, queue: 90 }, 3000)!;
  assert.equal(rejoined.ahead, 90);
  assert.equal(rejoined.joined, 3000);
  assert.equal(onQuote(o, { ...base, price: 0.42 }, 4000)?.joined, 4000);
});

test("queue depletion, equality, partial overflow and order cap", () => {
  let o = joined();
  for (const qty of [7, 5]) {
    const r = onPrint(o, "YES", { yesPrice: 0.4, size: qty, taker: "NO" });
    assert.equal(r.filled, 0);
    o = r.order;
  }
  assert.equal(o.ahead, 0);
  const partial = onPrint(joined(), "YES", { yesPrice: 0.4, size: 15.5, taker: "NO" });
  assert.equal(partial.filled, 3.5);
  assert.equal(partial.order.remaining, 6.5);
  assert.equal(onPrint(partial.order, "YES", { yesPrice: 0.4, size: 100, taker: "NO" }).filled, 6.5);
});

test("through fills at resting price in full; same-price wrong or unknown aggressor gives no priority", () => {
  const o = joined();
  for (const taker of ["YES", null] as const) {
    const r = onPrint(o, "YES", { yesPrice: 0.4, size: 100, taker });
    assert.equal(r.filled, 0);
    assert.equal(r.order.ahead, 12);
  }
  assert.equal(onPrint(o, "YES", { yesPrice: 0.41, size: 100, taker: "NO" }).filled, 0);
  assert.equal(onPrint(o, "YES", { yesPrice: 0.39, size: 1, taker: null }).filled, 10);
  assert.equal(onPrint(o, "NO", { yesPrice: 0.61, size: 1, taker: "YES" }).filled, 10);
  assert.equal(onPrint(o, "NO", { yesPrice: 0.60, size: 15, taker: "YES" }).filled, 3);
});

test("hedge takes the first eligible quote, walks bids through a loss and preserves uncovered size", () => {
  const quotes = [{ time: 2999 }, { time: 3000 }, { time: 121001 }];
  assert.equal(firstAtOrAfter(quotes, 3000)?.time, 3000);
  assert.equal(firstAtOrAfter(quotes, 3001)?.time, 121001);
  assert.equal(firstAtOrAfter(quotes, 121002), undefined);
  const levels = [level(0.39, 2), level(0.35, 5)];
  const r = perFill(0.4, 5, 0, levels, primary);
  approx(r.price!, 0.366);
  approx(r.net!, 1.83 - 2 - 0.0695 * (2 * 0.39 * 0.61 + 3 * 0.35 * 0.65));
  assert.equal(walkHedge(levels, 10).unhedged, 3);
  assert.equal(perFill(0.4, 10, 0, levels, primary).net, null);
});

test("fee rounding once per Kalshi order across levels or successive partial maker fills", () => {
  const a = feeModels("A", "primary", { feeType: "quadratic_with_maker_fees", feeMultiplier: 1 });
  assert.equal(perFill(0.4, 1, 0, [level(0.5, 1)], a).makerFee, 0.01);
  assert.equal(perFill(0.4, 1, 1, [level(0.5, 1)], a).makerFee, 0);
  assert.equal(perFill(0.4, 2, 0, [level(0.5, 1), level(0.4, 1)], feeModels("B", "primary", series)).hedgeFee, 0.04);
});

test("long gaps cancel on either venue and no print in the interior can fill", () => {
  assert.equal(continuous(0, 60000), true);
  assert.equal(continuous(0, 60001), false);
  const market = (times: number[], p: number): Market => ({ books: times.map(time => ({ time, YES: [level(p, 5)], NO: [] })), after: undefined, beyond: () => undefined });
  const interrupted = [1000, 2000, 63000, 64000, 65000];
  const continuousTimes = [1000, 2000, 3000, 40000, 63000, 64000, 65000];
  const print = (time: number): TapePrint => ({ time, ceil: time, ns: 0, rawTime: new Date(time).toISOString(), id: String(time), yesPrice: 0.39, size: 1, taker: null });
  for (const [restTimes, hedgeTimes] of [[interrupted, continuousTimes], [continuousTimes, interrupted]]) {
    const run = replay({ pair: "test", strategy: "A", scenario: "primary", side: "YES", inverted: false,
      rest: market(restTimes, 0.4), hedge: market(hedgeTimes, 0.45),
      trades: [1000, 2500, 40001, 63000, 63100].map(print), missing: [], fees: primary, first: 1000, last: 65000 });
    assert.equal(run.fills.length, 1);
    assert.equal(run.fills[0].joinTime, new Date(63000).toISOString());
    assert.equal(run.fills[0].hedgeTime, null);
  }
});

test("a condition failure before a print cancels, and a late hedge uses the first book even at a loss", () => {
  const m = (q: [
    number,
    number
  ][]): Market => ({ books: q.map(([time, p]): Quote => ({ time, YES: [level(p, 10)], NO: [] })), after: undefined, beyond: () => undefined });
  const r = m([[0, 0.40], [1000, 0.4], [2000, 0.4], [3000, 0.4]]);
  const h = m([[0, 0.5], [1000, 0.4], [2000, 0.5], [3000, 0.5], [124000, 0.35]]);
  const trade = (time: number): TapePrint => ({ time, ceil: time, ns: 0, id: String(time), rawTime: new Date(time).toISOString(), yesPrice: 0.39, size: 1, taker: null });
  const run = replay({ pair: "test", scenario: "primary", strategy: "A", side: "YES", inverted: false, rest: r, hedge: h, trades: [trade(1500), trade(2100)], missing: [], fees: primary, first: 0, last: 124000 });
  assert.equal(run.fills.length, 1);
  assert.equal(run.fills[0].late, true);
  assert.ok(run.fills[0].net! < 0);
});

test("combined verdict uses fill dates in UTC, dollars per contract, and all six thresholds", () => {
  const obs = Array.from({ length: 30 }, (_, i) => ({ pair: String(i % 5), fillTime: `2026-12-0${3 + i % 3}T01:00:00Z`, size: 100, net: i % 3 === 2 ? -1 : 1.5 }));
  const r = verdict(obs);
  assert.equal(r.pass, true);
  assert.equal(r.net, 20);
  assert.equal(r.positiveDays, 2);
  assert.equal(verdict(obs.slice(1)).checks.fillCount, false);
  assert.equal(verdict(obs.map(f => ({ ...f, pair: "one" }))).checks.pairCount, false);
  assert.equal(verdict(obs.map(f => ({ ...f, fillTime: obs[0].fillTime }))).checks.dayCount, false);
  assert.equal(verdict(obs.map(f => ({ ...f, size: 1000 }))).checks.mean, false);
  assert.equal(verdict(obs.map(f => ({ ...f, net: f.net - 0.01 }))).checks.net, false);
  assert.equal(verdict(obs.map((f, i) => ({ ...f, net: i % 3 === 0 ? 10 : -1 }))).checks.positiveDays, false);
  assert.equal(verdict([]).pass, false);
  const incomplete = verdict([...obs, { ...obs[0], net: null }]);
  assert.equal(incomplete.checks.net, null);
  assert.equal(incomplete.pass, null);
});
