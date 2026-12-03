import assert from "node:assert/strict";
import { test } from "node:test";
import type { ContractPair } from "../types.js";
import type { ArbFill } from "./engine.js";
import { buildAlertRecord, canAlert, eligiblePair, meetsThresholds } from "./watch.js";

const now = Date.UTC(2026, 0, 1);
const pair: ContractPair = {
  id: "test-inverted", topic: "other",
  a: { venue: "kalshi", marketId: "A", label: "Above the threshold" },
  b: { venue: "polymarket", marketId: "B", label: "At or below the threshold", inverted: true },
  settlesAt: now + 10 * 86_400_000,
  resolution: "equivalent_with_caveats", rationale: "",
  resolutionDifferences: ["The sources round differently.", "A revision can affect settlement."],
};

const fill = {
  direction: "yesA_noB", contracts: 100, vwapA: 0.33, vwapB: 0.45,
  legA: { side: "YES", levelsUsed: 2 }, legB: { side: "YES", levelsUsed: 1 },
  cost: 78, fees: 2, netProfit: 20, netReturn: 0.25, annualizedReturn: 9.125, daysToSettlement: 10,
  topOfBookGrossEdge: 0.23,
} satisfies ArbFill;

test("eligibility matches the default scanner for either leg order and either allowed resolution", () => {
  assert.ok(eligiblePair(pair));
  assert.ok(eligiblePair({ ...pair, a: pair.b, b: pair.a, resolution: "identical" }));
  assert.ok(!eligiblePair({ ...pair, resolution: "materially_different" }));
  assert.ok(!eligiblePair({ ...pair, a: { ...pair.a, venue: "predictit" } }));
  assert.ok(!eligiblePair({ ...pair, b: { ...pair.b, venue: "predictit" } }));
});

test("a fill exactly on both thresholds qualifies", () => {
  assert.ok(meetsThresholds({ ...fill, annualizedReturn: 0.15 }, 20, 0.15));
});

test("falling short on either threshold disqualifies a fill", () => {
  assert.ok(!meetsThresholds({ ...fill, netProfit: 19.9999 }, 20, 0.15));
  assert.ok(!meetsThresholds({ ...fill, annualizedReturn: 0.149999 }, 20, 0.15));
});

test("null annualized return cannot qualify even with a zero minimum", () => {
  assert.ok(!meetsThresholds({ ...fill, annualizedReturn: null }, 20, 0));
});

const lastAlert = { time: now, netProfit: 20 };
const cooldown = 15 * 60_000;

test("a first alert qualifies, then an unchanged fill is suppressed until the exact cooldown boundary", () => {
  assert.ok(canAlert(undefined, 20, now, cooldown));
  assert.ok(!canAlert(lastAlert, 20, now + cooldown - 1, cooldown));
  assert.ok(canAlert(lastAlert, 20, now + cooldown, cooldown));
  assert.ok(canAlert(lastAlert, 20, now, 0));
});

test("profit must reach 1.5 times the last alert to break cooldown", () => {
  assert.ok(!canAlert(lastAlert, 29.9999, now + 1, cooldown));
  assert.ok(canAlert(lastAlert, 30, now + 1, cooldown));
  const reAlert = { time: now + 1, netProfit: 30 };
  assert.ok(!canAlert(reAlert, 30, now + cooldown, cooldown));
  assert.ok(canAlert(reAlert, 45, now + cooldown, cooldown));
});

test("JSON alert preserves unrounded financials, actual inverted sides, identifiers and every caveat", () => {
  const record = buildAlertRecord(pair, fill, now);
  assert.deepEqual(JSON.parse(JSON.stringify(record)), {
    time: "2026-01-01T00:00:00.000Z", pairId: "test-inverted", topic: "other", direction: "yesA_noB",
    legA: {
      venue: "kalshi", marketId: "A", label: "Above the threshold", side: "YES",
      description: 'Buy YES on kalshi for "Above the threshold" (A)', vwap: 0.33,
    },
    legB: {
      venue: "polymarket", marketId: "B", label: "At or below the threshold", side: "YES",
      description: 'Buy YES on polymarket for "At or below the threshold" (B)', vwap: 0.45,
    },
    contracts: 100, capital: 80, fees: 2, netProfit: 20, netReturn: 0.25, annualizedReturn: 9.125,
    daysToSettlement: 10, settlesAt: "2026-01-11T00:00:00.000Z", resolution: "equivalent_with_caveats",
    resolutionDifferences: ["The sources round differently.", "A revision can affect settlement."],
  });
});
