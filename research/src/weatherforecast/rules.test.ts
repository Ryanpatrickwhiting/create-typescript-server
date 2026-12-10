import assert from "node:assert/strict";
import test from "node:test";
import {
  feeUnits, inDecisionWindow, netUnits, poolAtDecision, priceUnits, probabilityFromPool,
  satisfiesStrike, spread, standardizedError, tradeRule, yesSettlementUnits,
} from "./rules.js";

const card = { p10: 60, p50: 63, p90: 66 };
const range = { strike_type: "between", floor_strike: 62, cap_strike: 63 };
const at = (iso: string) => Date.parse(iso) / 1000;

test("walk-forward pool runs from September 1 through D-2 inclusive across all stations", () => {
  const errors = ["2026-09-30", "2026-09-29", "2026-08-31", "2026-09-01", "2026-09-29", "2026-10-01"]
    .map((date, i) => ({ date, station: String(i), issuedSeconds: at("2026-10-01T00:00Z"),
      error: standardizedError(64 + i, card) }));
  assert.deepEqual(poolAtDecision(errors, at("2026-10-01T00:00Z")).pool, [errors[1].error, errors[3].error, errors[4].error]);
});

test("full-day report revisions enter once as of publication; a partial-only day contributes no edition", () => {
  const early = { station: "KATL", date: "2026-09-29", issuedSeconds: at("2026-09-30T06:00Z"), error: standardizedError(64, card) };
  const revision = { ...early, issuedSeconds: at("2026-10-01T10:00Z"), error: standardizedError(66, card) };
  // There is no full-day CLI row for the other station until after both October 1 decisions.
  const delayed = { ...early, station: "KDEN", issuedSeconds: at("2026-10-01T10:01Z") };
  const history = [revision, early, delayed, early];
  assert.deepEqual(poolAtDecision(history, at("2026-10-01T00:00Z")), { pool: [early.error], conflictingCityDays: 0 });
  assert.deepEqual(poolAtDecision(history, at("2026-10-01T10:00Z")).pool, [revision.error]);
  assert.deepEqual(poolAtDecision(history, at("2026-10-02T00:00Z")).pool, [revision.error, delayed.error]);
});

test("a timestamp with conflicting highs supplies no observation until a later edition resolves it", () => {
  const first = { station: "KATL", date: "2026-09-29", issuedSeconds: at("2026-09-30T06:00Z"), error: standardizedError(64, card) };
  const sameTime = { ...first, error: standardizedError(65, card) };
  const correction = { ...first, issuedSeconds: at("2026-10-01T04:00Z") };
  const history = [sameTime, first, first, correction];
  assert.deepEqual(poolAtDecision(history, at("2026-10-01T00:00Z")), { pool: [], conflictingCityDays: 1 });
  assert.deepEqual(poolAtDecision(history, at("2026-10-01T10:00Z")), { pool: [correction.error], conflictingCityDays: 0 });
});

test("strike boundaries follow the exchange's whole-degree buckets", () => {
  assert.equal(satisfiesStrike(62, range), true);
  assert.equal(satisfiesStrike(63, range), true);
  assert.equal(satisfiesStrike(64, range), false);
  const lower = { strike_type: "less", floor_strike: null, cap_strike: 62 };
  const upper = { strike_type: "greater", floor_strike: 63, cap_strike: null };
  assert.equal(satisfiesStrike(62, lower), false);
  assert.equal(satisfiesStrike(61, lower), true);
  assert.equal(satisfiesStrike(63, upper), false);
  assert.equal(satisfiesStrike(64, upper), true);
  assert.throws(() => satisfiesStrike(64, { ...upper, floor_strike: null }));
});

test("empirical probability includes every eligible error and rounds both signs of a half upward", () => {
  const past = { p10: 57, p50: 63, p90: 69 };
  const downHalf = standardizedError(62, past);
  const upHalf = standardizedError(64, past);
  const pool = [...Array(251).fill(downHalf), ...Array(249).fill(upHalf)];
  assert.deepEqual(probabilityFromPool(card, pool, range), { hits: 251, poolSize: 500 });
  assert.equal(probabilityFromPool(card, pool.slice(1), range), null);
  assert.equal(spread({ p10: -2, p50: -2, p90: -2 }), 1);
  assert.equal(spread(card), 6 / 2.563);
  const belowFreezing = { p10: -6, p50: -3, p90: 0 };
  assert.deepEqual(probabilityFromPool(belowFreezing, pool, {
    strike_type: "less", floor_strike: null, cap_strike: -2,
  }), { hits: 251, poolSize: 500 });
});

test("fee is the rounded 100-contract fee divided by 100, including whole-cent boundaries", () => {
  assert.equal(feeUnits(priceUnits(0.50)), 175);
  assert.equal(feeUnits(priceUnits(0.30)), 147);
  assert.equal(feeUnits(priceUnits(0.01)), 7);
  assert.equal(feeUnits(priceUnits(0.9975)), 2);
  assert.equal(feeUnits(priceUnits(1)), 0);
  assert.equal(feeUnits(priceUnits(0)), 0);
  assert.throws(() => priceUnits(0.12345));
});

test("trading accepts equality, takes the opposite bid for NO and settles one contract", () => {
  const p = { hits: 5475, poolSize: 10_000 };
  const [yes] = tradeRule(p, 0.49, 0.50, 0.03);
  assert.deepEqual(yes, { side: "YES", entryUnits: 5000, feeUnits: 175 });
  assert.equal(netUnits(yes, yesSettlementUnits("no", null)!), -5175);
  assert.equal(netUnits(yes, yesSettlementUnits("yes", null)!), 4825);
  assert.deepEqual(tradeRule({ ...p, hits: 5474 }, 0.49, 0.50, 0.03), []);
  const [no] = tradeRule({ hits: 0, poolSize: 500 }, 0.99, 1, 0.03);
  assert.deepEqual(no, { side: "NO", entryUnits: 100, feeUnits: 7 });
  assert.equal(netUnits(no, yesSettlementUnits("no", null)!), 9893);
  assert.equal(netUnits(no, yesSettlementUnits("yes", null)!), -107);
  assert.equal(tradeRule({ hits: 250, poolSize: 500 }, 0.7, 0.3, 0.03).length, 2);
});

test("scalar settlement uses the official YES dollar payoff or its NO complement and preserves missing values", () => {
  const yes = { side: "YES" as const, entryUnits: 5000, feeUnits: 175 };
  const no = { ...yes, side: "NO" as const };
  const payout = yesSettlementUnits("scalar", "0.9900")!;
  assert.equal(netUnits(yes, payout), 4725);
  assert.equal(netUnits(no, payout), -5075);
  assert.equal(yesSettlementUnits("scalar", "0.0000"), 0);
  assert.equal(yesSettlementUnits("scalar", null), null);
  assert.equal(yesSettlementUnits("scalar", ""), null);
  assert.equal(yesSettlementUnits(null, null), null);
});

test("the last hour is open at the start, closed at the decision", () => {
  assert.equal(inDecisionWindow(0, 3600), false);
  assert.equal(inDecisionWindow(60, 3600), true);
  assert.equal(inDecisionWindow(3600, 3600), true);
  assert.equal(inDecisionWindow(3660, 3600), false);
});
