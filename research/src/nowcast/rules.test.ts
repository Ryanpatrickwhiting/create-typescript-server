import { test } from "node:test";
import assert from "node:assert/strict";
import {
  D_ENTRY_WINDOW_MS, D_HORIZON_MS, S_MAX_STALE_MS, SPREAD_COST,
  easternMs, fee, heldProfit, nearestStrike, normalCdf, parseChart, probAbove, publicMs, reference, scoreGap, scoreMonth, scoreUpdate, sigmaBefore, updates,
  verdictD, verdictS, type Chart, type Trade,
} from "./rules.js";

const raw = (subcaption: string, labels: (string | [string])[], now: string[], actual: string[]) => ({
  chart: { subcaption },
  categories: [{ category: labels.map((l) => (typeof l === "string" ? { label: l } : { label: l[0], vline: "true" })) }],
  dataset: [
    { seriesname: "CPI Inflation", data: now.map((value) => ({ value })) },
    { seriesname: "Actual CPI Inflation", data: actual.map((value) => ({ value })) },
  ],
});

test("parseChart: dated nowcasts, vertical lines skipped, the year rolls over, the published figure is found", () => {
  const c = parseChart(raw("2025-12", ["12/30", "12/31", "01/02", ["CPI Dec"], "01/13"], ["0.30", "0.31", "0.33", ""], ["", "", "", "0.28"]));
  assert.equal(c.target, "2025-12");
  assert.deepEqual(c.points, [{ date: "2025-12-30", value: 0.3 }, { date: "2025-12-31", value: 0.31 }, { date: "2026-01-02", value: 0.33 }]);
  assert.equal(c.actual, 0.28);
  assert.equal(parseChart(raw("2026-11", ["11/02"], ["0.5"], [""])).actual, null);
});

test("easternMs follows daylight time", () => {
  assert.equal(new Date(easternMs("2026-07-01", 10, 30)).toISOString(), "2026-07-01T14:30:00.000Z");
  assert.equal(new Date(publicMs("2026-12-08")).toISOString(), "2026-12-08T15:30:00.000Z");
});

test("normalCdf and probAbove", () => {
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-4);
  assert.ok(Math.abs(normalCdf(-1) - 0.158655) < 1e-5);
  assert.ok(Math.abs(probAbove(0.2, 0.25, 0.1) - 0.5) < 1e-7, "above 0.2 needs at least 0.25");
  assert.ok(probAbove(0.2, 0.35, 0.1) > 0.84 && probAbove(0.3, 0.25, 0.1) < 0.16);
});

test("sigmaBefore uses only earlier months and needs enough of them", () => {
  const charts: Chart[] = Array.from({ length: 30 }, (_, i) => ({ target: `20${10 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, points: [{ date: "x", value: 0.2 }], actual: i % 2 ? 0.3 : 0.1 }));
  assert.equal(sigmaBefore(charts, "2011-06"), null, "17 earlier months");
  assert.ok(Math.abs(sigmaBefore(charts, "2012-07")! - 0.1) < 1e-12);
  assert.ok(Math.abs(sigmaBefore([...charts, { target: "2012-07", points: [{ date: "x", value: 0 }], actual: 5 }], "2012-07")! - 0.1) < 1e-12, "the month itself is not used");
});

test("nearestStrike and updates", () => {
  assert.equal(nearestStrike([0.1, 0.2, 0.3], 0.26), 0.2);
  assert.equal(nearestStrike([0.1, 0.2, 0.3], 0.34), 0.3);
  assert.equal(nearestStrike([0.1, 0.2], 0.2), 0.1, "tie goes to the lower strike");
  assert.equal(nearestStrike([], 0.2), null);
  const u = updates({ target: "2026-10", actual: null, points: [{ date: "2026-10-01", value: 0.25 }, { date: "2026-10-02", value: 0.22 }, { date: "2026-10-05", value: 0.229 }, { date: "2026-10-06", value: 0.269 }] });
  assert.deepEqual(u.map((x) => [x.date, x.direction]), [["2026-10-02", -1], ["2026-10-06", 1]]);
});

const T = Date.parse("2026-10-06T14:30:00Z");
const close = T + 10 * 86_400_000;
const tr = (offset: number, yes: number): Trade => ({ ts: T + offset, yes, count: 5 });

test("scoreUpdate: entry inside six hours, exit inside the horizon and before the close", () => {
  const trades = [tr(-3_600_000, 0.4), tr(60_000, 0.45), tr(3_600_000, 0.47), tr(D_HORIZON_MS, 0.5), tr(D_HORIZON_MS + 1, 0.9)];
  const s = scoreUpdate(trades, T, close, 1);
  assert.ok(s.kind === "scored" && s.entry.yes === 0.45 && s.exit.yes === 0.5);
  if (s.kind === "scored") assert.ok(Math.abs(s.net - (0.05 - fee(0.45) - fee(0.5) - SPREAD_COST)) < 1e-12);
  assert.equal(scoreUpdate([tr(60_000, 0.45)], T, close, 1).kind, "not eligible", "no trade before");
  assert.equal(scoreUpdate([tr(-1, 0.4), tr(D_ENTRY_WINDOW_MS + 1, 0.5)], T, close, 1).kind, "no entry");
  assert.equal(scoreUpdate([tr(-1, 0.4), tr(10, 0.45)], T, close, 1).kind, "no exit");
  assert.equal(scoreUpdate(trades, T, T + 30_000, 1).kind, "no entry", "the market closed first");
  assert.equal(scoreUpdate(trades, close + 1, close, 1).kind, "not eligible", "update after the close");
});

test("heldProfit pays the bought side", () => {
  assert.ok(Math.abs(heldProfit(0.3, 1, true) - (0.7 - fee(0.3) - SPREAD_COST)) < 1e-12);
  assert.ok(Math.abs(heldProfit(0.3, -1, true) - (-0.7 - fee(0.7) - SPREAD_COST)) < 1e-12);
  assert.ok(Math.abs(heldProfit(0.3, -1, false) - (0.3 - fee(0.7) - SPREAD_COST)) < 1e-12);
});

test("Test S: reference, gap, entry and the month's largest gap", () => {
  const strike = (x: number, trades: Trade[], settledYes: boolean) => ({ strike: x, trades, settledYes });
  const a = strike(0.2, [tr(-3_600_000, 0.3), tr(60_000, 0.32)], true);
  const ref = reference(a, T, 0.25, 0.1)!;
  assert.ok(Math.abs(ref.prob - 0.5) < 1e-7 && Math.abs(ref.gap - 0.2) < 1e-7);
  assert.equal(reference(strike(0.2, [tr(-S_MAX_STALE_MS - 1, 0.3)], true), T, 0.25, 0.1), null, "stale");
  assert.equal(reference(strike(0.2, [tr(-1, 0.97)], true), T, 0.25, 0.1), null, "out of range");
  const s = scoreGap(a, T, close, ref);
  assert.ok(s.kind === "scored" && s.direction === 1 && Math.abs(s.profit - (0.68 - fee(0.32) - SPREAD_COST)) < 1e-12);
  const gone = scoreGap(strike(0.2, [tr(-1, 0.3), tr(60_000, 0.47)], true), T, close, ref);
  assert.equal(gone.kind, "no entry", "the gap had closed by the first trade");
  assert.equal(scoreGap(a, T, close, { prob: 0.35, gap: 0.05 }).kind, "no signal");
  const b = strike(0.3, [tr(-1, 0.5), tr(60_000, 0.5)], false); // nowcast 0.25, sigma 0.1: P = 0.159, gap -0.34
  const month = scoreMonth([a, b], T, close, 0.25, 0.1);
  assert.ok(month.kind === "scored" && month.strike === 0.3 && month.direction === -1 && Math.abs(month.profit - (0.5 - fee(0.5) - SPREAD_COST)) < 1e-12);
  assert.equal(scoreMonth([], T, close, 0.25, 0.1).kind, "no signal");
});

test("verdicts", () => {
  assert.equal(verdictD([{ month: "2026-01", drift: 0.1, net: 0.05 }]).result, "not enough data");
  const good = Array.from({ length: 80 }, (_, i) => ({ month: `m${String(i % 20).padStart(2, "0")}`, drift: 0.04, net: 0.01 + (i % 20) * 0.001 }));
  assert.equal(verdictD(good).result, "pass");
  assert.equal(verdictD(good.map((g) => ({ ...g, net: -g.net }))).result, "fail");
  assert.equal(verdictS([0.1, 0.2]).result, "not enough data");
  assert.equal(verdictS(Array.from({ length: 40 }, (_, i) => 0.05 + (i % 4) * 0.02)).result, "pass");
  assert.equal(verdictS(Array.from({ length: 40 }, (_, i) => (i % 2 ? 0.6 : -0.6))).result, "fail");
});
