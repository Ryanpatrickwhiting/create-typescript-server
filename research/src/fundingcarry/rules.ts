/**
 * Pure domain functions for Test C: Coinbase US perpetual-style futures funding carry.
 *
 * Implements the pre-declared rules in research/reports/predeclared-2026-12-08-makers.md
 * (section "Test C: collecting funding on Coinbase's US perpetual-style futures").
 */

export const SEC_PER_MINUTE = 60;
export const SEC_PER_HOUR = 3600;
export const SEC_PER_DAY = 86_400;
export const SEC_PER_WEEK = 7 * SEC_PER_DAY;
export const HOURS_PER_YEAR = 8760;
export const DAYS_PER_YEAR_STAT = 365.25;
/** US federal funds money-market day-count basis (ACT/360; also the conservative reading). */
export const EFFR_DAY_COUNT = 360;

export const POSITION_NOTIONAL_USD = 10_000;
export const BTC_MARGIN_RATE = 0.257;
export const ETH_MARGIN_RATE = 0.304;
export const MARGIN_RESERVE_RATE = 0.25;
export const BTC_CASH_TIED_UP = POSITION_NOTIONAL_USD * (1 + BTC_MARGIN_RATE + MARGIN_RESERVE_RATE); // $15,070
export const ETH_CASH_TIED_UP = POSITION_NOTIONAL_USD * (1 + ETH_MARGIN_RATE + MARGIN_RESERVE_RATE); // $15,540
export const COMBINED_CASH_BASE = BTC_CASH_TIED_UP + ETH_CASH_TIED_UP; // $30,610

export const DEFAULT_ENTRY_SPREAD_OVER_EFFR = 0.06; // +6 percentage points
export const DEFAULT_EXIT_SPREAD_OVER_EFFR = 0.01; // +1 percentage point
export const FORCED_CLOSE_RISE_THRESHOLD = 0.25; // +25% above entry future price
export const MIN_BUCKETS_PER_HOUR = 5;
export const SMOOTH_CURRENT_WEIGHT = 0.75;
export const SMOOTH_PREV_WEIGHT = 0.25;

export interface Candle {
  start: number; // unix seconds (start of 1-minute bucket)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface HourlyPoint {
  hourEnd: number; // unix seconds; covers minutes [hourEnd - 3600, hourEnd - 60]
  funding: number; // smoothed hourly funding rate (decimal per hour)
  rawPremium: number | null; // unsmoothed hourly mean bucket premium, null if < 5 buckets
  validBuckets: number; // count of 3-minute buckets with both legs present (0..20)
  repeated: boolean; // true if validBuckets < 5 so funding repeated prevFunding
  futureClose: number | null; // last future close in the hour (carried forward if hour empty)
  coinClose: number | null; // last coin close in the hour (carried forward if hour empty)
  futureMinutes: number; // number of 1m candles present in this hour for future
  coinMinutes: number; // number of 1m candles present in this hour for coin
}

export interface EffrRecord {
  effectiveDate: string; // YYYY-MM-DD
  percentRate: number; // e.g. 3.89 means 3.89%/yr
}

export interface ExecutionFill {
  time: number; // unix seconds (start of the 1-minute candle)
  futurePrice: number;
  coinPrice: number;
}

export interface TradeSignalSnapshot {
  decisionTime: number; // unix seconds
  windowMeanHourly: number;
  annualizedFunding: number; // decimal per year
  effr: number; // decimal per year
}

export interface TradeRecord {
  entryTime: number;
  entryCoin: number;
  entryFuture: number;
  quantity: number;
  exitTime: number;
  exitCoin: number;
  exitFuture: number;
  exitReason: 'signal' | 'forced' | 'eop';
  entryCost: number;
  exitCost: number;
  fundingDollars: number;
  pricePnlDollars: number;
  effrChargeDollars: number;
  netDollars: number;
  maxHourlyCloseRiseRatio: number; // max(futureHourlyClose / entryFuture - 1) while open
  entrySignal: TradeSignalSnapshot | null;
  exitSignal: TradeSignalSnapshot | null;
}

export interface WeeklyCoinResult {
  weekIndex: number;
  weekStart: number;
  weekEnd: number;
  fundingDollars: number;
  pricePnlDollars: number;
  costDollars: number;
  effrChargeDollars: number;
  netDollars: number;
  openSeconds: number;
}

export interface CoinSimulationResult {
  trades: TradeRecord[];
  weeks: WeeklyCoinResult[];
  entries: number;
  roundTrips: number;
  forcedCloses: number;
  delayedEntrySignals: number;
  delayedExitSignals: number;
  shareTimeOpen: number;
  maxPriceRiseWhileShort: number; // largest future hourly close rise above entry price
  totals: {
    fundingDollars: number;
    pricePnlDollars: number;
    costDollars: number;
    effrChargeDollars: number;
    netDollars: number;
  };
}

export interface WeeklyStats {
  weeks: number;
  weeklyMean: number;
  weeklySd: number;
  yearlyReturn: number; // decimal per year (e.g. 0.04 = +4.0 pts)
  tStat: number;
  firstHalfWeeks: number;
  firstHalfYearly: number;
  secondHalfWeeks: number;
  secondHalfYearly: number;
  worstWeekIndex: number;
  worstWeekReturn: number;
  weeklyReturns: number[];
}

export interface PassRuleEvaluation {
  passed: boolean;
  yearlyPass: boolean;
  tPass: boolean;
  halvesPass: boolean;
  entriesPass: boolean;
}

export interface PublishedRateRecord {
  at: string;
  id: string;
  fundingRate: number;
  fundingTimeSec: number;
  indexPrice: number | null;
  price: number | null;
  shortMargin: number | null;
}

export interface AlignmentStats {
  offsetHours: number;
  matchedHours: number;
  meanGap: number | null; // mean(rebuilt - published) per hour
  annualizedMeanGap: number | null; // meanGap * 8760
  meanAbsGap: number | null;
  meanRebuilt: number | null;
  meanPublished: number | null;
}

export type RuleMode = 'daily168' | 'alwaysIn' | 'hourly24';

export interface SimulateCoinParams {
  hourlySeries: readonly HourlyPoint[];
  futureCandles: ReadonlyMap<number, Candle>;
  coinCandles: ReadonlyMap<number, Candle>;
  effrRecords: readonly EffrRecord[];
  testStartSec: number; // inclusive, e.g. 2025-10-01T00:00:00Z
  testEndSec: number; // exclusive end / close timestamp, e.g. 2026-12-09T00:00:00Z
  cashTiedUp: number; // e.g. 15070 or 15540
  roundTripCostBps: number; // e.g. 50, 14, 110
  mode: RuleMode;
  notionalUsd?: number; // default 10,000
}

export function formatUtcDate(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

/**
 * Look up the latest EFFR rate (as decimal per year) whose effectiveDate is strictly before utcDate.
 */
export function lookupEffr(records: readonly EffrRecord[], utcDate: string): number {
  let bestDate = '';
  let bestRate: number | null = null;
  for (const r of records) {
    if (r.effectiveDate < utcDate && r.effectiveDate > bestDate) {
      bestDate = r.effectiveDate;
      bestRate = r.percentRate;
    }
  }
  if (bestRate === null) {
    throw new Error(`No EFFR observation found strictly before ${utcDate}`);
  }
  return bestRate / 100;
}

/**
 * Volume-weighted average of typical price (high + low + close) / 3 over candles in a bucket.
 * Returns null if no candles with positive volume exist in the bucket.
 */
export function computeBucketVwap(candles: readonly Candle[]): number | null {
  let sumTpVol = 0;
  let sumVol = 0;
  for (const c of candles) {
    if (c.volume > 0) {
      const tp = (c.high + c.low + c.close) / 3;
      sumTpVol += tp * c.volume;
      sumVol += c.volume;
    }
  }
  if (sumVol <= 0) return null;
  return sumTpVol / sumVol;
}

/**
 * (a) Rebuild hourly funding series from two 1-minute candle series.
 *
 * - startSec is the start of warm-up (e.g. 2025-09-24T00:00:00Z); funding smoothing starts from 0.
 * - Produces one HourlyPoint for every hourEnd = startSec + 3600, ..., endSec.
 * - Each hour [hourEnd - 3600, hourEnd - 60] is split into 20 three-minute buckets.
 * - A bucket is counted only if both legs have at least one positive-volume candle in that bucket.
 * - Bucket premium = (future - coin) / coin / 24.
 * - If fewer than 5 valid buckets, funding repeats previous hour's funding.
 * - Otherwise funding = 0.75 * mean(bucket premiums) + 0.25 * previous funding.
 */
export function rebuildHourlySeries(
  futureCandles: ReadonlyMap<number, Candle>,
  coinCandles: ReadonlyMap<number, Candle>,
  startSec: number,
  endSec: number,
): HourlyPoint[] {
  if (startSec % SEC_PER_HOUR !== 0 || endSec % SEC_PER_HOUR !== 0 || endSec <= startSec) {
    throw new Error(`Invalid hour-aligned range: [${startSec}, ${endSec}]`);
  }

  const out: HourlyPoint[] = [];
  let prevFunding = 0;
  let lastFutureClose: number | null = null;
  let lastCoinClose: number | null = null;

  for (let hourEnd = startSec + SEC_PER_HOUR; hourEnd <= endSec; hourEnd += SEC_PER_HOUR) {
    const hourStart = hourEnd - SEC_PER_HOUR;
    let validBuckets = 0;
    let sumBucketPremium = 0;
    let futureMinutes = 0;
    let coinMinutes = 0;

    for (let b = 0; b < 20; b++) {
      const fBucket: Candle[] = [];
      const cBucket: Candle[] = [];
      for (let m = 0; m < 3; m++) {
        const ts = hourStart + (b * 3 + m) * SEC_PER_MINUTE;
        const fc = futureCandles.get(ts);
        if (fc !== undefined) {
          fBucket.push(fc);
          futureMinutes++;
          lastFutureClose = fc.close;
        }
        const cc = coinCandles.get(ts);
        if (cc !== undefined) {
          cBucket.push(cc);
          coinMinutes++;
          lastCoinClose = cc.close;
        }
      }
      if (fBucket.length > 0 && cBucket.length > 0) {
        const fPrice = computeBucketVwap(fBucket);
        const cPrice = computeBucketVwap(cBucket);
        if (fPrice !== null && cPrice !== null && cPrice > 0) {
          sumBucketPremium += (fPrice - cPrice) / cPrice / 24;
          validBuckets++;
        }
      }
    }

    let funding: number;
    let rawPremium: number | null;
    let repeated: boolean;
    if (validBuckets < MIN_BUCKETS_PER_HOUR) {
      funding = prevFunding;
      rawPremium = null;
      repeated = true;
    } else {
      rawPremium = sumBucketPremium / validBuckets;
      funding = SMOOTH_CURRENT_WEIGHT * rawPremium + SMOOTH_PREV_WEIGHT * prevFunding;
      repeated = false;
    }
    prevFunding = funding;

    out.push({
      hourEnd,
      funding,
      rawPremium,
      validBuckets,
      repeated,
      futureClose: lastFutureClose,
      coinClose: lastCoinClose,
      futureMinutes,
      coinMinutes,
    });
  }

  return out;
}

/**
 * Subtract a constant per-hour mean gap from every hour of a rebuilt funding series.
 */
export function applyFundingCorrection(
  hourlySeries: readonly HourlyPoint[],
  meanGap: number,
): HourlyPoint[] {
  return hourlySeries.map((pt) => ({
    ...pt,
    funding: pt.funding - meanGap,
  }));
}

/**
 * (b) Compute rolling mean of funding over the window ending at index (inclusive).
 */
export function computeTrailingFundingMean(
  hourlySeries: readonly HourlyPoint[],
  endIndex: number,
  windowHours: number,
): number {
  if (endIndex < windowHours - 1 || endIndex >= hourlySeries.length) {
    throw new Error(
      `Insufficient history for ${windowHours}h mean at index ${endIndex} (length ${hourlySeries.length})`,
    );
  }
  let sum = 0;
  for (let i = endIndex - windowHours + 1; i <= endIndex; i++) {
    sum += hourlySeries[i].funding;
  }
  return sum / windowHours;
}

/**
 * Evaluate the daily (or hourly entry) funding threshold rule.
 */
export function evaluateFundingThreshold(
  meanHourlyFunding: number,
  effrDec: number,
  isOpen: boolean,
  entrySpread = DEFAULT_ENTRY_SPREAD_OVER_EFFR,
  exitSpread = DEFAULT_EXIT_SPREAD_OVER_EFFR,
): { action: 'enter' | 'exit' | 'hold'; annualizedFunding: number } {
  const annualizedFunding = meanHourlyFunding * HOURS_PER_YEAR;
  if (!isOpen && annualizedFunding >= effrDec + entrySpread) {
    return { action: 'enter', annualizedFunding };
  }
  if (isOpen && annualizedFunding < effrDec + exitSpread) {
    return { action: 'exit', annualizedFunding };
  }
  return { action: 'hold', annualizedFunding };
}

/**
 * (c) Find the first minute in [windowStartSec, windowEndSec] (inclusive, step 60s)
 * where both future and coin have a 1-minute candle, returning opening prices.
 */
export function findExecutionFill(
  futureCandles: ReadonlyMap<number, Candle>,
  coinCandles: ReadonlyMap<number, Candle>,
  windowStartSec: number,
  windowEndSec: number,
): ExecutionFill | null {
  for (let t = windowStartSec; t <= windowEndSec; t += SEC_PER_MINUTE) {
    const fc = futureCandles.get(t);
    const cc = coinCandles.get(t);
    if (fc !== undefined && cc !== undefined) {
      return { time: t, futurePrice: fc.open, coinPrice: cc.open };
    }
  }
  return null;
}

/**
 * (d) Check whether the future's hourly close has risen >= 25% above the entry future price.
 */
export function isForcedCloseTriggered(entryFuturePrice: number, futureHourlyClose: number): boolean {
  return futureHourlyClose >= entryFuturePrice * (1 + FORCED_CLOSE_RISE_THRESHOLD);
}

/**
 * Half of round-trip cost charged at entry or at exit, based on traded pair value at that time.
 */
export function computeLegCost(
  quantity: number,
  coinPrice: number,
  futurePrice: number,
  roundTripCostBps: number,
): number {
  const pairNotional = quantity * ((coinPrice + futurePrice) / 2);
  return 0.5 * (roundTripCostBps / 10_000) * pairNotional;
}

interface OpenPosition {
  entryTime: number;
  entryCoin: number;
  entryFuture: number;
  quantity: number;
  entryCost: number;
  maxHourlyCloseRiseRatio: number;
  entrySignal: TradeSignalSnapshot | null;
  consecutiveLowHours: number;
}

/**
 * Simulate one coin over [testStartSec, testEndSec] under the requested rule mode,
 * producing exact weekly dollar accounting and trade-level records.
 */
export function simulateCoin(params: SimulateCoinParams): CoinSimulationResult {
  const {
    hourlySeries,
    futureCandles,
    coinCandles,
    effrRecords,
    testStartSec,
    testEndSec,
    cashTiedUp,
    roundTripCostBps,
    mode,
    notionalUsd = POSITION_NOTIONAL_USD,
  } = params;

  const spanSec = testEndSec - testStartSec;
  if (spanSec <= 0 || spanSec % SEC_PER_WEEK !== 0) {
    throw new Error(`Test period must be a positive whole number of weeks; got ${spanSec}s`);
  }
  const numWeeks = spanSec / SEC_PER_WEEK;

  // Map hourEnd -> index in hourlySeries
  const hourIndexByEnd = new Map<number, number>();
  for (let i = 0; i < hourlySeries.length; i++) {
    hourIndexByEnd.set(hourlySeries[i].hourEnd, i);
  }

  // Precompute EFFR per UTC day in [testStartSec, testEndSec)
  const numDays = spanSec / SEC_PER_DAY;
  const effrByDayIndex: number[] = new Array(numDays);
  for (let d = 0; d < numDays; d++) {
    const dayStart = testStartSec + d * SEC_PER_DAY;
    effrByDayIndex[d] = lookupEffr(effrRecords, formatUtcDate(dayStart));
  }

  const weeks: WeeklyCoinResult[] = [];
  for (let w = 0; w < numWeeks; w++) {
    weeks.push({
      weekIndex: w,
      weekStart: testStartSec + w * SEC_PER_WEEK,
      weekEnd: testStartSec + (w + 1) * SEC_PER_WEEK,
      fundingDollars: 0,
      pricePnlDollars: 0,
      costDollars: 0,
      effrChargeDollars: 0,
      netDollars: 0,
      openSeconds: 0,
    });
  }

  const trades: TradeRecord[] = [];
  let pos: OpenPosition | null = null;
  let blockedUntilDayStart = testStartSec; // re-entry blocked until this UTC day start (after forced close)
  let forcedCloses = 0;
  let delayedEntrySignals = 0;
  let delayedExitSignals = 0;
  let maxPriceRiseWhileShort = 0;

  const getHourPoint = (hourEnd: number): HourlyPoint => {
    const idx = hourIndexByEnd.get(hourEnd);
    if (idx === undefined) {
      throw new Error(`Missing hourly point for hourEnd=${hourEnd} (${new Date(hourEnd * 1000).toISOString()})`);
    }
    return hourlySeries[idx];
  };

  const closePosition = (
    current: OpenPosition,
    exitTime: number,
    exitCoin: number,
    exitFuture: number,
    exitReason: 'signal' | 'forced' | 'eop',
    exitSignal: TradeSignalSnapshot | null,
  ): void => {
    const exitCost = computeLegCost(current.quantity, exitCoin, exitFuture, roundTripCostBps);

    // 1. Entry and exit week indices
    const entryWeek = Math.floor((current.entryTime - testStartSec) / SEC_PER_WEEK);
    const exitWeek =
      exitTime === testEndSec
        ? numWeeks - 1
        : Math.floor((exitTime - testStartSec) / SEC_PER_WEEK);

    weeks[entryWeek].costDollars += current.entryCost;
    weeks[exitWeek].costDollars += exitCost;

    // 2. Price PnL marked at hourly closes across week boundaries (telescoping sum)
    const entrySpread = current.entryCoin - current.entryFuture;
    const exitSpread = exitCoin - exitFuture;
    let totalPricePnl = 0;

    if (entryWeek === exitWeek) {
      const pnl = current.quantity * (exitSpread - entrySpread);
      weeks[entryWeek].pricePnlDollars += pnl;
      totalPricePnl += pnl;
    } else {
      for (let w = entryWeek; w <= exitWeek; w++) {
        let startSpread: number;
        let endSpread: number;
        if (w === entryWeek) {
          startSpread = entrySpread;
          const ptEnd = getHourPoint(weeks[w].weekEnd);
          if (ptEnd.coinClose === null || ptEnd.futureClose === null) {
            throw new Error(`Missing hourly mark at weekEnd ${weeks[w].weekEnd}`);
          }
          endSpread = ptEnd.coinClose - ptEnd.futureClose;
        } else if (w === exitWeek) {
          const ptStart = getHourPoint(weeks[w].weekStart);
          if (ptStart.coinClose === null || ptStart.futureClose === null) {
            throw new Error(`Missing hourly mark at weekStart ${weeks[w].weekStart}`);
          }
          startSpread = ptStart.coinClose - ptStart.futureClose;
          endSpread = exitSpread;
        } else {
          const ptStart = getHourPoint(weeks[w].weekStart);
          const ptEnd = getHourPoint(weeks[w].weekEnd);
          if (
            ptStart.coinClose === null ||
            ptStart.futureClose === null ||
            ptEnd.coinClose === null ||
            ptEnd.futureClose === null
          ) {
            throw new Error(`Missing hourly mark for intermediate week ${w}`);
          }
          startSpread = ptStart.coinClose - ptStart.futureClose;
          endSpread = ptEnd.coinClose - ptEnd.futureClose;
        }
        const pnl = current.quantity * (endSpread - startSpread);
        weeks[w].pricePnlDollars += pnl;
        totalPricePnl += pnl;
      }
    }

    // 3. Funding: every hour-end strictly after entryTime and <= exitTime
    const firstHourEnd = Math.floor(current.entryTime / SEC_PER_HOUR) * SEC_PER_HOUR + SEC_PER_HOUR;
    const lastHourEnd = Math.floor(exitTime / SEC_PER_HOUR) * SEC_PER_HOUR;
    let totalFunding = 0;
    for (let h = firstHourEnd; h <= lastHourEnd; h += SEC_PER_HOUR) {
      const pt = getHourPoint(h);
      if (pt.coinClose === null) {
        throw new Error(`Missing coin close at hourEnd ${h} for funding accrual`);
      }
      const fDollars = pt.funding * current.quantity * pt.coinClose;
      const wIdx = Math.floor((h - testStartSec - 1) / SEC_PER_WEEK);
      weeks[wIdx].fundingDollars += fDollars;
      totalFunding += fDollars;
    }

    // 4. EFFR opportunity cost on cash tied up while open (day by day, ACT/360)
    const firstDayIdx = Math.floor((current.entryTime - testStartSec) / SEC_PER_DAY);
    const lastDayIdx = Math.min(
      numDays - 1,
      Math.floor((Math.max(current.entryTime, exitTime - 1) - testStartSec) / SEC_PER_DAY),
    );
    let totalEffrCharge = 0;
    for (let d = firstDayIdx; d <= lastDayIdx; d++) {
      const dayStart = testStartSec + d * SEC_PER_DAY;
      const dayEnd = dayStart + SEC_PER_DAY;
      const overlapSec = Math.max(0, Math.min(exitTime, dayEnd) - Math.max(current.entryTime, dayStart));
      if (overlapSec > 0) {
        const wIdx = Math.floor((dayStart - testStartSec) / SEC_PER_WEEK);
        const charge = cashTiedUp * effrByDayIndex[d] * (overlapSec / (EFFR_DAY_COUNT * SEC_PER_DAY));
        weeks[wIdx].effrChargeDollars += charge;
        weeks[wIdx].openSeconds += overlapSec;
        totalEffrCharge += charge;
      }
    }

    const netDollars = totalFunding + totalPricePnl - current.entryCost - exitCost - totalEffrCharge;
    trades.push({
      entryTime: current.entryTime,
      entryCoin: current.entryCoin,
      entryFuture: current.entryFuture,
      quantity: current.quantity,
      exitTime,
      exitCoin,
      exitFuture,
      exitReason,
      entryCost: current.entryCost,
      exitCost,
      fundingDollars: totalFunding,
      pricePnlDollars: totalPricePnl,
      effrChargeDollars: totalEffrCharge,
      netDollars,
      maxHourlyCloseRiseRatio: current.maxHourlyCloseRiseRatio,
      entrySignal: current.entrySignal,
      exitSignal,
    });
  };

  // Step through every UTC hour boundary H in [testStartSec, testEndSec)
  // Note: at H, we first check forced-close on the hour ending at H (if open and H > entryTime),
  // then evaluate rule decisions scheduled at H.
  for (let H = testStartSec; H < testEndSec; H += SEC_PER_HOUR) {
    const dayIndex = Math.floor((H - testStartSec) / SEC_PER_DAY);
    const utcDayStart = testStartSec + dayIndex * SEC_PER_DAY;
    const isMidnight = H === utcDayStart;
    const effrDec = effrByDayIndex[dayIndex];

    // Step 1: If a position is open and H > entryTime, check hourly close for forced close
    if (pos !== null && H > pos.entryTime) {
      const pt = getHourPoint(H);
      if (pt.futureClose !== null) {
        const riseRatio = pt.futureClose / pos.entryFuture - 1;
        if (riseRatio > pos.maxHourlyCloseRiseRatio) {
          pos.maxHourlyCloseRiseRatio = riseRatio;
        }
        if (riseRatio > maxPriceRiseWhileShort) {
          maxPriceRiseWhileShort = riseRatio;
        }
        if (isForcedCloseTriggered(pos.entryFuture, pt.futureClose)) {
          // Close in the next minute (starting at H, the :00 minute of the new hour)
          const fill = findExecutionFill(futureCandles, coinCandles, H, testEndSec - SEC_PER_MINUTE);
          let exitTime: number;
          let exitCoin: number;
          let exitFuture: number;
          if (fill !== null) {
            exitTime = fill.time;
            exitCoin = fill.coinPrice;
            exitFuture = fill.futurePrice;
          } else {
            const eopPt = getHourPoint(testEndSec);
            if (eopPt.coinClose === null || eopPt.futureClose === null) {
              throw new Error(`Missing EOP hourly close during forced close fallback at ${H}`);
            }
            exitTime = testEndSec;
            exitCoin = eopPt.coinClose;
            exitFuture = eopPt.futureClose;
          }
          closePosition(pos, exitTime, exitCoin, exitFuture, 'forced', null);
          pos = null;
          forcedCloses++;
          // May be entered again the next UTC day after exitTime
          const exitDayIdx = Math.floor((Math.min(exitTime, testEndSec - 1) - testStartSec) / SEC_PER_DAY);
          blockedUntilDayStart = testStartSec + (exitDayIdx + 1) * SEC_PER_DAY;
          continue;
        }
      }
    }

    // Skip decision if an earlier forced close exited later than H
    if (pos !== null && H < pos.entryTime) {
      continue;
    }

    // Step 2: Evaluate rule decision at H
    if (mode === 'daily168') {
      if (!isMidnight) continue;
      const idx = hourIndexByEnd.get(H);
      if (idx === undefined) {
        throw new Error(`Missing hourly point at decision time ${H}`);
      }
      const mean168 = computeTrailingFundingMean(hourlySeries, idx, 168);
      const { action, annualizedFunding } = evaluateFundingThreshold(mean168, effrDec, pos !== null);
      const sigSnap: TradeSignalSnapshot = {
        decisionTime: H,
        windowMeanHourly: mean168,
        annualizedFunding,
        effr: effrDec,
      };

      if (action === 'enter' && pos === null && utcDayStart >= blockedUntilDayStart) {
        const fill = findExecutionFill(
          futureCandles,
          coinCandles,
          H + SEC_PER_MINUTE,
          H + 30 * SEC_PER_MINUTE,
        );
        if (fill !== null) {
          const quantity = notionalUsd / fill.coinPrice;
          const entryCost = computeLegCost(quantity, fill.coinPrice, fill.futurePrice, roundTripCostBps);
          pos = {
            entryTime: fill.time,
            entryCoin: fill.coinPrice,
            entryFuture: fill.futurePrice,
            quantity,
            entryCost,
            maxHourlyCloseRiseRatio: 0,
            entrySignal: sigSnap,
            consecutiveLowHours: 0,
          };
        } else {
          delayedEntrySignals++;
        }
      } else if (action === 'exit' && pos !== null) {
        const fill = findExecutionFill(
          futureCandles,
          coinCandles,
          H + SEC_PER_MINUTE,
          H + 30 * SEC_PER_MINUTE,
        );
        if (fill !== null) {
          closePosition(pos, fill.time, fill.coinPrice, fill.futurePrice, 'signal', sigSnap);
          pos = null;
        } else {
          delayedExitSignals++;
        }
      }
    } else if (mode === 'alwaysIn') {
      if (!isMidnight) continue;
      if (pos === null && utcDayStart >= blockedUntilDayStart) {
        const fill = findExecutionFill(
          futureCandles,
          coinCandles,
          H + SEC_PER_MINUTE,
          H + 30 * SEC_PER_MINUTE,
        );
        if (fill !== null) {
          const quantity = notionalUsd / fill.coinPrice;
          const entryCost = computeLegCost(quantity, fill.coinPrice, fill.futurePrice, roundTripCostBps);
          pos = {
            entryTime: fill.time,
            entryCoin: fill.coinPrice,
            entryFuture: fill.futurePrice,
            quantity,
            entryCost,
            maxHourlyCloseRiseRatio: 0,
            entrySignal: null,
            consecutiveLowHours: 0,
          };
        } else {
          delayedEntrySignals++;
        }
      }
    } else if (mode === 'hourly24') {
      const idx = hourIndexByEnd.get(H);
      if (idx === undefined) {
        throw new Error(`Missing hourly point at decision time ${H}`);
      }
      const mean24 = computeTrailingFundingMean(hourlySeries, idx, 24);
      const annualized24 = mean24 * HOURS_PER_YEAR;
      const sigSnap: TradeSignalSnapshot = {
        decisionTime: H,
        windowMeanHourly: mean24,
        annualizedFunding: annualized24,
        effr: effrDec,
      };

      if (pos === null) {
        if (utcDayStart >= blockedUntilDayStart && annualized24 >= effrDec + DEFAULT_ENTRY_SPREAD_OVER_EFFR) {
          const fill = findExecutionFill(
            futureCandles,
            coinCandles,
            H + SEC_PER_MINUTE,
            H + 30 * SEC_PER_MINUTE,
          );
          if (fill !== null) {
            const quantity = notionalUsd / fill.coinPrice;
            const entryCost = computeLegCost(quantity, fill.coinPrice, fill.futurePrice, roundTripCostBps);
            pos = {
              entryTime: fill.time,
              entryCoin: fill.coinPrice,
              entryFuture: fill.futurePrice,
              quantity,
              entryCost,
              maxHourlyCloseRiseRatio: 0,
              entrySignal: sigSnap,
              consecutiveLowHours: 0,
            };
          } else {
            delayedEntrySignals++;
          }
        }
      } else {
        // Count consecutive hourly checks where 24h mean < effr + 1 pt
        if (annualized24 < effrDec + DEFAULT_EXIT_SPREAD_OVER_EFFR) {
          pos.consecutiveLowHours++;
        } else {
          pos.consecutiveLowHours = 0;
        }
        if (pos.consecutiveLowHours >= 12) {
          const fill = findExecutionFill(
            futureCandles,
            coinCandles,
            H + SEC_PER_MINUTE,
            H + 30 * SEC_PER_MINUTE,
          );
          if (fill !== null) {
            closePosition(pos, fill.time, fill.coinPrice, fill.futurePrice, 'signal', sigSnap);
            pos = null;
          } else {
            delayedExitSignals++;
          }
        }
      }
    }
  }

  // Final check at testEndSec: check max rise on final hour, then close any open position at testEndSec
  if (pos !== null) {
    const eopPt = getHourPoint(testEndSec);
    if (eopPt.coinClose === null || eopPt.futureClose === null) {
      throw new Error(`Missing hourly close at testEndSec=${testEndSec}`);
    }
    const riseRatio = eopPt.futureClose / pos.entryFuture - 1;
    if (riseRatio > pos.maxHourlyCloseRiseRatio) {
      pos.maxHourlyCloseRiseRatio = riseRatio;
    }
    if (riseRatio > maxPriceRiseWhileShort) {
      maxPriceRiseWhileShort = riseRatio;
    }
    const reason: 'forced' | 'eop' = isForcedCloseTriggered(pos.entryFuture, eopPt.futureClose)
      ? 'forced'
      : 'eop';
    if (reason === 'forced') {
      forcedCloses++;
    }
    closePosition(pos, testEndSec, eopPt.coinClose, eopPt.futureClose, reason, null);
    pos = null;
  }

  // Finalize weekly netDollars and totals
  let totalFunding = 0;
  let totalPricePnl = 0;
  let totalCosts = 0;
  let totalEffr = 0;
  let totalOpenSec = 0;

  for (const w of weeks) {
    w.netDollars = w.fundingDollars + w.pricePnlDollars - w.costDollars - w.effrChargeDollars;
    totalFunding += w.fundingDollars;
    totalPricePnl += w.pricePnlDollars;
    totalCosts += w.costDollars;
    totalEffr += w.effrChargeDollars;
    totalOpenSec += w.openSeconds;
  }

  return {
    trades,
    weeks,
    entries: trades.length,
    roundTrips: trades.length,
    forcedCloses,
    delayedEntrySignals,
    delayedExitSignals,
    shareTimeOpen: totalOpenSec / spanSec,
    maxPriceRiseWhileShort,
    totals: {
      fundingDollars: totalFunding,
      pricePnlDollars: totalPricePnl,
      costDollars: totalCosts,
      effrChargeDollars: totalEffr,
      netDollars: totalFunding + totalPricePnl - totalCosts - totalEffr,
    },
  };
}

/**
 * (e) Aggregate one or more coins' weekly dollar results into weekly returns divided by fixed cash base.
 * Idle weeks automatically produce 0.
 */
export function aggregatePortfolioWeeklyReturns(
  coinWeeksList: readonly (readonly WeeklyCoinResult[])[],
  fixedCashBase: number,
): { weeklyReturns: number[]; weeklyNetDollars: number[] } {
  if (coinWeeksList.length === 0) {
    throw new Error('At least one coin weekly series is required');
  }
  const numWeeks = coinWeeksList[0].length;
  for (const cw of coinWeeksList) {
    if (cw.length !== numWeeks) {
      throw new Error(`Mismatched weekly series lengths: expected ${numWeeks}, got ${cw.length}`);
    }
  }
  const weeklyNetDollars: number[] = new Array(numWeeks).fill(0);
  const weeklyReturns: number[] = new Array(numWeeks).fill(0);
  for (let w = 0; w < numWeeks; w++) {
    let sumNet = 0;
    for (const cw of coinWeeksList) {
      sumNet += cw[w].netDollars;
    }
    weeklyNetDollars[w] = sumNet;
    weeklyReturns[w] = sumNet / fixedCashBase;
  }
  return { weeklyReturns, weeklyNetDollars };
}

/**
 * (f) Compute weekly mean, annualized return (mean * 365.25 / 7), t-statistic, halves, and worst week.
 */
export function computeWeeklyStats(weeklyReturns: readonly number[]): WeeklyStats {
  const n = weeklyReturns.length;
  if (n < 2) {
    throw new Error(`Need at least 2 weeks for statistics; got ${n}`);
  }
  const mean = weeklyReturns.reduce((a, b) => a + b, 0) / n;
  let sumSq = 0;
  let worstWeekIndex = 0;
  let worstWeekReturn = weeklyReturns[0];
  for (let i = 0; i < n; i++) {
    const d = weeklyReturns[i] - mean;
    sumSq += d * d;
    if (weeklyReturns[i] < worstWeekReturn) {
      worstWeekReturn = weeklyReturns[i];
      worstWeekIndex = i;
    }
  }
  const sd = Math.sqrt(sumSq / (n - 1));
  const se = sd / Math.sqrt(n);
  const tStat = se > 0 ? mean / se : 0;
  const annFactor = DAYS_PER_YEAR_STAT / 7;

  const half = Math.floor(n / 2);
  const firstHalfMean = weeklyReturns.slice(0, half).reduce((a, b) => a + b, 0) / half;
  const secondHalfCount = n - half;
  const secondHalfMean = weeklyReturns.slice(half).reduce((a, b) => a + b, 0) / secondHalfCount;

  return {
    weeks: n,
    weeklyMean: mean,
    weeklySd: sd,
    yearlyReturn: mean * annFactor,
    tStat,
    firstHalfWeeks: half,
    firstHalfYearly: firstHalfMean * annFactor,
    secondHalfWeeks: secondHalfCount,
    secondHalfYearly: secondHalfMean * annFactor,
    worstWeekIndex,
    worstWeekReturn,
    weeklyReturns: [...weeklyReturns],
  };
}

/**
 * Evaluate the pre-declared Test C pass rule:
 * - yearly net >= +4.0 pts (+0.04)
 * - t >= 2.0
 * - both halves > 0
 * - at least 3 entries across the two coins
 */
export function evaluatePassRule(stats: WeeklyStats, totalEntries: number): PassRuleEvaluation {
  const yearlyPass = stats.yearlyReturn >= 0.04;
  const tPass = stats.tStat >= 2.0;
  const halvesPass = stats.firstHalfYearly > 0 && stats.secondHalfYearly > 0;
  const entriesPass = totalEntries >= 3;
  return {
    passed: yearlyPass && tPass && halvesPass && entriesPass,
    yearlyPass,
    tPass,
    halvesPass,
    entriesPass,
  };
}

/**
 * Compare published funding rates (deduplicated by distinct fundingTimeSec) against rebuilt hourly funding
 * shifted by offsetHours (0 = hour ending at T, -1 = hour ending at T - 1h, +1 = hour ending at T + 1h).
 */
export function computePublishedAlignment(
  hourlySeries: readonly HourlyPoint[],
  published: readonly PublishedRateRecord[],
  offsetHours: number,
): AlignmentStats {
  const rebuiltByEnd = new Map<number, number>();
  for (const pt of hourlySeries) {
    rebuiltByEnd.set(pt.hourEnd, pt.funding);
  }
  const byTime = new Map<number, number>();
  for (const p of published) {
    if (!byTime.has(p.fundingTimeSec) && Number.isFinite(p.fundingRate)) {
      byTime.set(p.fundingTimeSec, p.fundingRate);
    }
  }

  let matched = 0;
  let sumGap = 0;
  let sumAbsGap = 0;
  let sumRebuilt = 0;
  let sumPublished = 0;

  for (const [fundingTimeSec, pubRate] of byTime) {
    const targetEnd = fundingTimeSec + offsetHours * SEC_PER_HOUR;
    const reb = rebuiltByEnd.get(targetEnd);
    if (reb !== undefined) {
      const gap = reb - pubRate;
      sumGap += gap;
      sumAbsGap += Math.abs(gap);
      sumRebuilt += reb;
      sumPublished += pubRate;
      matched++;
    }
  }

  if (matched === 0) {
    return {
      offsetHours,
      matchedHours: 0,
      meanGap: null,
      annualizedMeanGap: null,
      meanAbsGap: null,
      meanRebuilt: null,
      meanPublished: null,
    };
  }

  const meanGap = sumGap / matched;
  return {
    offsetHours,
    matchedHours: matched,
    meanGap,
    annualizedMeanGap: meanGap * HOURS_PER_YEAR,
    meanAbsGap: sumAbsGap / matched,
    meanRebuilt: sumRebuilt / matched,
    meanPublished: sumPublished / matched,
  };
}
