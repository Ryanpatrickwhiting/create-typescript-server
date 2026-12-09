import test from "node:test";
import assert from "node:assert/strict";
import { selectWindows, scope, settlement, tradeTotals, dayTotals, totals, ratio, decide, cuts, MAKER } from "./rules.js";
import type { Market, Trade } from "./rules.js";

const m: Market = { ticker: "handmade", leg_count: 2, status: "finalized", result: "scalar",
  settlement_value_dollars: "0.4000", expected_expiration_time: "2026-12-06T00:00:00Z" };
const close = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a-b) < 1e-12, String(a));

test("all blocks select one disjoint 20-second window by the feasibility hash convention", () => {
  const windows = selectWindows();
  assert.equal(windows.length, 228);
  assert.equal(new Set(windows.map(w => w.day + "/" + w.block)).size, 228);
  for (const w of windows) {
    const offset = w.start - Date.parse(w.day) / 1000;
    assert.equal(Math.floor(offset / 21600), w.block);
    assert.equal(offset % 20, 0);
    assert.equal(w.end - w.start, 20);
  }
  assert.equal(windows[0].start, Date.parse("2026-10-10T04:02:00Z") / 1000);
  assert.equal(windows.at(-1)!.start, Date.parse("2026-12-05T19:47:20Z") / 1000);
});
test("scope uses scheduled expiry even for an early-finalized loser", () => {
  assert.equal(scope(m), "in");
  const long = { ...m, result: "no", settlement_value_dollars: "0", close_time: "2026-10-11T00:00:00Z",
    latest_expiration_time: "2027-01-01T00:00:00Z", expected_expiration_time: "2026-12-07T00:00:00Z" };
  assert.equal(scope(long), "out");
  assert.equal(scope({...long, expected_expiration_time: null}), "out");
  assert.equal(scope({...m, expected_expiration_time: null}), "unknown");
});
test("pending markets keep scope and never yield a payout", () => {
  const pending = { ...m, status: "determined" };
  assert.equal(scope(pending), "in");
  assert.equal(settlement(pending), null);
  assert.equal(settlement({...m, settlement_value_dollars: null}), null);
});
test("scalar payoff, unrounded fees and quantity", () => {
  const cash = settlement(m)!;
  close(cash, 0.4);
  const row = tradeTotals(2, 0.25, cash);
  close(row.premium, 0.5); close(row.payout, 0.8); close(row.fees, 0.02625); close(row.net, -0.32625);
  close(tradeTotals(2, 0.25, cash, MAKER).fees, 0.013125);
  close(tradeTotals(2, 0.25, cash, 0).net, -0.3);
  close(tradeTotals(0.25, 0.5, 0).premium, 0.125);
  assert.throws(() => settlement({...m, settlement_value: 70}));
});
test("pool by day before computing the ratio SE", () => {
  // Day premiums 1,2,3 and nets 0,1,2. Residuals -1/2,0,1/2 sum to zero.
  const rows = [[1,1,0],[2,2,1],[3,1,1],[3,2,1]].map(([d,premium,net]) => ({
    day: String(d), amounts: {...totals(), trades: 1, premium, net},
  }));
  const result = ratio(dayTotals(rows).values());
  close(result.margin, 0.5); close(result.se, Math.sqrt(3)/12); close(result.t, 2*Math.sqrt(3));
  assert.equal(result.days, 3); assert.equal(result.positiveDays, 2);
});
test("all pass boundaries, strict half signs and pending premium override", () => {
  const sample = { ...ratio([]), days: 45, margin: 0.02, t: 2.5, positiveDays: 35 };
  assert.equal(decide(sample, 0.01, 0.02, 0.02, true).verdict, "pass");
  assert.equal(decide(sample, 0, 0.02, 0.02, true).verdict, "fail");
  assert.equal(decide({...sample, positiveDays: 34}, 1, 1, 0, true).verdict, "fail");
  assert.equal(decide(sample, 1, 1, 0.020001, true).verdict, "inconclusive");
  assert.equal(decide(sample, 1, 1, 0, false).verdict, "inconclusive");
});
test("YES taker leaves the YES seller resting, with legacy fallback and unknown misses", () => {
  const trade: Trade = {trade_id:"test",ticker:"handmade",created_time:"2026-10-10T00:00:00Z",
    count_fp:"1",yes_price_dollars:"0.50",taker_outcome_side:"yes",taker_side:"no"};
  assert.equal(cuts(trade,m).sellerSide,"resting");
  assert.equal(cuts({...trade,taker_outcome_side:null},m).sellerSide,"taking");
  assert.equal(cuts(trade,m).price,"15 to 50c"); assert.equal(cuts(trade,m).misses,"unknown");
});
