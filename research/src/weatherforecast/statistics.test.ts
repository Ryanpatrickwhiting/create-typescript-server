import assert from "node:assert/strict";
import test from "node:test";
import { compareForecasts, SCORE_DATES, summarizeDays, type Comparison } from "./statistics.js";

test("all 70 dates enter the daily statistic, and November 4 and 5 belong to different halves", () => {
  const stat = summarizeDays([
    { date: "2026-11-04", netUnits: 10_000 },
    { date: "2026-11-04", netUnits: -5_000 },
    { date: "2026-11-05", netUnits: 0 },
  ]);
  assert.equal(stat.daily.length, 70);
  assert.equal(stat.daily[0].date, "2026-10-01");
  assert.equal(stat.daily[69].date, "2026-12-09");
  assert.deepEqual(stat.daily[34], { date: "2026-11-04", trades: 2, netDollars: 0.5 });
  assert.deepEqual(stat.daily[35], { date: "2026-11-05", trades: 1, netDollars: 0 });
  assert.equal(stat.firstHalfDollars, 0.5);
  assert.equal(stat.secondHalfDollars, 0);
  assert.equal(stat.meanNetDollars, 0.5 / 3);
  assert.equal(stat.t, 1);
  assert.deepEqual(stat.conditions, { trades: false, mean: true, t: false, halves: false });
});

test("the 300-trade and two-cent pass bars include equality", () => {
  const trades = Array.from({ length: 300 }, (_, i) => ({ date: SCORE_DATES[i % 70], netUnits: 200 }));
  const score = summarizeDays(trades);
  assert.equal(score.verdict, "PASS");
  assert.equal(score.meanNetDollars, 0.02);
  assert.equal(score.totalNetDollars, 6);
  assert.equal(summarizeDays(trades.slice(1)).conditions.trades, false);
  trades[0].netUnits--;
  assert.equal(summarizeDays(trades).conditions.mean, false);
});

test("t uses the sample SE and includes a positive 2.5 exactly", () => {
  const trades = SCORE_DATES.map((date, i) => ({ date, netUnits: i ? 3 : 143 }));
  const stat = summarizeDays(trades);
  assert.equal(stat.t, 2.5);
  assert.equal(stat.conditions.t, true);
  trades[0].netUnits++;
  assert.equal(summarizeDays(trades).conditions.t, false);
  assert.equal(summarizeDays(trades.map(t => ({ ...t, netUnits: -t.netUnits }))).conditions.t, false);
});

test("no trades or an uncomputable daily t cannot pass", () => {
  const score = summarizeDays([]);
  assert.equal(score.meanNetDollars, null);
  assert.equal(score.t, null);
  assert.equal(score.verdict, "FAIL");
  assert.equal(summarizeDays(SCORE_DATES.map(date => ({ date, netUnits: 201 }))).t, null);
  assert.throws(() => summarizeDays([{ date: "2026-09-30", netUnits: 12 }]));
});

test("Brier scores and CR1 regression use all markets, pooling score contributions within date", () => {
  const rows: Comparison[] = [];
  for (const [i, date] of SCORE_DATES.slice(0, 3).entries()) {
    rows.push({ date, model: 0.25, mid: 0.5, outcome: i === 0 ? 1 : 0 });
    rows.push({ date, model: 0.75, mid: 0.5, outcome: i === 0 ? 0 : 1 });
  }
  const fit = compareForecasts(rows);
  assert.equal(fit.markets, 6);
  assert.equal(fit.dates, 3);
  assert.equal(fit.brierMid, 0.25);
  assert.equal(fit.brierModel, 11 / 48);
  assert.equal(fit.slope, 2 / 3);
  assert.equal(fit.intercept, 0);
  // The three cluster scores are -1/3, 1/6, 1/6. Sxx = 3/8 and the CR1 factor is 15/8.
  assert.ok(fit.slopeSE !== null && Math.abs(fit.slopeSE - Math.sqrt(20) / 3) < 1e-12);
});

test("unidentified slopes and unidentified clustered errors are reported separately", () => {
  const rows: Comparison[] = [
    { date: "2026-10-01", mid: 0, model: 0.5, outcome: 0 },
    { date: "2026-10-01", mid: 0, model: 1, outcome: 1 },
  ];
  assert.deepEqual(compareForecasts(rows), {
    markets: 2, dates: 1, brierMid: 0.5, brierModel: 0.125,
    intercept: -1, slope: 2, slopeSE: null,
  });
  assert.equal(compareForecasts([rows[0], rows[0]]).slope, null);
  assert.equal(compareForecasts([]).brierModel, null);
});
