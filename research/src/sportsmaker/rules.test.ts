// All fixtures in this file are synthetic unit-test data.
import test from "node:test";
import assert from "node:assert/strict";
import { candidate, feeModels, onQuote } from "../makertaker/rules.js";
import { distribution, evaluate, fillPrint, frames, offer, result, type TapePrint } from "./rules.js";
import { settlement, identicalLine, type Pair } from "./matcher.js";
import { kalshiSide, type Snapshot } from "./books.js";
import { print, tapeDates } from "./tape.js";
import type { KGame, USMarket } from "./catalog.js";
const pair: Pair = { game: "fixture", ticker: "fixture-k", slug: "fixture-u", series: "series", league: "test", scheduledStart: "",
  outcome: { inverted: false, kalshiYES: "Home", pmusLong: "Home" }, evidence: {}, fees: { kalshi: { feeMultiplier: 1, feeType: "quadratic", makerCoefficient: 0, takerCoefficient: .07 },
    pmus: { maker: 0, taker: .0695, rebatedTaker: .02085 } } };
const level = (price: number, size: number) => ({ price, size });
const snap = (venue: "kalshi" | "pmus", t: number, slot: number, price: number): Snapshot => ({ venue, id: venue, slot, time: t, t0: t, t1: t + 10, YES: [level(price, 125)], NO: [] });
const trade = (time: number, yesPrice: number, size: number, taker: "NO" | "YES" = "NO"): TapePrint => ({ time, yesPrice, size, taker, id: String(time), subMs: 0 });
test("synthetic queue retains priority, consumes only opposing flow, caps trade-through and resets after cancellation", () => {
  const c = candidate(level(.30, 18), level(.35, 125), feeModels("A", "primary", pair.fees.kalshi))!;
  const o = onQuote(null, c, 1000)!;
  assert.equal(o.size, 100);
  assert.equal(onQuote(o, { ...c, queue: 0, size: 2 }, 2000), o);
  assert.equal(fillPrint(o, "YES", trade(2000, .30, 50, "YES"), "print-capped").filled, 0);
  const first = fillPrint(o, "YES", trade(2100, .30, 20), "print-capped");
  assert.equal(first.filled, 2);
  assert.equal(first.order.ahead, 0);
  assert.equal(fillPrint(first.order, "YES", trade(2200, .29, 3), "print-capped").filled, 3);
  assert.equal(fillPrint(first.order, "YES", trade(2200, .29, 3), "complete-through-secondary").filled, 98);
  assert.equal(onQuote(o, null, 2300), null);
  assert.equal(onQuote(null, c, 2400)?.ahead, 18);
});
test("synthetic sub-ms fill hedges at first eligible fresh quote even at a loss, with depth and latency reported", () => {
  const k = [snap("kalshi", 1000, 0, .30), snap("kalshi", 2000, 1, .30)];
  const u = [snap("pmus", 1000, 0, .36), snap("pmus", 2000, 1, .36), snap("pmus", 3500, 2, .7), snap("pmus", 3550, 3, .25)];
  u[3].YES = [level(.25, 1), level(.24, 3)];
  const t = print("1970-01-01T00:00:01.500000100Z", "print", ".29", "4", "NO");
  const f = evaluate(pair, frames(k, u), u, [t], "A", "primary", "print-capped");
  assert.equal(f.length, 1);
  assert.equal(f[0].size, 4);
  assert.equal(f[0].hedgeTime, 3550);
  assert.equal(f[0].hedgeLevels.length, 2);
  assert.ok(f[0].net! < 0);
  assert.equal(f[0].late, false);
  assert.equal(evaluate(pair, frames(k, u), u.slice(0, 3), [t], "A", "primary", "print-capped")[0].net, null);
  const late = snap("pmus", 121501, 4, .29);
  assert.equal(evaluate(pair, frames(k, u), [late], [t], "A", "primary", "print-capped")[0].late, true);
});
test("synthetic exact join tie, missing cycles, stale quotes and unavailable direction", () => {
  const k = [snap("kalshi", 1000, 0, .30), snap("kalshi", 2000, 1, .30)], u = [snap("pmus", 1000, 0, .36), snap("pmus", 2000, 1, .36)];
  assert.equal(evaluate(pair, frames(k, u), u, [trade(1010, .29, 10)], "A", "primary", "print-capped").length, 0);
  k[1].slot = u[1].slot = 2;
  assert.equal(evaluate(pair, frames(k, u), u, [trade(1500, .29, 10)], "A", "primary", "print-capped").length, 0);
  const f = frames(k, u)[0];
  assert.equal(offer({ ...f, decision: 63000 }, pair, "A", "YES", "primary"), null);
  const o = onQuote(null, { price: .3, size: 4, queue: 5, edge: .1 }, 0)!;
  assert.equal(fillPrint(o, "YES", { ...trade(1, .3, 100), taker: null }, "print-capped").filled, 0);
});
test("synthetic inversion and fee scenarios affect qualification and order size", () => {
  const k = snap("kalshi", 1000, 0, .30), u = snap("pmus", 1000, 0, .01);
  u.NO = [level(.315, 17)];
  const p = { ...pair, outcome: { ...pair.outcome, inverted: true } };
  const f = frames([k], [u])[0];
  assert.equal(offer(f, p, "A", "YES", "primary"), null);
  assert.equal(offer(f, p, "A", "YES", "rebate")?.size, 17);
});
test("synthetic primary verdict counts games and positive fill dates, accepts exactly half, fails above half", () => {
  const fs = Array.from({ length: 30 }, (_, i) => ({ pair: "g" + (i % 10), fillTime: new Date(Date.UTC(2026, 0, i % 3 + 1)).toISOString(), net: 1 as number | null, size: 100 }));
  assert.equal(result(fs).pass, true);
  for (const f of fs)
    if (f.pair === "g0")
      f.net = 9;
  assert.equal(result(fs).pass, true);
  fs[0].net = 9.01;
  assert.equal(result(fs).checks.concentration, false);
  fs[0].net = null;
  assert.equal(result(fs).pass, false);
  assert.equal(result(fs.slice(0, 9)).checks.gameCount, false);
});
test("synthetic signed lines distinguish teams, opposing cover, total, and integer pushes", () => {
  const sides = [{ yes_sub_title: "Home" }, { yes_sub_title: "Away" }] as KGame["markets"];
  const km = { yes_sub_title: "Away wins by over 2.5 points", floor_strike: 2.5 } as KGame["markets"][number];
  const g = { markets: [km] } as KGame;
  const u = { marketType: "spreads", line: 2.5, marketSides: [{ long: true, description: "+2.50" }, { long: false, description: "-2.50" }] } as USMarket;
  assert.equal(identicalLine(u, g, sides, 0)?.inverted, true);
  assert.equal(identicalLine(u, g, sides, 1), null);
  assert.equal(identicalLine({ ...u, line: 2 }, g, sides, 0), null);
  assert.equal(identicalLine({ ...u, line: 1.5 }, g, sides, 0), null);
});
test("synthetic published terms must cover exceptional cases with a common payout", () => {
  const s = "Overtime is included. A draw resolves to $0.50. If postponed beyond 48 hours, resolve to $0.50. If cancelled, resolve to $0.50.";
  assert.equal(settlement(s, s), null);
  assert.notEqual(settlement(s, s.replace("48", "72")), null);
  assert.notEqual(settlement(s.replace("Overtime", "Time"), s), null);
  assert.notEqual(settlement(s, s + " The exchange can use a fair price."), null);
});
test("synthetic Kalshi ascending bid ladders retain best ten and fractional size; report missing intervals", () => {
  const b = kalshiSide(Array.from({ length: 15 }, (_, i) => [(.01 + i * .01).toFixed(2), "1.75"]));
  assert.equal(b.length, 10);
  assert.deepEqual(b[0], level(.15, 1.75));
  assert.equal(b.at(-1)?.price, .06);
  assert.equal(distribution([]), null);
  assert.deepEqual(tapeDates(Date.parse("2026-12-08T21:59:00Z"), Date.parse("2026-12-08T22:01:00Z")), ["20261208", "20261209"]);
});
