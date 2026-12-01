import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { ET, endOfLocalDay, tzOffsetMs, zonedParts, zonedTimeToUtc } from "./time.js";
import { parseYahooChart, YahooError, type YahooChartResponse } from "./yahoo.js";
import { parseCoinbaseCandles, type CoinbaseCandle } from "./coinbase.js";
import { fredKnownAtRule, fredObservationTs, fredToBars, parseFredCsv } from "./fred.js";
import { deriveFomcTs, deriveReleaseTs, loadMacroEventsCache, MACRO_EVENTS_CACHE, parseRulesDate, parseTickerDate, type KalshiMarketMeta } from "./calendar.js";

const Z = (s: string) => Date.parse(s);
const sec = (s: string) => Z(s) / 1000;

// ---------------- time zone ----------------
test("ET->UTC conversion follows DST (2026: DST starts Mar 8, ends Nov 1)", () => {
  assert.equal(zonedTimeToUtc(ET, 2026, 3, 6, 8, 30), Z("2026-03-06T13:30:00Z")); // EST
  assert.equal(zonedTimeToUtc(ET, 2026, 3, 9, 8, 30), Z("2026-03-09T12:30:00Z")); // EDT
  assert.equal(zonedTimeToUtc(ET, 2026, 10, 30, 8, 30), Z("2026-10-30T12:30:00Z")); // EDT
  assert.equal(zonedTimeToUtc(ET, 2026, 11, 2, 8, 30), Z("2026-11-02T13:30:00Z")); // EST
  assert.equal(zonedTimeToUtc(ET, 2026, 12, 9, 14, 0), Z("2026-12-09T19:00:00Z")); // FOMC in winter
  assert.equal(zonedTimeToUtc(ET, 2026, 3, 8, 0, 0), Z("2026-03-08T05:00:00Z")); // midnight before the 2am jump
  assert.equal(zonedTimeToUtc(ET, 2026, 11, 1, 1, 30), Z("2026-11-01T05:30:00Z")); // ambiguous 01:30 -> earlier (EDT)
  assert.equal(tzOffsetMs(Z("2026-07-01T00:00:00Z"), ET), -4 * 3600_000);
  assert.equal(tzOffsetMs(Z("2026-12-01T00:00:00Z"), ET), -5 * 3600_000);
  const p = zonedParts(Z("2026-03-09T12:30:00Z"), ET);
  assert.deepEqual([p.year, p.month, p.day, p.hour, p.minute, p.weekday], [2026, 3, 9, 8, 30, 1]);
  assert.equal(endOfLocalDay(Z("2026-12-01T14:30:00Z"), ET), Z("2026-12-02T05:00:00Z"));
  assert.equal(endOfLocalDay(Z("2026-07-01T13:30:00Z"), ET), Z("2026-07-02T04:00:00Z"));
});

// ---------------- Yahoo ----------------
function yahooFixture(meta: Record<string, unknown>, ts: number[], close: (number | null)[]): YahooChartResponse {
  return {
    chart: {
      result: [{ meta, timestamp: ts, indicators: { quote: [{ open: close, high: close, low: close, close, volume: close.map((c) => (c == null ? null : 100)) }] } }],
      error: null,
    },
  };
}

test("Yahoo intraday: start->end conversion, session clamp, closing-print/live-point/null/in-progress drops", () => {
  // SPY-like 60m on 2026-12-01 (EST): regular session 14:30Z-21:00Z
  const day = { start: sec("2026-12-01T14:30:00Z"), end: sec("2026-12-01T21:00:00Z") };
  const meta = { symbol: "SPY", exchangeTimezoneName: ET, tradingPeriods: [[day]] };
  const ts = ["14:30", "15:30", "16:30", "17:30", "18:30", "19:30", "20:30", "21:00"].map((h) => sec(`2026-12-01T${h}:00Z`));
  const close = [1, 2, null, 4, 5, 6, 7, 7.5];
  const { bars } = parseYahooChart(yahooFixture(meta, ts, close), "60m", Z("2026-12-02T00:00:00Z"));
  assert.deepEqual(
    bars.map((b) => new Date(b.ts).toISOString().slice(11, 16)),
    ["15:30", "16:30", "18:30", "19:30", "20:30", "21:00"], // null dropped; 20:30 bar clamped to 21:00 close; 21:00 closing print dropped
  );
  assert.equal(bars.at(-1)!.close, 7);
  // in-progress: now = 19:00 -> bars ending after 19:00 dropped
  const early = parseYahooChart(yahooFixture(meta, ts, close), "60m", Z("2026-12-01T19:00:00Z")).bars;
  assert.equal(new Date(early.at(-1)!.ts).toISOString().slice(11, 16), "18:30");
});

test("Yahoo futures: calendar-day periods ending hh:59 do not clip the last bar; off-minute live quote dropped", () => {
  // ZT=F-like: Yahoo periods are ET calendar days 00:00-23:59
  const meta = {
    symbol: "ZT=F",
    exchangeTimezoneName: ET,
    tradingPeriods: [[{ start: sec("2026-11-30T05:00:00Z"), end: sec("2026-12-01T04:59:00Z") }], [{ start: sec("2026-12-01T05:00:00Z"), end: sec("2026-12-02T04:59:00Z") }]],
  };
  const ts = [sec("2026-12-01T04:55:00Z"), sec("2026-12-01T21:55:00Z"), sec("2026-12-01T21:59:59Z")];
  const { bars } = parseYahooChart(yahooFixture(meta, ts, [101.5, 101.7, 101.71875]), "5m", Z("2026-12-02T00:00:00Z"));
  assert.deepEqual(bars.map((b) => b.ts), [Z("2026-12-01T05:00:00Z"), Z("2026-12-01T22:00:00Z")]);
  assert.equal(bars[0].volume, 100);
});

test("Yahoo daily: bar ends at local midnight after the session date; error payload throws", () => {
  const ts = [sec("2026-11-30T14:30:00Z"), sec("2026-12-01T14:30:00Z")];
  const { bars } = parseYahooChart(yahooFixture({ symbol: "SPY", exchangeTimezoneName: ET }, ts, [732.9, 739.0]), "1d", Z("2026-12-01T22:00:00Z"));
  assert.deepEqual(bars.map((b) => b.ts), [Z("2026-12-01T05:00:00Z")]); // today's bar (ends 12-02 05:00Z) still in progress
  const crypto = parseYahooChart(yahooFixture({ symbol: "BTC-USD", exchangeTimezoneName: "UTC" }, [sec("2026-11-30T00:00:00Z")], [60000]), "1d", Z("2026-12-02T00:00:00Z"));
  assert.equal(crypto.bars[0].ts, Z("2026-12-01T00:00:00Z"));
  assert.throws(() => parseYahooChart({ chart: { result: null, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } }, "5m"), YahooError);
});

// ---------------- Coinbase ----------------
test("Coinbase: newest-first rows -> ascending, deduped bars with ts = start + granularity; in-progress dropped", () => {
  const t0 = sec("2026-12-01T22:00:00Z");
  const rows: CoinbaseCandle[] = [
    [t0 + 180, 60100, 60200, 60150, 60180, 1.5], // in progress at now = t0+200s
    [t0 + 120, 60000, 60100, 60050, 60090, 2],
    [t0 + 60, 59900, 60050, 59950, 60050, 3],
    [t0, 59800, 59950, 59850, 59950, 4],
    [t0 + 60, 59900, 60050, 59950, 60050, 3], // duplicate from an overlapping page
  ];
  const bars = parseCoinbaseCandles(rows, 60, (t0 + 200) * 1000);
  assert.deepEqual(bars.map((b) => b.ts), [(t0 + 60) * 1000, (t0 + 120) * 1000, (t0 + 180) * 1000]);
  assert.deepEqual(bars[0], { ts: (t0 + 60) * 1000, open: 59850, high: 59950, low: 59800, close: 59950, volume: 4 });
});

// ---------------- FRED ----------------
test("FRED CSV parsing and known-at conventions", () => {
  const csv = "observation_date,DGS2\n2026-11-26,.\n2026-11-27,4.69\n2026-11-30,4.74\n";
  const obs = parseFredCsv(csv);
  assert.deepEqual(obs, [
    { date: "2026-11-27", value: 4.69 },
    { date: "2026-11-30", value: 4.74 },
  ]);
  assert.deepEqual(parseFredCsv("DATE,DFF\r\n2026-01-02,3.64\r\n"), [{ date: "2026-01-02", value: 3.64 }]);
  assert.throws(() => parseFredCsv("<html>"));
  assert.equal(fredKnownAtRule("DGS2"), "treasury_close");
  assert.equal(fredKnownAtRule("T10Y2Y"), "treasury_close");
  assert.equal(fredKnownAtRule("DFF"), "nyfed_next_business_day");
  // DGS2: 17:00 ET on D (DST-aware)
  assert.equal(fredObservationTs("2026-07-15", "treasury_close"), Z("2026-07-15T21:00:00Z"));
  assert.equal(fredObservationTs("2026-11-30", "treasury_close"), Z("2026-11-30T22:00:00Z"));
  // DFF: Friday's (and the weekend's carried-forward) value known Monday 09:00 ET
  assert.equal(fredObservationTs("2026-11-27", "nyfed_next_business_day"), Z("2026-11-30T14:00:00Z"));
  const dff = fredToBars(
    [
      { date: "2026-11-27", value: 3.88 },
      { date: "2026-11-28", value: 3.88 },
      { date: "2026-11-29", value: 3.88 },
      { date: "2026-11-30", value: 3.89 },
    ],
    "nyfed_next_business_day",
  );
  assert.deepEqual(dff, [
    { ts: Z("2026-11-30T14:00:00Z"), close: 3.88 },
    { ts: Z("2026-12-01T14:00:00Z"), close: 3.89 },
  ]);
});

// ---------------- Calendar derivation (fixtures shaped like real Kalshi market metadata) ----------------
const mkt = (o: Partial<KalshiMarketMeta>): KalshiMarketMeta => ({ ticker: "X", event_ticker: "X", ...o });

test("calendar: ticker / rules date parsing", () => {
  assert.deepEqual(parseTickerDate("KXCPI-25AUG"), { year: 2025, month: 8, day: undefined });
  assert.deepEqual(parseTickerDate("KXGDP-26OCT30"), { year: 2026, month: 10, day: 30 });
  assert.equal(parseTickerDate("KXFOO"), undefined);
  assert.deepEqual(parseRulesDate("The market will always close at 8:29 AM ET on the scheduled day of the data release (December 10, 2026)."), { year: 2026, month: 12, day: 10 });
});

test("calendar: scheduled pre-release close -> 08:30 ET (EST and EDT), PCE 08:25 close, claims 08:30:00 close", () => {
  const cpiOct = deriveReleaseTs(mkt({ close_time: "2026-11-10T13:29:00Z", settlement_ts: "2026-11-10T13:39:31.22307Z", occurrence_datetime: "2026-11-10T13:30:00Z" }), "KXCPI-26OCT");
  assert.ok(cpiOct.ok && cpiOct.ts === Z("2026-11-10T13:30:00Z") && !cpiOct.inferred && cpiOct.basis === "scheduled_close");
  const cpiSep = deriveReleaseTs(mkt({ close_time: "2026-10-14T12:29:00Z", settlement_ts: "2026-10-14T13:10:04Z", occurrence_datetime: "2026-10-14T12:51:45Z" }), "KXCPI-26SEP");
  assert.ok(cpiSep.ok && cpiSep.ts === Z("2026-10-14T12:30:00Z") && !cpiSep.inferred);
  const pce = deriveReleaseTs(mkt({ close_time: "2026-12-23T13:25:00Z" }), "KXPCECORE-26NOV");
  assert.ok(pce.ok && pce.ts === Z("2026-12-23T13:30:00Z") && !pce.inferred);
  const claims = deriveReleaseTs(mkt({ close_time: "2025-06-12T12:30:00Z", settlement_ts: "2025-06-12T14:00:00Z" }), "KXJOBLESSCLAIMS-25JUN12", { promptSettlement: false });
  assert.ok(claims.ok && claims.ts === Z("2025-06-12T12:30:00Z") && !claims.inferred);
});

test("calendar: delayed release inferred from settlement day; cancelled release skipped; early settlement; claims lag", () => {
  // KXCPI-25SEP: scheduled 2025-10-15 (shutdown), settled 2025-10-24 09:20 ET
  const delayed = deriveReleaseTs(
    mkt({ close_time: "2025-10-15T12:29:00Z", settlement_ts: "2025-10-24T13:20:42.226152Z", rules_secondary: "The market will always close on 8:29 AM on the scheduled day of the data release (October 15, 2025)." }),
    "KXCPI-25SEP",
  );
  assert.ok(delayed.ok && delayed.ts === Z("2025-10-24T12:30:00Z") && delayed.inferred && delayed.basis === "delayed_settlement_day");
  assert.equal(delayed.ok && delayed.scheduledTs, Z("2025-10-15T12:30:00Z"));
  // KXCPI-25OCT: settled 21:06 ET days later -> not inferable
  const cancelled = deriveReleaseTs(mkt({ close_time: "2025-11-13T13:29:00Z", settlement_ts: "2025-11-22T02:06:08.883617Z" }), "KXCPI-25OCT");
  assert.equal(cancelled.ok, false);
  // KXGDP-26OCT30: manual close 11:13 ET the day before; settled 11:18 ET
  const early = deriveReleaseTs(
    mkt({ close_time: "2026-10-29T15:13:19Z", settlement_ts: "2026-10-29T15:18:23.556691Z", expected_expiration_time: "2026-10-30T14:00:00Z", rules_secondary: "The market will close at 8:29 AM on the day of the expected release of the data." }),
    "KXGDP-26OCT30",
  );
  assert.ok(early.ok && early.ts === Z("2026-10-29T12:30:00Z") && early.inferred && early.basis === "early_settlement_day");
  // Same-day late settlement (prompt series) stays consistent
  const lateSameDay = deriveReleaseTs(mkt({ close_time: "2025-03-28T12:25:00Z", settlement_ts: "2025-03-29T02:32:00Z" }), "KXPCECORE-25FEB");
  assert.ok(lateSameDay.ok && lateSameDay.ts === Z("2025-03-28T12:30:00Z") && !lateSameDay.inferred);
  // Claims settled 4 days late: scheduled time kept, flagged
  const claims = deriveReleaseTs(mkt({ close_time: "2025-07-03T12:30:00Z", settlement_ts: "2025-07-07T14:46:00Z" }), "KXJOBLESSCLAIMS-25JUL03", { promptSettlement: false });
  assert.ok(claims.ok && claims.ts === Z("2025-07-03T12:30:00Z") && claims.inferred);
});

test("calendar: FOMC statement time from strike_date (14:00 ET)", () => {
  const winter = deriveFomcTs({ event_ticker: "KXFEDDECISION-26DEC", series_ticker: "KXFEDDECISION", strike_date: "2026-12-09T19:00:00Z" });
  assert.ok(winter.ok && winter.ts === Z("2026-12-09T19:00:00Z") && !winter.inferred);
  const summer = deriveFomcTs({ event_ticker: "KXFEDDECISION-26JUL", series_ticker: "KXFEDDECISION", strike_date: "2026-07-29T18:00:00Z" });
  assert.ok(summer.ok && !summer.inferred);
  const odd = deriveFomcTs({ event_ticker: "X", series_ticker: "X", strike_date: "2026-07-29T19:00:00Z" }); // 15:00 EDT
  assert.ok(odd.ok && odd.inferred);
});

// ---------------- Calendar cache plausibility (data/macro-events.json, built by getMacroEvents) ----------------
test("calendar cache: release times are 08:30 ET (12:30Z/13:30Z per DST) and FOMC 14:00 ET (18:00Z/19:00Z)", (t) => {
  if (!existsSync(MACRO_EVENTS_CACHE)) return t.skip("data/macro-events.json not built yet (run getMacroEvents)");
  const cache = loadMacroEventsCache();
  assert.ok(cache && cache.events.length > 0);
  for (const e of cache.events) {
    const hm = e.tsIso.slice(11, 16);
    const dst = tzOffsetMs(e.ts, ET) === -4 * 3600_000;
    if (e.type === "FOMC") assert.equal(hm, dst ? "18:00" : "19:00", `${e.kalshiEventTicker} ${e.tsIso}`);
    else assert.equal(hm, dst ? "12:30" : "13:30", `${e.kalshiEventTicker} ${e.tsIso}`);
    if (e.inferred) assert.ok(e.inferenceNote && e.inferenceNote.length > 0, `${e.kalshiEventTicker} inferred without note`);
  }
  const cpi = cache.events.filter((e) => e.type === "CPI");
  assert.ok(cpi.length > 0 && cpi.every((e) => ["12:30", "13:30"].includes(e.tsIso.slice(11, 16))));
});
