import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BTC_CASH_TIED_UP,
  COMBINED_CASH_BASE,
  DAYS_PER_YEAR_STAT,
  EFFR_DAY_COUNT,
  ETH_CASH_TIED_UP,
  HOURS_PER_YEAR,
  SEC_PER_DAY,
  SEC_PER_HOUR,
  SEC_PER_MINUTE,
  SEC_PER_WEEK,
  aggregatePortfolioWeeklyReturns,
  applyFundingCorrection,
  computeLegCost,
  computePublishedAlignment,
  computeWeeklyStats,
  evaluateFundingThreshold,
  evaluatePassRule,
  findExecutionFill,
  lookupEffr,
  rebuildHourlySeries,
  simulateCoin,
  type Candle,
  type EffrRecord,
  type PublishedRateRecord,
} from './rules.js';

const BASE_TS = Date.parse('2025-09-24T00:00:00Z') / 1000;
const TEST_START = Date.parse('2025-10-01T00:00:00Z') / 1000;

function makeCandle(start: number, price: number, volume = 1, spread = 0): Candle {
  return {
    start,
    open: price,
    high: price + spread,
    low: price - spread,
    close: price,
    volume,
  };
}

function buildConstantSeries(
  startSec: number,
  endSec: number,
  coinPrice: number,
  futurePrice: number,
  everyMinute = true,
): { future: Map<number, Candle>; coin: Map<number, Candle> } {
  const future = new Map<number, Candle>();
  const coin = new Map<number, Candle>();
  const step = everyMinute ? SEC_PER_MINUTE : 3 * SEC_PER_MINUTE;
  for (let t = startSec; t < endSec; t += step) {
    future.set(t, makeCandle(t, futurePrice, 2));
    coin.set(t, makeCandle(t, coinPrice, 2));
  }
  return { future, coin };
}

describe('rebuildHourlySeries', () => {
  it('skips buckets with a candle on only one side and computes volume-weighted typical price', () => {
    const future = new Map<number, Candle>();
    const coin = new Map<number, Candle>();

    // Populate 5 buckets with both sides, plus 1 bucket with future-only and 1 bucket with coin-only.
    // Bucket 0: coin has two candles with different volumes and typical prices
    coin.set(BASE_TS + 0 * 60, { start: BASE_TS, open: 100, high: 103, low: 97, close: 100, volume: 1 }); // tp=100, vol=1
    coin.set(BASE_TS + 1 * 60, { start: BASE_TS + 60, open: 102, high: 106, low: 100, close: 106, volume: 3 }); // tp=104, vol=3
    // coin VWAP = (100*1 + 104*3)/4 = 103
    future.set(BASE_TS + 2 * 60, { start: BASE_TS + 120, open: 105, high: 108, low: 102, close: 105, volume: 5 }); // tp=105
    // Bucket 0 premium = (105 - 103) / 103 / 24

    // Buckets 1..4: coin=100, future=102 => premium = 0.02 / 24 each
    for (let b = 1; b <= 4; b++) {
      const ts = BASE_TS + b * 3 * 60;
      coin.set(ts, makeCandle(ts, 100, 1));
      future.set(ts, makeCandle(ts, 102, 1));
    }

    // Bucket 5: future ONLY (extreme price 500 should be ignored!)
    future.set(BASE_TS + 5 * 3 * 60, makeCandle(BASE_TS + 5 * 3 * 60, 500, 10));
    // Bucket 6: coin ONLY (should be ignored!)
    coin.set(BASE_TS + 6 * 3 * 60, makeCandle(BASE_TS + 6 * 3 * 60, 10, 10));

    const series = rebuildHourlySeries(future, coin, BASE_TS, BASE_TS + SEC_PER_HOUR);
    assert.equal(series.length, 1);
    assert.equal(series[0].validBuckets, 5);
    assert.equal(series[0].repeated, false);

    const b0Prem = (105 - 103) / 103 / 24;
    const b14Prem = (102 - 100) / 100 / 24;
    const expectedRaw = (b0Prem + 4 * b14Prem) / 5;
    const expectedFunding = 0.75 * expectedRaw + 0.25 * 0;
    assert.ok(Math.abs((series[0].rawPremium ?? 0) - expectedRaw) < 1e-12);
    assert.ok(Math.abs(series[0].funding - expectedFunding) < 1e-12);
  });

  it('repeats previous hour funding when fewer than five valid buckets exist and applies 0.75/0.25 smoothing', () => {
    const future = new Map<number, Candle>();
    const coin = new Map<number, Candle>();

    // Hour 1: 6 valid buckets, premium = 0.024 / 24 = 0.001
    for (let b = 0; b < 6; b++) {
      const ts = BASE_TS + b * 3 * 60;
      coin.set(ts, makeCandle(ts, 100, 1));
      future.set(ts, makeCandle(ts, 102.4, 1));
    }
    // Hour 2: only 4 valid buckets (plus 3 one-sided buckets) => must repeat Hour 1 funding
    for (let b = 0; b < 4; b++) {
      const ts = BASE_TS + SEC_PER_HOUR + b * 3 * 60;
      coin.set(ts, makeCandle(ts, 100, 1));
      future.set(ts, makeCandle(ts, 120, 1));
    }
    for (let b = 4; b < 7; b++) {
      const ts = BASE_TS + SEC_PER_HOUR + b * 3 * 60;
      future.set(ts, makeCandle(ts, 120, 1));
    }
    // Hour 3: 5 valid buckets, premium = 0.048 / 24 = 0.002
    for (let b = 0; b < 5; b++) {
      const ts = BASE_TS + 2 * SEC_PER_HOUR + b * 3 * 60;
      coin.set(ts, makeCandle(ts, 100, 1));
      future.set(ts, makeCandle(ts, 104.8, 1));
    }

    const series = rebuildHourlySeries(future, coin, BASE_TS, BASE_TS + 3 * SEC_PER_HOUR);
    assert.equal(series.length, 3);

    const h1Expected = 0.75 * 0.001 + 0.25 * 0;
    const h2Expected = h1Expected; // repeated
    const h3Expected = 0.75 * 0.002 + 0.25 * h2Expected;

    assert.equal(series[0].repeated, false);
    assert.ok(Math.abs(series[0].funding - h1Expected) < 1e-12);

    assert.equal(series[1].validBuckets, 4);
    assert.equal(series[1].repeated, true);
    assert.equal(series[1].rawPremium, null);
    assert.ok(Math.abs(series[1].funding - h2Expected) < 1e-12);

    assert.equal(series[2].validBuckets, 5);
    assert.equal(series[2].repeated, false);
    assert.ok(Math.abs(series[2].funding - h3Expected) < 1e-12);
  });
});

describe('EFFR lookup and threshold rule', () => {
  it('uses strictly earlier effectiveDate and checks +6pt enter / +1pt exit thresholds', () => {
    const effr: EffrRecord[] = [
      { effectiveDate: '2025-09-29', percentRate: 4.0 },
      { effectiveDate: '2025-09-30', percentRate: 4.25 },
      { effectiveDate: '2025-10-01', percentRate: 3.5 },
    ];
    // For 2025-10-01, strictly earlier date is 2025-09-30 (4.25%), NOT 2025-10-01 (3.5%)
    assert.equal(lookupEffr(effr, '2025-10-01'), 0.0425);
    assert.equal(lookupEffr(effr, '2025-10-02'), 0.035);

    const effrDec = 0.04;
    // Flat: 10.0% >= 4% + 6% => enter; 9.99% => hold
    assert.equal(evaluateFundingThreshold(0.10 / HOURS_PER_YEAR, effrDec, false).action, 'enter');
    assert.equal(evaluateFundingThreshold(0.0999 / HOURS_PER_YEAR, effrDec, false).action, 'hold');
    // Open: 5.0% => hold; 4.99% < 4% + 1% => exit
    assert.equal(evaluateFundingThreshold(0.05 / HOURS_PER_YEAR, effrDec, true).action, 'hold');
    assert.equal(evaluateFundingThreshold(0.0499 / HOURS_PER_YEAR, effrDec, true).action, 'exit');
  });
});

describe('findExecutionFill & daily waiting', () => {
  it('requires a candle on both sides in 00:01..00:30 and waits a day if none exists', () => {
    const testEnd = TEST_START + 2 * SEC_PER_WEEK;
    const effr: EffrRecord[] = [{ effectiveDate: '2025-09-01', percentRate: 4.0 }];

    // Build constant high-funding data: future 100.40 vs coin 100 => premium 0.004/24 => ~146%/yr
    const { future, coin } = buildConstantSeries(BASE_TS, testEnd, 100, 100.4, false);
    // Add minute-level candles for execution windows on Day 0 and Day 1
    // On Day 0 (TEST_START): put ONLY coin candles in 00:01..00:30, and put future candle at 00:00 and 00:31 (outside window!)
    // First remove any 3-min candles in Day 0 00:00..00:35
    for (let m = 0; m <= 35; m++) {
      future.delete(TEST_START + m * 60);
      coin.delete(TEST_START + m * 60);
    }
    future.set(TEST_START + 0 * 60, makeCandle(TEST_START, 100.4, 2)); // 00:00 (too early)
    coin.set(TEST_START + 0 * 60, makeCandle(TEST_START, 100, 2));
    for (let m = 1; m <= 30; m++) {
      coin.set(TEST_START + m * 60, makeCandle(TEST_START + m * 60, 100, 2)); // coin only
    }
    future.set(TEST_START + 31 * 60, makeCandle(TEST_START + 31 * 60, 100.4, 2)); // 00:31 (too late)
    coin.set(TEST_START + 31 * 60, makeCandle(TEST_START + 31 * 60, 100, 2));

    // Verify helper directly
    assert.equal(findExecutionFill(future, coin, TEST_START + 60, TEST_START + 30 * 60), null);

    // On Day 1 (TEST_START + 86400): first dual candle at 00:05 with distinct open price
    const day1 = TEST_START + SEC_PER_DAY;
    for (let m = 0; m <= 30; m++) {
      future.delete(day1 + m * 60);
      coin.delete(day1 + m * 60);
    }
    coin.set(day1 + 1 * 60, makeCandle(day1 + 1 * 60, 100, 2)); // coin only at 00:01
    future.set(day1 + 2 * 60, makeCandle(day1 + 2 * 60, 100.4, 2)); // future only at 00:02
    coin.set(day1 + 5 * 60, { start: day1 + 5 * 60, open: 101, high: 101, low: 101, close: 100, volume: 2 });
    future.set(day1 + 5 * 60, { start: day1 + 5 * 60, open: 101.5, high: 101.5, low: 101.5, close: 100.4, volume: 2 });

    const hourly = rebuildHourlySeries(future, coin, BASE_TS, testEnd);
    const res = simulateCoin({
      hourlySeries: hourly,
      futureCandles: future,
      coinCandles: coin,
      effrRecords: effr,
      testStartSec: TEST_START,
      testEndSec: testEnd,
      cashTiedUp: BTC_CASH_TIED_UP,
      roundTripCostBps: 50,
      mode: 'daily168',
    });

    assert.equal(res.delayedEntrySignals, 1);
    assert.equal(res.trades.length, 1);
    assert.equal(res.trades[0].entryTime, day1 + 5 * 60);
    assert.equal(res.trades[0].entryCoin, 101);
    assert.equal(res.trades[0].entryFuture, 101.5);
  });
});

describe('forced close, funding boundaries, cost split, and weekly accounting', () => {
  it('triggers forced close when future hourly close rises >= 25% above entry, charges costs, and waits until next day', () => {
    const testEnd = TEST_START + 2 * SEC_PER_WEEK;
    const effr: EffrRecord[] = [{ effectiveDate: '2025-09-01', percentRate: 4.0 }];

    // Warm-up + 2 weeks: initially coin=100, future=100.5 (high funding ~182%/yr)
    const { future, coin } = buildConstantSeries(BASE_TS, testEnd, 100, 100.5, false);
    // Ensure 00:01 candles exist on every day
    for (let d = 0; d < 14; d++) {
      const t = TEST_START + d * SEC_PER_DAY + 60;
      coin.set(t, makeCandle(t, 100, 2));
      future.set(t, makeCandle(t, 100.5, 2));
    }

    // On Day 2 (TEST_START + 2*86400), during hour 10:00..10:59 (ending at 11:00 UTC),
    // price jumps to coin=125.5, future=125.625 (exact +25% over entry 100.5!).
    const spikeHourStart = TEST_START + 2 * SEC_PER_DAY + 10 * SEC_PER_HOUR;
    const spikeHourEnd = spikeHourStart + SEC_PER_HOUR;
    // Set last minute of that hour to 125.625 future / 125.5 coin
    future.set(spikeHourEnd - 60, makeCandle(spikeHourEnd - 60, 125.625, 2));
    coin.set(spikeHourEnd - 60, makeCandle(spikeHourEnd - 60, 125.5, 2));
    // Next minute (spikeHourEnd = 11:00 UTC) has both candles at 126.0 future / 125.8 coin
    future.set(spikeHourEnd, makeCandle(spikeHourEnd, 126.0, 2));
    coin.set(spikeHourEnd, makeCandle(spikeHourEnd, 125.8, 2));

    // From spikeHourEnd onward keep prices at 125.5 coin / 126.0 future so no second forced close happens after re-entry
    for (let t = spikeHourEnd + 60; t < testEnd; t += 3 * 60) {
      coin.set(t, makeCandle(t, 125.5, 2));
      future.set(t, makeCandle(t, 126.0, 2));
    }
    for (let d = 3; d < 14; d++) {
      const t = TEST_START + d * SEC_PER_DAY + 60;
      coin.set(t, makeCandle(t, 125.5, 2));
      future.set(t, makeCandle(t, 126.0, 2));
    }

    const hourly = rebuildHourlySeries(future, coin, BASE_TS, testEnd);
    const res = simulateCoin({
      hourlySeries: hourly,
      futureCandles: future,
      coinCandles: coin,
      effrRecords: effr,
      testStartSec: TEST_START,
      testEndSec: testEnd,
      cashTiedUp: BTC_CASH_TIED_UP,
      roundTripCostBps: 50,
      mode: 'daily168',
    });

    assert.equal(res.forcedCloses, 1);
    assert.equal(res.trades.length, 2);

    // Trade 1: entered Day 0 00:01, forced-closed Day 2 11:00
    assert.equal(res.trades[0].entryTime, TEST_START + 60);
    assert.equal(res.trades[0].exitTime, spikeHourEnd);
    assert.equal(res.trades[0].exitReason, 'forced');
    assert.equal(res.trades[0].exitFuture, 126.0);
    assert.equal(res.trades[0].exitCoin, 125.8);
    assert.ok(res.trades[0].exitCost > 0);

    // Trade 2: re-entered on Day 3 00:01 (next UTC day), closed at EOP
    assert.equal(res.trades[1].entryTime, TEST_START + 3 * SEC_PER_DAY + 60);
    assert.equal(res.trades[1].exitTime, testEnd);
    assert.equal(res.trades[1].exitReason, 'eop');
  });

  it('splits costs between entry and exit weeks, counts funding only for hour-ends in (entry, exit], and divides by fixed $30,610 with idle weeks = 0', () => {
    const testEnd = TEST_START + 4 * SEC_PER_WEEK; // 4 weeks
    const effr: EffrRecord[] = [{ effectiveDate: '2025-09-01', percentRate: 3.6 }]; // 3.6%/yr => 0.0001/day on ACT/360

    // Construct 4 weeks:
    // - Warm-up + Week 0: funding low (0%) => Week 0 is completely IDLE!
    // - During Week 0 (starting Day 0 01:00), funding becomes high so at Day 7 00:00 (start of Week 1), 168h mean is high => enters Week 1 Day 0 00:01!
    // - During Week 1, funding stays high; during Week 2, funding drops to 0% so by Day 21 00:00 (start of Week 3), 168h mean is 0% => exits Week 3 Day 0 00:01!
    // - Week 3 after 00:01 is flat.
    const future = new Map<number, Candle>();
    const coin = new Map<number, Candle>();

    for (let t = BASE_TS; t < testEnd; t += SEC_PER_MINUTE) {
      // High funding during last day of Week 0 through end of Week 1, zero before and after:
      // - Days 0..6 (00:00 UTC): 168h mean = 0% => Week 0 is completely idle!
      // - Day 7 (Week 1 start 00:00 UTC): 24/168 * 87.6% = 12.5% >= 9.6% => enters Week 1 Day 0 00:01!
      // - Days 8..20: stays >= 4.6% until Day 21 (Week 3 start 00:00 UTC): 168h mean ~0% < 4.6% => exits Week 3 Day 0 00:01!
      const inHighRegime =
        t >= TEST_START + 6 * SEC_PER_DAY && t < TEST_START + 2 * SEC_PER_WEEK;
      const cPrice = 100;
      const fPrice = inHighRegime ? 100.24 : 100; // 0.0024 / 24 = 0.0001/hr = 87.6%/yr
      coin.set(t, makeCandle(t, cPrice, 1));
      future.set(t, makeCandle(t, fPrice, 1));
    }

    const hourly = rebuildHourlySeries(future, coin, BASE_TS, testEnd);
    const btcRes = simulateCoin({
      hourlySeries: hourly,
      futureCandles: future,
      coinCandles: coin,
      effrRecords: effr,
      testStartSec: TEST_START,
      testEndSec: testEnd,
      cashTiedUp: BTC_CASH_TIED_UP,
      roundTripCostBps: 50,
      mode: 'daily168',
    });

    assert.equal(btcRes.trades.length, 1);
    const tr = btcRes.trades[0];
    // Entered Week 1 Day 0 00:01, exited Week 3 Day 0 00:01
    assert.equal(tr.entryTime, TEST_START + SEC_PER_WEEK + 60);
    assert.equal(tr.exitTime, TEST_START + 3 * SEC_PER_WEEK + 60);
    assert.equal(tr.exitReason, 'signal');

    // Week 0 must be completely idle (0 across every component)
    assert.equal(btcRes.weeks[0].netDollars, 0);
    assert.equal(btcRes.weeks[0].fundingDollars, 0);
    assert.equal(btcRes.weeks[0].costDollars, 0);
    assert.equal(btcRes.weeks[0].effrChargeDollars, 0);

    // Costs split: entry cost in Week 1, zero cost in Week 2, exit cost in Week 3
    const expectedEntryCost = computeLegCost(tr.quantity, tr.entryCoin, tr.entryFuture, 50);
    const expectedExitCost = computeLegCost(tr.quantity, tr.exitCoin, tr.exitFuture, 50);
    assert.ok(Math.abs(btcRes.weeks[1].costDollars - expectedEntryCost) < 1e-9);
    assert.equal(btcRes.weeks[2].costDollars, 0);
    assert.ok(Math.abs(btcRes.weeks[3].costDollars - expectedExitCost) < 1e-9);

    // Funding hours: strictly after Week 1 00:01 => starts at Week 1 01:00; up to Week 3 00:01 => ends at Week 3 00:00 (= Week 2 end!).
    // So Week 1 gets 168 hours, Week 2 gets 168 hours, Week 3 gets 0 funding hours!
    assert.ok(btcRes.weeks[1].fundingDollars > 0);
    assert.equal(btcRes.weeks[3].fundingDollars, 0);
    // Verify exact funding sum matches manual sum over hourEnds in (entryTime, exitTime]
    let manualFunding = 0;
    for (const pt of hourly) {
      if (pt.hourEnd > tr.entryTime && pt.hourEnd <= tr.exitTime) {
        manualFunding += pt.funding * tr.quantity * (pt.coinClose ?? 0);
      }
    }
    assert.ok(Math.abs(tr.fundingDollars - manualFunding) < 1e-9);

    // Verify exact EFFR charge for Week 3 (only 60 seconds open: 00:00..00:01)
    const expectedW3Effr = BTC_CASH_TIED_UP * 0.036 * (60 / (EFFR_DAY_COUNT * SEC_PER_DAY));
    assert.ok(Math.abs(btcRes.weeks[3].effrChargeDollars - expectedW3Effr) < 1e-9);

    // Verify telescoping sum of weekly net dollars equals trade netDollars exactly
    const sumWeeklyNet = btcRes.weeks.reduce((a, b) => a + b.netDollars, 0);
    assert.ok(Math.abs(sumWeeklyNet - tr.netDollars) < 1e-9);

    // Pair with an idle ETH coin (zero funding) and check fixed $30,610 denominator + idle week = 0
    const { future: ethF, coin: ethC } = buildConstantSeries(BASE_TS, testEnd, 100, 100, false);
    const ethHourly = rebuildHourlySeries(ethF, ethC, BASE_TS, testEnd);
    const ethRes = simulateCoin({
      hourlySeries: ethHourly,
      futureCandles: ethF,
      coinCandles: ethC,
      effrRecords: effr,
      testStartSec: TEST_START,
      testEndSec: testEnd,
      cashTiedUp: ETH_CASH_TIED_UP,
      roundTripCostBps: 50,
      mode: 'daily168',
    });
    assert.equal(ethRes.entries, 0);

    const { weeklyReturns } = aggregatePortfolioWeeklyReturns(
      [btcRes.weeks, ethRes.weeks],
      COMBINED_CASH_BASE,
    );
    assert.equal(weeklyReturns.length, 4);
    assert.equal(weeklyReturns[0], 0); // idle week = 0
    assert.ok(Math.abs(weeklyReturns[1] - btcRes.weeks[1].netDollars / 30_610) < 1e-12);

    const stats = computeWeeklyStats(weeklyReturns);
    const expectedMean = weeklyReturns.reduce((a, b) => a + b, 0) / 4;
    assert.ok(Math.abs(stats.weeklyMean - expectedMean) < 1e-12);
    assert.ok(Math.abs(stats.yearlyReturn - expectedMean * (DAYS_PER_YEAR_STAT / 7)) < 1e-12);
  });
});

describe('pass rule, published alignment, and hourly24 variant', () => {
  it('evaluates pass rule gates strictly', () => {
    const goodWeeks = Array.from({ length: 62 }, (_, i) => (i % 2 === 0 ? 0.0015 : 0.001));
    const stats = computeWeeklyStats(goodWeeks);
    assert.equal(evaluatePassRule(stats, 3).passed, true);
    assert.equal(evaluatePassRule(stats, 2).passed, false); // < 3 entries

    // Fails when second half is negative even if overall yearly >= 4% and t >= 2
    const badHalf = [
      ...Array.from({ length: 31 }, () => 0.003),
      ...Array.from({ length: 31 }, () => -0.0001),
    ];
    const badHalfStats = computeWeeklyStats(badHalf);
    assert.equal(badHalfStats.yearlyReturn >= 0.04, true);
    assert.equal(evaluatePassRule(badHalfStats, 5).halvesPass, false);
    assert.equal(evaluatePassRule(badHalfStats, 5).passed, false);
  });

  it('aligns published rates at T, T-1h, and T+1h with deduplication and applies correction', () => {
    const endSec = BASE_TS + 5 * SEC_PER_HOUR;
    const { future, coin } = buildConstantSeries(BASE_TS, endSec, 100, 100.24, false);
    const hourly = rebuildHourlySeries(future, coin, BASE_TS, endSec);
    // Hour ends are BASE_TS + 1h, +2h, +3h, +4h, +5h
    const pub: PublishedRateRecord[] = [
      {
        at: '2025-09-24T03:04:00Z',
        id: 'BIP-20DEC30-CDE',
        fundingRate: hourly[2].funding - 0.00001, // hourEnd = BASE_TS + 3h
        fundingTimeSec: BASE_TS + 3 * SEC_PER_HOUR,
        indexPrice: 100,
        price: 100.24,
        shortMargin: 0.257,
      },
      // Duplicate of same fundingTime should be ignored
      {
        at: '2025-09-24T03:05:00Z',
        id: 'BIP-20DEC30-CDE',
        fundingRate: 999,
        fundingTimeSec: BASE_TS + 3 * SEC_PER_HOUR,
        indexPrice: 100,
        price: 100.24,
        shortMargin: 0.257,
      },
    ];

    const align0 = computePublishedAlignment(hourly, pub, 0);
    const alignPrev = computePublishedAlignment(hourly, pub, -1);
    const alignNext = computePublishedAlignment(hourly, pub, 1);

    assert.equal(align0.matchedHours, 1);
    assert.ok(Math.abs((align0.meanGap ?? 0) - 0.00001) < 1e-12);
    assert.equal(alignPrev.matchedHours, 1);
    assert.equal(alignNext.matchedHours, 1);

    const corrected = applyFundingCorrection(hourly, align0.meanGap ?? 0);
    assert.ok(Math.abs(corrected[2].funding - pub[0].fundingRate) < 1e-12);
  });

  it('hourly24 rule enters on 24h mean >= EFFR+6% and exits after 12 consecutive hours < EFFR+1%', () => {
    const testEnd = TEST_START + 1 * SEC_PER_WEEK;
    const effr: EffrRecord[] = [{ effectiveDate: '2025-09-01', percentRate: 4.0 }];
    const future = new Map<number, Candle>();
    const coin = new Map<number, Candle>();

    // High funding during warm-up and first 12 hours of test, then 0 funding afterwards
    for (let t = BASE_TS; t < testEnd; t += SEC_PER_MINUTE) {
      const high = t < TEST_START + 12 * SEC_PER_HOUR;
      coin.set(t, makeCandle(t, 100, 1));
      future.set(t, makeCandle(t, high ? 100.24 : 100, 1));
    }

    const hourly = rebuildHourlySeries(future, coin, BASE_TS, testEnd);
    const res = simulateCoin({
      hourlySeries: hourly,
      futureCandles: future,
      coinCandles: coin,
      effrRecords: effr,
      testStartSec: TEST_START,
      testEndSec: testEnd,
      cashTiedUp: BTC_CASH_TIED_UP,
      roundTripCostBps: 50,
      mode: 'hourly24',
    });

    assert.equal(res.trades.length, 1);
    assert.equal(res.trades[0].entryTime, TEST_START + 60);
    assert.equal(res.trades[0].exitReason, 'signal');
    // Must stay open at least 24+12 hours before 24h mean stays below 5% for 12 consecutive hours
    assert.ok(res.trades[0].exitTime >= TEST_START + 36 * SEC_PER_HOUR);
    assert.ok(res.trades[0].exitTime < testEnd);
  });
});
