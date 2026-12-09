/**
 * Test C Scorer: Coinbase US perpetual-style futures funding carry.
 *
 *   node --import tsx scripts/funding-carry/score.ts <data dir> [--end YYYY-MM-DD]
 *
 * Reads only local downloaded files (<product>/<YYYY-MM-DD>.jsonl.gz, <product>.ledger.log,
 * effr.json, published.jsonl). Refuses to score a partial download as Test C.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  BTC_CASH_TIED_UP,
  COMBINED_CASH_BASE,
  EFFR_DAY_COUNT,
  ETH_CASH_TIED_UP,
  HOURS_PER_YEAR,
  SEC_PER_DAY,
  SEC_PER_HOUR,
  SEC_PER_WEEK,
  aggregatePortfolioWeeklyReturns,
  applyFundingCorrection,
  computePublishedAlignment,
  computeWeeklyStats,
  evaluatePassRule,
  formatUtcDate,
  rebuildHourlySeries,
  simulateCoin,
  type AlignmentStats,
  type Candle,
  type CoinSimulationResult,
  type EffrRecord,
  type HourlyPoint,
  type PassRuleEvaluation,
  type PublishedRateRecord,
  type RuleMode,
  type TradeRecord,
  type WeeklyStats,
} from '../../src/fundingcarry/rules.js';

const WARMUP_START_DATE = '2025-09-24';
const TEST_START_DATE = '2025-10-01';
const DEFAULT_END_DATE = '2026-12-09';
const CORRECTION_MIN_HOURS = 72;

const PRODUCTS = [
  'BIP-20DEC30-CDE',
  'BTC-USD',
  'ETP-20DEC30-CDE',
  'ETH-USD',
] as const;

type ProductId = (typeof PRODUCTS)[number];

interface CliArgs {
  dataDir: string;
  endDate: string;
  explicitEnd: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args = argv.slice(2);
  let dataDir = '';
  let endDate = DEFAULT_END_DATE;
  let explicitEnd = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--end') {
      const next = args[i + 1];
      if (!next || !/^\d{4}-\d{2}-\d{2}$/.test(next)) {
        console.error('Invalid --end argument; expected YYYY-MM-DD');
        process.exit(2);
      }
      endDate = next;
      explicitEnd = true;
      i++;
    } else if (!args[i].startsWith('--') && !dataDir) {
      dataDir = args[i];
    } else {
      console.error(`Unknown argument: ${args[i]}`);
      process.exit(2);
    }
  }

  if (!dataDir) {
    console.error('usage: score.ts <data dir> [--end YYYY-MM-DD]');
    process.exit(2);
  }
  return { dataDir, endDate, explicitEnd };
}

function dateToUtcSec(dateStr: string): number {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid UTC date: ${dateStr}`);
  }
  return Math.floor(ms / 1000);
}

function listDates(startDate: string, endDateInclusive: string): string[] {
  const start = dateToUtcSec(startDate);
  const end = dateToUtcSec(endDateInclusive);
  const out: string[] = [];
  for (let d = start; d <= end; d += SEC_PER_DAY) {
    out.push(formatUtcDate(d));
  }
  return out;
}

interface LedgerStatus {
  product: ProductId;
  ledgerExists: boolean;
  done: boolean;
  doneLine: string | null;
  missingRequiredDays: string[];
}

function checkCompleteness(
  dataDir: string,
  requiredDays: readonly string[],
): { allComplete: boolean; statuses: LedgerStatus[] } {
  const statuses: LedgerStatus[] = [];
  let allComplete = true;

  for (const product of PRODUCTS) {
    const ledgerPath = join(dataDir, `${product}.ledger.log`);
    let ledgerExists = existsSync(ledgerPath);
    let done = false;
    let doneLine: string | null = null;
    if (ledgerExists) {
      const lines = readFileSync(ledgerPath, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      for (let i = lines.length - 1; i >= 0; i--) {
        if (/\bDONE days \d+/.test(lines[i])) {
          done = true;
          doneLine = lines[i];
          break;
        }
      }
    }
    const missingRequiredDays: string[] = [];
    for (const day of requiredDays) {
      const f = join(dataDir, product, `${day}.jsonl.gz`);
      if (!existsSync(f)) {
        missingRequiredDays.push(day);
      }
    }
    if (!done || missingRequiredDays.length > 0) {
      allComplete = false;
    }
    statuses.push({ product, ledgerExists, done, doneLine, missingRequiredDays });
  }

  return { allComplete, statuses };
}

interface ProductLoadResult {
  candles: Map<number, Candle>;
  daysPresent: number;
  warmupDaysPresent: number;
  testDaysPresent: number;
  totalMinutes: number;
  warmupMinutes: number;
  testMinutes: number;
  zeroVolumeCandles: number;
  maxTimestamp: number | null;
}

function loadProductCandles(
  dataDir: string,
  product: ProductId,
  datesToLoad: readonly string[],
  warmupStartSec: number,
  testStartSec: number,
  testEndSec: number,
): ProductLoadResult {
  const candles = new Map<number, Candle>();
  let daysPresent = 0;
  let warmupDaysPresent = 0;
  let testDaysPresent = 0;
  let totalMinutes = 0;
  let warmupMinutes = 0;
  let testMinutes = 0;
  let zeroVolumeCandles = 0;
  let maxTimestamp: number | null = null;

  for (const day of datesToLoad) {
    const file = join(dataDir, product, `${day}.jsonl.gz`);
    if (!existsSync(file)) continue;
    daysPresent++;
    const dayStart = dateToUtcSec(day);
    if (dayStart >= warmupStartSec && dayStart < testStartSec) warmupDaysPresent++;
    if (dayStart >= testStartSec && dayStart < testEndSec) testDaysPresent++;

    const raw = gunzipSync(readFileSync(file)).toString('utf8');
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const arr = JSON.parse(trimmed) as number[];
      if (!Array.isArray(arr) || arr.length < 6) continue;
      const [start, open, high, low, close, volume] = arr;
      if (!Number.isFinite(start) || !Number.isFinite(open) || !Number.isFinite(close)) continue;
      candles.set(start, { start, open, high, low, close, volume });
      totalMinutes++;
      if (volume <= 0) zeroVolumeCandles++;
      if (start >= warmupStartSec && start < testStartSec) warmupMinutes++;
      if (start >= testStartSec && start < testEndSec) testMinutes++;
      if (maxTimestamp === null || start > maxTimestamp) maxTimestamp = start;
    }
  }

  return {
    candles,
    daysPresent,
    warmupDaysPresent,
    testDaysPresent,
    totalMinutes,
    warmupMinutes,
    testMinutes,
    zeroVolumeCandles,
    maxTimestamp,
  };
}

function loadEffr(dataDir: string): EffrRecord[] {
  const effrPath = join(dataDir, 'effr.json');
  if (!existsSync(effrPath)) {
    throw new Error(`Missing EFFR file: ${effrPath} (run scripts/funding-carry/effr.ts first)`);
  }
  const parsed = JSON.parse(readFileSync(effrPath, 'utf8')) as {
    refRates?: Array<{ effectiveDate?: string; percentRate?: number }>;
  };
  if (!Array.isArray(parsed.refRates) || parsed.refRates.length === 0) {
    throw new Error(`Invalid or empty effr.json at ${effrPath}`);
  }
  const out: EffrRecord[] = [];
  for (const r of parsed.refRates) {
    if (typeof r.effectiveDate === 'string' && typeof r.percentRate === 'number' && Number.isFinite(r.percentRate)) {
      out.push({ effectiveDate: r.effectiveDate, percentRate: r.percentRate });
    }
  }
  return out;
}

function loadPublishedRates(dataDir: string): {
  btc: PublishedRateRecord[];
  eth: PublishedRateRecord[];
  totalLines: number;
  errorLines: number;
} {
  const pubPath = join(dataDir, 'published.jsonl');
  const btc: PublishedRateRecord[] = [];
  const eth: PublishedRateRecord[] = [];
  let totalLines = 0;
  let errorLines = 0;
  if (!existsSync(pubPath)) {
    return { btc, eth, totalLines, errorLines };
  }
  const lines = readFileSync(pubPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    totalLines++;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      errorLines++;
      continue;
    }
    if (obj.error !== undefined) {
      errorLines++;
      continue;
    }
    const id = typeof obj.id === 'string' ? obj.id : '';
    const fundingRate = Number(obj.fundingRate);
    const fundingTimeMs = typeof obj.fundingTime === 'string' ? Date.parse(obj.fundingTime) : NaN;
    if (!Number.isFinite(fundingRate) || !Number.isFinite(fundingTimeMs)) continue;
    const rec: PublishedRateRecord = {
      at: typeof obj.at === 'string' ? obj.at : '',
      id,
      fundingRate,
      fundingTimeSec: Math.floor(fundingTimeMs / 1000),
      indexPrice: obj.indexPrice !== undefined ? Number(obj.indexPrice) : null,
      price: obj.price !== undefined ? Number(obj.price) : null,
      shortMargin: obj.shortMargin !== undefined ? Number(obj.shortMargin) : null,
    };
    if (id === 'BIP-20DEC30-CDE') btc.push(rec);
    else if (id === 'ETP-20DEC30-CDE') eth.push(rec);
  }
  return { btc, eth, totalLines, errorLines };
}

interface ScenarioSummary {
  costBps: number;
  mode: RuleMode;
  combined: {
    cashBase: number;
    yearlyNetPct: number;
    weeklyMeanPct: number;
    weeklySdPct: number;
    tStat: number;
    firstHalfYearlyPct: number;
    secondHalfYearlyPct: number;
    entries: number;
    roundTrips: number;
    forcedCloses: number;
    shareTimeOpen: number;
    maxPriceRiseWhileShortPct: number;
    worstWeek: {
      weekIndex: number;
      weekStart: string;
      weekEnd: string;
      returnPct: number;
      netDollars: number;
    };
    totals: {
      fundingDollars: number;
      pricePnlDollars: number;
      costDollars: number;
      effrChargeDollars: number;
      netDollars: number;
    };
    passRule: PassRuleEvaluation;
    weeklyReturns: number[];
    weeklyNetDollars: number[];
  };
  btc: CoinScenarioSummary;
  eth: CoinScenarioSummary;
}

interface CoinScenarioSummary {
  cashBase: number;
  yearlyNetPct: number;
  tStat: number;
  firstHalfYearlyPct: number;
  secondHalfYearlyPct: number;
  entries: number;
  roundTrips: number;
  forcedCloses: number;
  delayedEntrySignals: number;
  delayedExitSignals: number;
  shareTimeOpen: number;
  maxPriceRiseWhileShortPct: number;
  worstWeek: {
    weekIndex: number;
    weekStart: string;
    weekEnd: string;
    returnPct: number;
    netDollars: number;
  };
  totals: CoinSimulationResult['totals'];
  trades: TradeRecord[];
}

function summarizeCoin(
  sim: CoinSimulationResult,
  cashBase: number,
  includeTrades: boolean,
): CoinScenarioSummary {
  const { weeklyReturns, weeklyNetDollars } = aggregatePortfolioWeeklyReturns([sim.weeks], cashBase);
  const stats = computeWeeklyStats(weeklyReturns);
  const ww = sim.weeks[stats.worstWeekIndex];
  return {
    cashBase,
    yearlyNetPct: stats.yearlyReturn * 100,
    tStat: stats.tStat,
    firstHalfYearlyPct: stats.firstHalfYearly * 100,
    secondHalfYearlyPct: stats.secondHalfYearly * 100,
    entries: sim.entries,
    roundTrips: sim.roundTrips,
    forcedCloses: sim.forcedCloses,
    delayedEntrySignals: sim.delayedEntrySignals,
    delayedExitSignals: sim.delayedExitSignals,
    shareTimeOpen: sim.shareTimeOpen,
    maxPriceRiseWhileShortPct: sim.maxPriceRiseWhileShort * 100,
    worstWeek: {
      weekIndex: stats.worstWeekIndex,
      weekStart: formatUtcDate(ww.weekStart),
      weekEnd: formatUtcDate(ww.weekEnd),
      returnPct: stats.worstWeekReturn * 100,
      netDollars: weeklyNetDollars[stats.worstWeekIndex],
    },
    totals: sim.totals,
    trades: includeTrades ? sim.trades : [],
  };
}

function runScenario(
  btcHourly: readonly HourlyPoint[],
  ethHourly: readonly HourlyPoint[],
  btcFuture: ReadonlyMap<number, Candle>,
  btcCoin: ReadonlyMap<number, Candle>,
  ethFuture: ReadonlyMap<number, Candle>,
  ethCoin: ReadonlyMap<number, Candle>,
  effrRecords: readonly EffrRecord[],
  testStartSec: number,
  testEndSec: number,
  roundTripCostBps: number,
  mode: RuleMode,
  includeTrades: boolean,
): ScenarioSummary {
  const btcSim = simulateCoin({
    hourlySeries: btcHourly,
    futureCandles: btcFuture,
    coinCandles: btcCoin,
    effrRecords,
    testStartSec,
    testEndSec,
    cashTiedUp: BTC_CASH_TIED_UP,
    roundTripCostBps,
    mode,
  });
  const ethSim = simulateCoin({
    hourlySeries: ethHourly,
    futureCandles: ethFuture,
    coinCandles: ethCoin,
    effrRecords,
    testStartSec,
    testEndSec,
    cashTiedUp: ETH_CASH_TIED_UP,
    roundTripCostBps,
    mode,
  });

  const { weeklyReturns, weeklyNetDollars } = aggregatePortfolioWeeklyReturns(
    [btcSim.weeks, ethSim.weeks],
    COMBINED_CASH_BASE,
  );
  const stats: WeeklyStats = computeWeeklyStats(weeklyReturns);
  const totalEntries = btcSim.entries + ethSim.entries;
  const passRule = evaluatePassRule(stats, totalEntries);
  const ww = btcSim.weeks[stats.worstWeekIndex];

  return {
    costBps: roundTripCostBps,
    mode,
    combined: {
      cashBase: COMBINED_CASH_BASE,
      yearlyNetPct: stats.yearlyReturn * 100,
      weeklyMeanPct: stats.weeklyMean * 100,
      weeklySdPct: stats.weeklySd * 100,
      tStat: stats.tStat,
      firstHalfYearlyPct: stats.firstHalfYearly * 100,
      secondHalfYearlyPct: stats.secondHalfYearly * 100,
      entries: totalEntries,
      roundTrips: btcSim.roundTrips + ethSim.roundTrips,
      forcedCloses: btcSim.forcedCloses + ethSim.forcedCloses,
      shareTimeOpen: (btcSim.shareTimeOpen + ethSim.shareTimeOpen) / 2,
      maxPriceRiseWhileShortPct:
        Math.max(btcSim.maxPriceRiseWhileShort, ethSim.maxPriceRiseWhileShort) * 100,
      worstWeek: {
        weekIndex: stats.worstWeekIndex,
        weekStart: formatUtcDate(ww.weekStart),
        weekEnd: formatUtcDate(ww.weekEnd),
        returnPct: stats.worstWeekReturn * 100,
        netDollars: weeklyNetDollars[stats.worstWeekIndex],
      },
      totals: {
        fundingDollars: btcSim.totals.fundingDollars + ethSim.totals.fundingDollars,
        pricePnlDollars: btcSim.totals.pricePnlDollars + ethSim.totals.pricePnlDollars,
        costDollars: btcSim.totals.costDollars + ethSim.totals.costDollars,
        effrChargeDollars: btcSim.totals.effrChargeDollars + ethSim.totals.effrChargeDollars,
        netDollars: btcSim.totals.netDollars + ethSim.totals.netDollars,
      },
      passRule,
      weeklyReturns: stats.weeklyReturns,
      weeklyNetDollars,
    },
    btc: summarizeCoin(btcSim, BTC_CASH_TIED_UP, includeTrades),
    eth: summarizeCoin(ethSim, ETH_CASH_TIED_UP, includeTrades),
  };
}

interface MonthlyFundingRow {
  month: string;
  hours: number;
  btcMeanHourly: number;
  btcAnnualizedPct: number;
  btcRepeatedHours: number;
  ethMeanHourly: number;
  ethAnnualizedPct: number;
  ethRepeatedHours: number;
}

function computeMonthlyFunding(
  btcHourly: readonly HourlyPoint[],
  ethHourly: readonly HourlyPoint[],
  startSec: number,
  endSec: number,
): MonthlyFundingRow[] {
  const byMonth = new Map<
    string,
    { hours: number; btcSum: number; btcRep: number; ethSum: number; ethRep: number }
  >();
  for (let i = 0; i < btcHourly.length; i++) {
    const bp = btcHourly[i];
    if (bp.hourEnd <= startSec || bp.hourEnd > endSec) continue;
    const ep = ethHourly[i];
    // Month of the hour's start timestamp [hourEnd - 3600, hourEnd)
    const month = formatUtcDate(bp.hourEnd - SEC_PER_HOUR).slice(0, 7);
    let bucket = byMonth.get(month);
    if (!bucket) {
      bucket = { hours: 0, btcSum: 0, btcRep: 0, ethSum: 0, ethRep: 0 };
      byMonth.set(month, bucket);
    }
    bucket.hours++;
    bucket.btcSum += bp.funding;
    if (bp.repeated) bucket.btcRep++;
    bucket.ethSum += ep.funding;
    if (ep.repeated) bucket.ethRep++;
  }
  return [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({
      month,
      hours: v.hours,
      btcMeanHourly: v.btcSum / v.hours,
      btcAnnualizedPct: (v.btcSum / v.hours) * HOURS_PER_YEAR * 100,
      btcRepeatedHours: v.btcRep,
      ethMeanHourly: v.ethSum / v.hours,
      ethAnnualizedPct: (v.ethSum / v.hours) * HOURS_PER_YEAR * 100,
      ethRepeatedHours: v.ethRep,
    }));
}

function countDistinctFundingTimes(records: readonly PublishedRateRecord[]): number {
  const s = new Set<number>();
  for (const r of records) s.add(r.fundingTimeSec);
  return s.size;
}

function fmtPct(v: number, digits = 2): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
}

function fmtAlign(label: string, a: AlignmentStats): string {
  if (a.matchedHours === 0 || a.meanGap === null || a.annualizedMeanGap === null) {
    return `${label}: matched=0`;
  }
  return `${label}: matched=${a.matchedHours}, meanGap=${(a.meanGap * 1e4).toFixed(4)} bps/hr (${fmtPct(a.annualizedMeanGap * 100)}/yr), meanAbs=${((a.meanAbsGap ?? 0) * 1e4).toFixed(4)} bps/hr`;
}

// --- Main ---
const cli = parseArgs(process.argv);
const warmupStartSec = dateToUtcSec(WARMUP_START_DATE);
const testStartSec = dateToUtcSec(TEST_START_DATE);
const testEndSec = dateToUtcSec(cli.endDate);

if (testEndSec <= testStartSec || (testEndSec - testStartSec) % SEC_PER_WEEK !== 0) {
  console.error(
    `End date ${cli.endDate} does not form a positive whole number of weeks from ${TEST_START_DATE}.`,
  );
  process.exit(2);
}

const lastFullDayBeforeEnd = formatUtcDate(testEndSec - SEC_PER_DAY);
const requiredDays = listDates(WARMUP_START_DATE, lastFullDayBeforeEnd);
const completeness = checkCompleteness(cli.dataDir, requiredDays);

if (!completeness.allComplete) {
  const incompleteList = completeness.statuses
    .filter((s) => !s.done || s.missingRequiredDays.length > 0)
    .map(
      (s) =>
        `${s.product}(done=${s.done}, missingDays=${s.missingRequiredDays.length})`,
    )
    .join(', ');
  console.log(
    `INCOMPLETE_DATA: download not complete for ${incompleteList}. Refusing to score partial period as Test C.`,
  );
  process.exit(1);
}

// Also load endDate file if present (e.g. 2026-12-09.jsonl.gz) strictly for published-rate alignment
const datesToLoad = listDates(WARMUP_START_DATE, cli.endDate);
const loaded: Record<ProductId, ProductLoadResult> = {
  'BIP-20DEC30-CDE': loadProductCandles(
    cli.dataDir,
    'BIP-20DEC30-CDE',
    datesToLoad,
    warmupStartSec,
    testStartSec,
    testEndSec,
  ),
  'BTC-USD': loadProductCandles(
    cli.dataDir,
    'BTC-USD',
    datesToLoad,
    warmupStartSec,
    testStartSec,
    testEndSec,
  ),
  'ETP-20DEC30-CDE': loadProductCandles(
    cli.dataDir,
    'ETP-20DEC30-CDE',
    datesToLoad,
    warmupStartSec,
    testStartSec,
    testEndSec,
  ),
  'ETH-USD': loadProductCandles(
    cli.dataDir,
    'ETH-USD',
    datesToLoad,
    warmupStartSec,
    testStartSec,
    testEndSec,
  ),
};

const effrRecords = loadEffr(cli.dataDir);
const published = loadPublishedRates(cli.dataDir);

// Determine extended rebuild end timestamp for aligning published.jsonl hours after testEndSec
const maxCompletedHourEnd = (a: ProductLoadResult, b: ProductLoadResult): number => {
  const maxCommonTs = Math.min(a.maxTimestamp ?? testEndSec, b.maxTimestamp ?? testEndSec);
  // An hour ending at H requires candles up to H - 60. If maxCommonTs >= H - 60, that hour is complete.
  const fullHourEnd = Math.floor((maxCommonTs + 60) / SEC_PER_HOUR) * SEC_PER_HOUR;
  return Math.max(testEndSec, fullHourEnd);
};

const btcRebuildEndSec = maxCompletedHourEnd(loaded['BIP-20DEC30-CDE'], loaded['BTC-USD']);
const ethRebuildEndSec = maxCompletedHourEnd(loaded['ETP-20DEC30-CDE'], loaded['ETH-USD']);

const btcHourly = rebuildHourlySeries(
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  warmupStartSec,
  btcRebuildEndSec,
);
const ethHourly = rebuildHourlySeries(
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  warmupStartSec,
  ethRebuildEndSec,
);

// Alignment with Coinbase published funding
const btcDistinctPublished = countDistinctFundingTimes(published.btc);
const ethDistinctPublished = countDistinctFundingTimes(published.eth);
const btcAlign0 = computePublishedAlignment(btcHourly, published.btc, 0);
const btcAlignM1 = computePublishedAlignment(btcHourly, published.btc, -1);
const btcAlignP1 = computePublishedAlignment(btcHourly, published.btc, 1);
const ethAlign0 = computePublishedAlignment(ethHourly, published.eth, 0);
const ethAlignM1 = computePublishedAlignment(ethHourly, published.eth, -1);
const ethAlignP1 = computePublishedAlignment(ethHourly, published.eth, 1);

const correctionApplied =
  btcDistinctPublished >= CORRECTION_MIN_HOURS &&
  ethDistinctPublished >= CORRECTION_MIN_HOURS &&
  btcAlign0.matchedHours >= CORRECTION_MIN_HOURS &&
  ethAlign0.matchedHours >= CORRECTION_MIN_HOURS &&
  btcAlign0.meanGap !== null &&
  ethAlign0.meanGap !== null;

// Score primary rule (daily168) at 50, 14, and 110 bps (uncorrected)
const primary50 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  50,
  'daily168',
  true,
);
const primary14 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  14,
  'daily168',
  false,
);
const primary110 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  110,
  'daily168',
  false,
);

// Score corrected primary if >= 72 hours exist for both coins
let primaryCorrected50: ScenarioSummary | null = null;
let primaryCorrected14: ScenarioSummary | null = null;
let primaryCorrected110: ScenarioSummary | null = null;
if (correctionApplied && btcAlign0.meanGap !== null && ethAlign0.meanGap !== null) {
  const btcCorr = applyFundingCorrection(btcHourly, btcAlign0.meanGap);
  const ethCorr = applyFundingCorrection(ethHourly, ethAlign0.meanGap);
  primaryCorrected50 = runScenario(
    btcCorr,
    ethCorr,
    loaded['BIP-20DEC30-CDE'].candles,
    loaded['BTC-USD'].candles,
    loaded['ETP-20DEC30-CDE'].candles,
    loaded['ETH-USD'].candles,
    effrRecords,
    testStartSec,
    testEndSec,
    50,
    'daily168',
    true,
  );
  primaryCorrected14 = runScenario(
    btcCorr,
    ethCorr,
    loaded['BIP-20DEC30-CDE'].candles,
    loaded['BTC-USD'].candles,
    loaded['ETP-20DEC30-CDE'].candles,
    loaded['ETH-USD'].candles,
    effrRecords,
    testStartSec,
    testEndSec,
    14,
    'daily168',
    false,
  );
  primaryCorrected110 = runScenario(
    btcCorr,
    ethCorr,
    loaded['BIP-20DEC30-CDE'].candles,
    loaded['BTC-USD'].candles,
    loaded['ETP-20DEC30-CDE'].candles,
    loaded['ETH-USD'].candles,
    effrRecords,
    testStartSec,
    testEndSec,
    110,
    'daily168',
    false,
  );
}

// Variants (reported but not deciding)
const alwaysIn50 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  50,
  'alwaysIn',
  false,
);
const alwaysIn14 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  14,
  'alwaysIn',
  false,
);
const alwaysIn110 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  110,
  'alwaysIn',
  false,
);

const hourly24_50 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  50,
  'hourly24',
  false,
);
const hourly24_14 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  14,
  'hourly24',
  false,
);
const hourly24_110 = runScenario(
  btcHourly,
  ethHourly,
  loaded['BIP-20DEC30-CDE'].candles,
  loaded['BTC-USD'].candles,
  loaded['ETP-20DEC30-CDE'].candles,
  loaded['ETH-USD'].candles,
  effrRecords,
  testStartSec,
  testEndSec,
  110,
  'hourly24',
  false,
);

// Verdict logic
const uncorrPass = primary50.combined.passRule;
const corrPass = primaryCorrected50 ? primaryCorrected50.combined.passRule : null;
let verdictStatus: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'PROVISIONAL_PASS' | 'PROVISIONAL_FAIL';
let verdictReason: string;
if (!correctionApplied) {
  verdictStatus = uncorrPass.passed ? 'PROVISIONAL_PASS' : 'PROVISIONAL_FAIL';
  verdictReason = `Provisional (uncorrected): published.jsonl has ${btcDistinctPublished} distinct BTC hours and ${ethDistinctPublished} distinct ETH hours (need >= ${CORRECTION_MIN_HOURS} matched hours per coin for correction).`;
} else if (corrPass && corrPass.passed !== uncorrPass.passed) {
  verdictStatus = 'INCONCLUSIVE';
  verdictReason = `Uncorrected (${uncorrPass.passed ? 'PASS' : 'FAIL'}) and corrected (${corrPass.passed ? 'PASS' : 'FAIL'}) disagree on pass/fail.`;
} else {
  verdictStatus = corrPass?.passed ? 'PASS' : 'FAIL';
  verdictReason = `Final (corrected with ${btcAlign0.matchedHours} BTC and ${ethAlign0.matchedHours} ETH published hours); corrected and uncorrected agree.`;
}

// Monthly rebuilt funding (test period + warm-up)
const monthlyTest = computeMonthlyFunding(btcHourly, ethHourly, testStartSec, testEndSec);
const monthlyWarmup = computeMonthlyFunding(btcHourly, ethHourly, warmupStartSec, testStartSec);

// Coverage summary
const summarizeRepeated = (series: readonly HourlyPoint[]) => {
  let warmupRep = 0;
  let testRep = 0;
  let testHours = 0;
  let sumBucketsTest = 0;
  for (const pt of series) {
    if (pt.hourEnd > warmupStartSec && pt.hourEnd <= testStartSec) {
      if (pt.repeated) warmupRep++;
    } else if (pt.hourEnd > testStartSec && pt.hourEnd <= testEndSec) {
      testHours++;
      sumBucketsTest += pt.validBuckets;
      if (pt.repeated) testRep++;
    }
  }
  return {
    warmupRepeatedHours: warmupRep,
    testRepeatedHours: testRep,
    testTotalHours: testHours,
    avgValidBucketsTest: testHours > 0 ? sumBucketsTest / testHours : 0,
  };
};

const coverage = {
  expectedWarmupDays: 7,
  expectedTestDays: (testEndSec - testStartSec) / SEC_PER_DAY,
  products: Object.fromEntries(
    PRODUCTS.map((p) => {
      const r = loaded[p];
      return [
        p,
        {
          daysPresent: r.daysPresent,
          warmupDaysPresent: r.warmupDaysPresent,
          testDaysPresent: r.testDaysPresent,
          totalMinutes: r.totalMinutes,
          warmupMinutes: r.warmupMinutes,
          testMinutes: r.testMinutes,
          zeroVolumeCandles: r.zeroVolumeCandles,
        },
      ];
    }),
  ),
  fundingRebuild: {
    btc: summarizeRepeated(btcHourly),
    eth: summarizeRepeated(ethHourly),
  },
};

const output = {
  meta: {
    generatedAt: new Date().toISOString(),
    dataDir: cli.dataDir,
    warmupStart: `${WARMUP_START_DATE}T00:00:00Z`,
    testStart: `${TEST_START_DATE}T00:00:00Z`,
    testEnd: `${cli.endDate}T00:00:00Z`,
    totalDays: (testEndSec - testStartSec) / SEC_PER_DAY,
    totalWeeks: (testEndSec - testStartSec) / SEC_PER_WEEK,
    effrObservations: effrRecords.length,
    conventions: {
      effrDayCount: `ACT/${EFFR_DAY_COUNT}`,
      costNotional: 'half of round-trip bps on quantity * (coinPrice + futurePrice) / 2 at entry and at exit',
      forcedClose: 'futureHourlyClose >= 1.25 * entryFuturePrice -> close at first dual candle >= hourEnd, re-entry blocked until next UTC day',
      executionWindow: '00:01..00:30 UTC inclusive, first minute with both candles, at open prices',
      endOfPeriodClose: 'closed at testEndSec using final hourly close marks (last candle < testEndSec) with exit costs',
    },
  },
  completeness,
  verdict: {
    status: verdictStatus,
    provisional: !correctionApplied,
    reason: verdictReason,
    uncorrectedPass: uncorrPass,
    correctedPass: corrPass,
  },
  correction: {
    thresholdHours: CORRECTION_MIN_HOURS,
    applied: correctionApplied,
    publishedLinesTotal: published.totalLines,
    publishedErrorLines: published.errorLines,
    btc: {
      distinctPublishedHours: btcDistinctPublished,
      alignAtT: btcAlign0,
      alignMinus1h: btcAlignM1,
      alignPlus1h: btcAlignP1,
    },
    eth: {
      distinctPublishedHours: ethDistinctPublished,
      alignAtT: ethAlign0,
      alignMinus1h: ethAlignM1,
      alignPlus1h: ethAlignP1,
    },
  },
  primary: {
    cost50bps: primary50,
    cost14bps: primary14,
    cost110bps: primary110,
  },
  primaryCorrected: correctionApplied
    ? {
        cost50bps: primaryCorrected50,
        cost14bps: primaryCorrected14,
        cost110bps: primaryCorrected110,
      }
    : null,
  variants: {
    alwaysIn: {
      cost50bps: alwaysIn50,
      cost14bps: alwaysIn14,
      cost110bps: alwaysIn110,
    },
    hourly24: {
      cost50bps: hourly24_50,
      cost14bps: hourly24_14,
      cost110bps: hourly24_110,
    },
  },
  monthlyRebuiltFunding: {
    warmup: monthlyWarmup,
    testPeriod: monthlyTest,
  },
  coverage,
};

const outFile = cli.explicitEnd
  ? join(cli.dataDir, `score-${cli.endDate}.json`)
  : join(cli.dataDir, 'score.json');
writeFileSync(outFile, JSON.stringify(output, null, 2) + '\n', 'utf8');
if (cli.explicitEnd && cli.endDate === DEFAULT_END_DATE) {
  writeFileSync(join(cli.dataDir, 'score.json'), JSON.stringify(output, null, 2) + '\n', 'utf8');
}

// Human-readable console report
const p = primary50.combined;
console.log(`VERDICT: ${verdictStatus}`);
console.log(`Reason: ${verdictReason}`);
console.log(
  `Period: ${TEST_START_DATE} to ${cli.endDate} (${output.meta.totalDays} days, ${output.meta.totalWeeks} weeks)`,
);
console.log('');
console.log('=== PRIMARY RULE (Daily 168h, Deciding: 50 bps) ===');
console.log(
  `  50 bps: yearly=${fmtPct(p.yearlyNetPct)}  t=${p.tStat.toFixed(2)}  H1=${fmtPct(p.firstHalfYearlyPct)}  H2=${fmtPct(p.secondHalfYearlyPct)}  entries=${p.entries}  forced=${p.forcedCloses}  timeIn=${(p.shareTimeOpen * 100).toFixed(1)}%  maxRise=${fmtPct(p.maxPriceRiseWhileShortPct)}  worstWk=${fmtPct(p.worstWeek.returnPct)} (${p.worstWeek.weekStart})`,
);
console.log(
  `  14 bps: yearly=${fmtPct(primary14.combined.yearlyNetPct)}  t=${primary14.combined.tStat.toFixed(2)}  H1=${fmtPct(primary14.combined.firstHalfYearlyPct)}  H2=${fmtPct(primary14.combined.secondHalfYearlyPct)}`,
);
console.log(
  ` 110 bps: yearly=${fmtPct(primary110.combined.yearlyNetPct)}  t=${primary110.combined.tStat.toFixed(2)}  H1=${fmtPct(primary110.combined.firstHalfYearlyPct)}  H2=${fmtPct(primary110.combined.secondHalfYearlyPct)}`,
);
console.log(
  `  Pass gates (50 bps): yearly>=4%:${uncorrPass.yearlyPass}  t>=2:${uncorrPass.tPass}  halves>0:${uncorrPass.halvesPass}  entries>=3:${uncorrPass.entriesPass}`,
);
console.log('');
console.log('=== EACH COIN ALONE (Primary 50 bps) ===');
console.log(
  `  BTC ($15,070): yearly=${fmtPct(primary50.btc.yearlyNetPct)}  t=${primary50.btc.tStat.toFixed(2)}  H1=${fmtPct(primary50.btc.firstHalfYearlyPct)}  H2=${fmtPct(primary50.btc.secondHalfYearlyPct)}  entries=${primary50.btc.entries}  forced=${primary50.btc.forcedCloses}  timeIn=${(primary50.btc.shareTimeOpen * 100).toFixed(1)}%  maxRise=${fmtPct(primary50.btc.maxPriceRiseWhileShortPct)}`,
);
console.log(
  `  ETH ($15,540): yearly=${fmtPct(primary50.eth.yearlyNetPct)}  t=${primary50.eth.tStat.toFixed(2)}  H1=${fmtPct(primary50.eth.firstHalfYearlyPct)}  H2=${fmtPct(primary50.eth.secondHalfYearlyPct)}  entries=${primary50.eth.entries}  forced=${primary50.eth.forcedCloses}  timeIn=${(primary50.eth.shareTimeOpen * 100).toFixed(1)}%  maxRise=${fmtPct(primary50.eth.maxPriceRiseWhileShortPct)}`,
);
console.log('');
console.log('=== REPORTED VARIANTS (50 bps, not deciding) ===');
console.log(
  `  Always-in:   yearly=${fmtPct(alwaysIn50.combined.yearlyNetPct)}  t=${alwaysIn50.combined.tStat.toFixed(2)}  H1=${fmtPct(alwaysIn50.combined.firstHalfYearlyPct)}  H2=${fmtPct(alwaysIn50.combined.secondHalfYearlyPct)}  entries=${alwaysIn50.combined.entries}  forced=${alwaysIn50.combined.forcedCloses}  maxRise=${fmtPct(alwaysIn50.combined.maxPriceRiseWhileShortPct)}`,
);
console.log(
  `  Hourly 24h:  yearly=${fmtPct(hourly24_50.combined.yearlyNetPct)}  t=${hourly24_50.combined.tStat.toFixed(2)}  H1=${fmtPct(hourly24_50.combined.firstHalfYearlyPct)}  H2=${fmtPct(hourly24_50.combined.secondHalfYearlyPct)}  entries=${hourly24_50.combined.entries}  forced=${hourly24_50.combined.forcedCloses}  timeIn=${(hourly24_50.combined.shareTimeOpen * 100).toFixed(1)}%`,
);
console.log('');
console.log('=== PUBLISHED FUNDING ALIGNMENT & CORRECTION ===');
console.log(`  BTC distinct hours: ${btcDistinctPublished} (need ${CORRECTION_MIN_HOURS})`);
console.log(`    ${fmtAlign('hour ending at T (used)', btcAlign0)}`);
console.log(`    ${fmtAlign('hour ending at T - 1h ', btcAlignM1)}`);
console.log(`    ${fmtAlign('hour ending at T + 1h ', btcAlignP1)}`);
console.log(`  ETH distinct hours: ${ethDistinctPublished} (need ${CORRECTION_MIN_HOURS})`);
console.log(`    ${fmtAlign('hour ending at T (used)', ethAlign0)}`);
console.log(`    ${fmtAlign('hour ending at T - 1h ', ethAlignM1)}`);
console.log(`    ${fmtAlign('hour ending at T + 1h ', ethAlignP1)}`);
console.log('');
console.log('=== COVERAGE ===');
for (const prod of PRODUCTS) {
  const c = coverage.products[prod];
  console.log(
    `  ${prod.padEnd(16)} days=${c.daysPresent} (warmup=${c.warmupDaysPresent}/7, test=${c.testDaysPresent}/${coverage.expectedTestDays})  testMin=${c.testMinutes}`,
  );
}
console.log(
  `  Repeated hours (test): BTC=${coverage.fundingRebuild.btc.testRepeatedHours}/${coverage.fundingRebuild.btc.testTotalHours}  ETH=${coverage.fundingRebuild.eth.testRepeatedHours}/${coverage.fundingRebuild.eth.testTotalHours}`,
);
console.log('');
console.log(`Wrote ${outFile}`);
