import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildMinuteSeries,
  computeClusteredSummary,
  computeTradeOutcome,
  CUT1_BAND_65_84_CONFIG,
  CUT2_SAME_MINUTE_CLOSE_CONFIG,
  CUT3_HIGH_VOL_UP_CONFIG,
  CUT5_BEFORE_START_CONFIG,
  evaluateTestFVerdict,
  findFirstEntry,
  isSignalMinute,
  newYorkLocalToUtcSec,
  parseEventTicker,
  parseRulesPrimaryStartTime,
  PRIMARY_CONFIG,
  resolveScheduledStart,
  takerFeePerContract,
  type CompactCandle,
  type EntryObservation,
} from "./rules.js";

describe("Test F rules: ticker, rules_primary, and New York timezone conversion", () => {
  it("parses ticker and converts EST (after 2026-11-01 06:00 UTC) to UTC", () => {
    const res = resolveScheduledStart(
      "KXDOTA2MAP-26DEC020930FRO1WIN-1",
      "If 1win wins map 1 in the DreamLeague 2026: Froglings vs. 1win Dota 2 match originally scheduled for Dec 2, 2026 at 9:30 AM EST, then the market resolves to Yes.",
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.series, "KXDOTA2MAP");
    assert.equal(res.match, "KXDOTA2MAP-26DEC020930FRO1WIN");
    assert.equal(res.mapNumber, 1);
    assert.equal(res.tz, "EST");
    // 2026-12-02 09:30 EST = 14:30 UTC
    assert.equal(res.scheduledStartUtc, Date.parse("2026-12-02T14:30:00Z") / 1000);
  });

  it("converts EDT (before 2026-11-01 06:00 UTC) and handles Nov 1 DST transition cleanly", () => {
    // 2026-10-31 23:30 EDT = 2026-11-01 03:30 UTC
    const oct = resolveScheduledStart(
      "KXCS2MAP-26OCT312330TEAMATEAMB-1",
      "If Team A wins map 1 originally scheduled for Oct 31, 2026 at 11:30 PM EDT, then the market resolves to Yes.",
    );
    assert.equal(oct.ok, true);
    if (oct.ok) {
      assert.equal(oct.scheduledStartUtc, Date.parse("2026-11-01T03:30:00Z") / 1000);
    }

    // 2026-11-01 00:30 EDT = 2026-11-01 04:30 UTC (unambiguously EDT)
    assert.equal(
      newYorkLocalToUtcSec({ year: 2026, month: 11, day: 1, hour: 0, minute: 30 }, "EDT"),
      Date.parse("2026-11-01T04:30:00Z") / 1000,
    );

    // Fall-back fold hour 2026-11-01 01:30: EDT -> 05:30 UTC, EST -> 06:30 UTC, omitted -> null
    assert.equal(
      newYorkLocalToUtcSec({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, "EDT"),
      Date.parse("2026-11-01T05:30:00Z") / 1000,
    );
    assert.equal(
      newYorkLocalToUtcSec({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, "EST"),
      Date.parse("2026-11-01T06:30:00Z") / 1000,
    );
    assert.equal(
      newYorkLocalToUtcSec({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }),
      null,
    );

    // 2026-11-01 02:00 EST = 2026-11-01 07:00 UTC (unambiguously EST)
    assert.equal(
      newYorkLocalToUtcSec({ year: 2026, month: 11, day: 1, hour: 2, minute: 0 }, "EST"),
      Date.parse("2026-11-01T07:00:00Z") / 1000,
    );
    // Reject EST when NY is actually EDT
    assert.equal(
      newYorkLocalToUtcSec({ year: 2026, month: 10, day: 15, hour: 12, minute: 0 }, "EST"),
      null,
    );
  });

  it("handles 12:00 AM and 12:00 PM in rules_primary and rejects disagreements", () => {
    const midnight = parseRulesPrimaryStartTime("... originally scheduled for Nov 5, 2026 at 12:00 AM EST.");
    assert.deepEqual(midnight?.localTime, { year: 2026, month: 11, day: 5, hour: 0, minute: 0 });
    const noon = parseRulesPrimaryStartTime("... originally scheduled for Nov 5, 2026 at 12:00 PM EST.");
    assert.deepEqual(noon?.localTime, { year: 2026, month: 11, day: 5, hour: 12, minute: 0 });

    const mismatch = resolveScheduledStart(
      "KXCS2MAP-26NOV051200TEAMATEAMB-2",
      "originally scheduled for Nov 5, 2026 at 1:00 PM EST",
    );
    assert.equal(mismatch.ok, false);
    if (!mismatch.ok) assert.equal(mismatch.reason, "disagree_local_time");

    assert.equal(parseEventTicker("KXCS2MAP-BADTICKER"), null);
  });
});

describe("Test F rules: carry-forward minute series", () => {
  it("carries forward closing bid and ask across a gap and uses carried ask as askHigh", () => {
    const t0 = 1_796_000_040; // exact multiple of 60
    const raw: CompactCandle[] = [
      [t0, 0.85, 0.88, 0.90, 120, 0.86, 0.88],
      // Gap at t0+60 and t0+120
      [t0 + 180, 0.87, 0.91, 0.93, 50, 0.89, 0.91],
    ];
    // Close time is t0 + 255 => last complete minute ends at t0 + 240 (1 carried trailing minute)
    const bars = buildMinuteSeries(raw, t0 + 255);
    assert.equal(bars.length, 5);
    assert.deepEqual(
      bars.map((b) => b.endTs),
      [t0, t0 + 60, t0 + 120, t0 + 180, t0 + 240],
    );

    // Gap minute 1: carried from t0 (bidClose=0.85, askClose=0.88, askHigh=0.88, vol=0)
    assert.equal(bars[1].carried, true);
    assert.equal(bars[1].bidClose, 0.85);
    assert.equal(bars[1].askClose, 0.88);
    assert.equal(bars[1].askHigh, 0.88);
    assert.equal(bars[1].volume, 0);
    assert.equal(bars[1].priceOpen, null);
    assert.equal(bars[1].priceClose, null);

    // Gap minute 2: same carried values
    assert.equal(bars[2].carried, true);
    assert.equal(bars[2].askHigh, 0.88);

    // Present minute t0+180
    assert.equal(bars[3].carried, false);
    assert.equal(bars[3].askHigh, 0.93);
    assert.equal(bars[3].volume, 50);

    // Trailing carried minute before close (t0+240)
    assert.equal(bars[4].carried, true);
    assert.equal(bars[4].bidClose, 0.87);
    assert.equal(bars[4].askClose, 0.91);
    assert.equal(bars[4].askHigh, 0.91);
  });

  it("excludes any raw candle ending after closeTsSec", () => {
    const t0 = 1_796_000_040;
    const raw: CompactCandle[] = [
      [t0, 0.88, 0.90, 0.91, 10, 0.89, 0.90],
      [t0 + 60, 0.90, 0.92, 0.94, 10, 0.91, 0.92],
    ];
    // Market closed at t0 + 15 => t0 + 60 ends after close and must be dropped
    const bars = buildMinuteSeries(raw, t0 + 15);
    assert.equal(bars.length, 1);
    assert.equal(bars[0].endTs, t0);
  });
});

describe("Test F rules: signal, entry at askHigh of t+1, 0.96 cap, and close boundary", () => {
  const start = 1_796_000_040; // scheduledStartUtc

  it("handles floating-point exact 5-cent spread (0.90 - 0.85) and enters at highest ask of t+1", () => {
    // Minute covering [start, start+60] has endTs = start + 60
    const raw: CompactCandle[] = [
      // Before scheduled start: [start-60, start] -> ignored in primary
      [start, 0.86, 0.90, 0.91, 100, 0.88, 0.90],
      // First minute at/after scheduled start: 0.90 - 0.85 = 0.05 (exact 5c spread!) -> signal
      [start + 60, 0.85, 0.90, 0.90, 10, 0.89, 0.90],
      // Minute t+1: askClose is 0.91, askHigh is 0.95 -> entry MUST be at 0.95 (askHigh)
      [start + 120, 0.88, 0.91, 0.95, 20, 0.90, 0.91],
    ];
    const bars = buildMinuteSeries(raw, start + 120);
    assert.equal(isSignalMinute(bars[0], start, PRIMARY_CONFIG), false);
    assert.equal(isSignalMinute(bars[1], start, PRIMARY_CONFIG), true);

    const entry = findFirstEntry(bars, start, PRIMARY_CONFIG);
    assert.ok(entry);
    assert.equal(entry.signalBar.endTs, start + 60);
    assert.equal(entry.entryBar.endTs, start + 120);
    assert.equal(entry.entryPrice, 0.95);
    assert.equal(entry.skippedSignalsAboveCap, 0);
  });

  it("skips a signal when t+1 askHigh > 0.96 and uses a later signal", () => {
    const raw: CompactCandle[] = [
      // Signal 1 at start+60
      [start + 60, 0.90, 0.93, 0.94, 50, 0.91, 0.93],
      // t+1 has askHigh = 0.97 (> 0.96 cap!) and askClose = 0.95 (outside 0.85..0.94 so not itself a signal)
      [start + 120, 0.93, 0.95, 0.97, 80, 0.94, 0.95],
      // Pullback to Signal 2 at start+180
      [start + 180, 0.88, 0.91, 0.92, 40, 0.90, 0.91],
      // t+1 has askHigh = 0.94 (<= 0.96) -> entry here!
      [start + 240, 0.90, 0.92, 0.94, 30, 0.91, 0.92],
    ];
    const bars = buildMinuteSeries(raw, start + 240);
    const entry = findFirstEntry(bars, start, PRIMARY_CONFIG);
    assert.ok(entry);
    assert.equal(entry.signalBar.endTs, start + 180);
    assert.equal(entry.entryBar.endTs, start + 240);
    assert.equal(entry.entryPrice, 0.94);
    assert.equal(entry.skippedSignalsAboveCap, 1);
  });

  it("produces no entry when signal occurs on the final minute before close (no minute t+1)", () => {
    const raw: CompactCandle[] = [
      [start + 60, 0.60, 0.65, 0.66, 10, 0.62, 0.65],
      [start + 120, 0.88, 0.91, 0.91, 20, 0.89, 0.91], // signal on last minute before close
    ];
    // Close at start + 140 -> last complete minute is start + 120 -> no t+1
    const bars = buildMinuteSeries(raw, start + 140);
    const entry = findFirstEntry(bars, start, PRIMARY_CONFIG);
    assert.equal(entry, null);
  });

  it("enters on carried-forward minute t+1 when quote did not change after signal", () => {
    const raw: CompactCandle[] = [
      [start + 60, 0.87, 0.90, 0.92, 10, 0.89, 0.90],
      // start + 120 is missing, market closes at start + 180
    ];
    const bars = buildMinuteSeries(raw, start + 180);
    const entry = findFirstEntry(bars, start, PRIMARY_CONFIG);
    assert.ok(entry);
    assert.equal(entry.entryBar.carried, true);
    assert.equal(entry.entryBar.endTs, start + 120);
    assert.equal(entry.entryPrice, 0.90);
  });

  it("supports secondary cuts (Cut 1, Cut 2, Cut 3, Cut 5)", () => {
    const raw: CompactCandle[] = [
      // Pre-start signal (Cut 5)
      [start - 60, 0.86, 0.89, 0.90, 20, 0.87, 0.89],
      [start, 0.87, 0.90, 0.91, 20, 0.88, 0.90],
      // Cut 1 band 0.65..0.84
      [start + 60, 0.72, 0.76, 0.78, 100, 0.74, 0.76],
      [start + 120, 0.75, 0.80, 0.83, 100, 0.77, 0.80],
      // Primary signal with low volume (not Cut 3)
      [start + 180, 0.86, 0.89, 0.90, 100, 0.87, 0.89],
      // Next minute has volume >= 500 AND priceClose > priceOpen (Cut 3 signal!)
      [start + 240, 0.88, 0.91, 0.93, 600, 0.89, 0.91],
      [start + 300, 0.90, 0.92, 0.94, 50, 0.91, 0.92],
    ];
    const bars = buildMinuteSeries(raw, start + 300);

    const c1 = findFirstEntry(bars, start, CUT1_BAND_65_84_CONFIG);
    assert.equal(c1?.entryPrice, 0.83);

    const c2 = findFirstEntry(bars, start, CUT2_SAME_MINUTE_CLOSE_CONFIG);
    assert.equal(c2?.signalBar.endTs, start + 180);
    assert.equal(c2?.entryBar.endTs, start + 180);
    assert.equal(c2?.entryPrice, 0.89);

    const c3 = findFirstEntry(bars, start, CUT3_HIGH_VOL_UP_CONFIG);
    assert.equal(c3?.signalBar.endTs, start + 240);
    assert.equal(c3?.entryBar.endTs, start + 300);
    assert.equal(c3?.entryPrice, 0.94);

    const c5 = findFirstEntry(bars, start, CUT5_BEFORE_START_CONFIG);
    assert.equal(c5?.signalBar.endTs, start - 60);
    assert.equal(c5?.entryBar.endTs, start);
    assert.equal(c5?.entryPrice, 0.91);
  });
});

describe("Test F rules: fee rounding and trade outcome", () => {
  it("rounds taker fee up to the cent on a 100-contract order without float overshoot", () => {
    // p = 0.90: 100 * 0.07 * 0.90 * 0.10 = $0.6300 exact -> $0.63 -> $0.0063/contract
    assert.equal(takerFeePerContract(0.90), 0.0063);
    // p = 0.85: 100 * 0.07 * 0.85 * 0.15 = $0.8925 -> ceil to $0.90 -> $0.0090/contract
    assert.equal(takerFeePerContract(0.85), 0.0090);
    // p = 0.86: 100 * 0.07 * 0.86 * 0.14 = $0.8428 -> ceil to $0.85 -> $0.0085/contract
    assert.equal(takerFeePerContract(0.86), 0.0085);
    // p = 0.95: 100 * 0.07 * 0.95 * 0.05 = $0.3325 -> ceil to $0.34 -> $0.0034/contract
    assert.equal(takerFeePerContract(0.95), 0.0034);
    // p = 0.96: 100 * 0.07 * 0.96 * 0.04 = $0.2688 -> ceil to $0.27 -> $0.0027/contract
    assert.equal(takerFeePerContract(0.96), 0.0027);
    // p = 0.50: 100 * 0.07 * 0.50 * 0.50 = $1.7500 exact -> $1.75 -> $0.0175/contract
    assert.equal(takerFeePerContract(0.50), 0.0175);
  });

  it("computes win and loss per-contract results accurately", () => {
    const win = computeTradeOutcome(0.90, "yes");
    assert.ok(Math.abs(win.netResult - (1 - 0.90 - 0.0063)) < 1e-12);
    const loss = computeTradeOutcome(0.90, "no");
    assert.ok(Math.abs(loss.netResult - (0 - 0.90 - 0.0063)) < 1e-12);
  });
});

describe("Test F rules: match-clustered t-statistic and pass rule", () => {
  it("matches standard sample SE when each cluster has one entry and inflates SE under within-match correlation", () => {
    const unclustered: EntryObservation[] = [
      { cluster: "M1", netResult: 0.08, entryPrice: 0.90, fee: 0.0063, won: true },
      { cluster: "M2", netResult: 0.08, entryPrice: 0.90, fee: 0.0063, won: true },
      { cluster: "M3", netResult: -0.90, entryPrice: 0.90, fee: 0.0063, won: false },
      { cluster: "M4", netResult: 0.08, entryPrice: 0.90, fee: 0.0063, won: true },
    ];
    const s1 = computeClusteredSummary(unclustered);
    // Manual sample mean & SE for [0.08, 0.08, -0.90, 0.08]
    const vals = [0.08, 0.08, -0.90, 0.08];
    const mean = vals.reduce((a, b) => a + b, 0) / 4;
    const varSample = vals.reduce((a, v) => a + (v - mean) ** 2, 0) / 3;
    const se = Math.sqrt(varSample / 4);
    assert.ok(Math.abs(s1.meanResultDollars - mean) < 1e-12);
    assert.ok(Math.abs(s1.clusterSeDollars - se) < 1e-12);
    assert.ok(Math.abs(s1.tStat - mean / se) < 1e-12);

    // Now duplicate every observation inside the SAME match (perfect within-match correlation):
    // 8 observations across 4 matches -> clustered SE must equal the 4-match SE (not shrink by sqrt(2))
    const clustered: EntryObservation[] = [...unclustered, ...unclustered];
    const s2 = computeClusteredSummary(clustered);
    assert.equal(s2.entries, 8);
    assert.equal(s2.matches, 4);
    assert.ok(Math.abs(s2.clusterSeDollars - s1.clusterSeDollars) < 1e-12);
    assert.ok(Math.abs(s2.tStat - s1.tStat) < 1e-12);
  });

  it("evaluates all five pass criteria strictly", () => {
    const makeSummary = (entries: number, matches: number, meanCents: number, tStat: number) => ({
      entries,
      matches,
      wins: entries,
      winRate: 1,
      meanEntryPrice: 0.9,
      meanFee: 0.0063,
      meanResultDollars: meanCents / 100,
      meanResultCents: meanCents,
      clusterSeDollars: meanCents / 100 / tStat,
      clusterSeCents: meanCents / tStat,
      tStat,
      totalNetDollars: (entries * meanCents) / 100,
      positiveMatches: matches,
    });

    const pass = evaluateTestFVerdict(makeSummary(300, 120, 1.0, 2.5), {
      KXCS2MAP: makeSummary(150, 60, 1.2, 2.0),
      KXDOTA2MAP: makeSummary(150, 60, 0.8, 1.5),
    });
    assert.equal(pass.verdict, "PASS");

    const failOneSeries = evaluateTestFVerdict(makeSummary(400, 200, 1.5, 3.0), {
      KXCS2MAP: makeSummary(200, 100, 3.2, 4.0),
      KXDOTA2MAP: makeSummary(200, 100, -0.2, -0.3),
    });
    assert.equal(failOneSeries.verdict, "FAIL");
    assert.equal(failOneSeries.checks.bothSeriesPositive, false);
  });
});
