import assert from "node:assert/strict";
import { test } from "node:test";
import { cutLevels, hashSample, runningPools } from "./recorder.js";

const program = (over: Record<string, unknown>) => ({
  market_ticker: "A",
  event_ticker: "E",
  series_ticker: "S",
  incentive_type: "liquidity",
  period_reward: 1_000_000,
  start_date: "2026-12-08T05:00:00Z",
  end_date: "2026-12-09T05:00:00Z",
  target_size_fp: "1000.00",
  discount_factor_bps: 5000,
  ...over,
});

test("running pools sum a market's programs per day and skip ones not running", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const pools = runningPools(
    [
      program({}),
      program({ period_reward: 2_800_000, start_date: "2026-12-05T05:00:00Z", end_date: "2026-12-12T05:00:00Z" }),
      program({ market_ticker: "B", start_date: "2026-12-09T05:00:00Z", end_date: "2026-12-10T05:00:00Z" }),
      program({ market_ticker: "C", incentive_type: "volume" }),
    ],
    now,
  );
  assert.deepEqual([...pools.keys()], ["A"]);
  assert.ok(Math.abs(pools.get("A")!.d - 140) < 1e-9); // $100 a day plus $280 over 7 days
  assert.equal(pools.get("A")!.g, 1000);
  assert.equal(pools.get("A")!.f, 0.5);
  assert.deepEqual(pools.get("A")!.p, [
    [Date.parse("2026-12-08T05:00:00Z"), Date.parse("2026-12-09T05:00:00Z"), 100],
    [Date.parse("2026-12-05T05:00:00Z"), Date.parse("2026-12-12T05:00:00Z"), 280],
  ]);
});

test("hash sample is deterministic and independent of input order", () => {
  const all = ["KXA-1", "KXB-2", "KXC-3", "KXD-4", "KXE-5"];
  const a = hashSample(all, 3);
  assert.equal(a.length, 3);
  assert.deepEqual(hashSample([...all].reverse(), 3), a);
});

test("levels are cut three past the one that completes the target, and depth counts everything", () => {
  const rows: [string, string][] = [
    ["0.0100", "5000.00"],
    ["0.2000", "10.00"],
    ["0.2500", "400.00"],
    ["0.2700", "0.00"],
    ["0.2800", "300.00"],
    ["0.2900", "700.00"],
    ["0.1000", "1.00"],
    ["0.0500", "2.00"],
  ];
  const c = cutLevels(rows, 1000);
  assert.deepEqual(c.levels, [[29, 700], [28, 300], [25, 400], [20, 10], [10, 1]]);
  assert.equal(c.depth, 6413);
  assert.deepEqual(cutLevels(null, 1000), { levels: [], depth: 0 });
  // a side that never reaches the target keeps every level
  assert.equal(cutLevels([["0.5000", "10.00"], ["0.4000", "20.00"]], 1000).levels.length, 2);
});
