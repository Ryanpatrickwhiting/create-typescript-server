/**
 * Offline scorer for Test F: "favourites in live esports map markets, at quoted prices"
 * (research/reports/predeclared-2026-12-08-makers.md).
 *
 * Reads ONLY the frozen local files under --data-dir (sample.json, candles.jsonl,
 * fetch-status.json, request-budget.json). Makes zero network requests.
 * Writes <dataDir>/score.json and prints a concise summary.
 *
 * Usage (from research/):
 *   node --import tsx scripts/esports-fav/score.ts [--data-dir C:/Users/Ryanp/Projects/research-ideas-data/esports-fav]
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildMinuteSeries,
  computeClusteredSummary,
  computeTradeOutcome,
  CUT1_BAND_65_84_CONFIG,
  CUT2_SAME_MINUTE_CLOSE_CONFIG,
  CUT3_HIGH_VOL_UP_CONFIG,
  CUT5_BEFORE_START_CONFIG,
  dollarsToBp,
  evaluateTestFVerdict,
  findFirstEntry,
  parseEventTicker,
  PRIMARY_CONFIG,
  TARGET_SERIES,
  type ClusteredSummary,
  type EntryMatch,
  type EntryObservation,
  type MinuteBar,
  type StrategyConfig,
  type TargetSeries,
} from "../../src/esportsfav/rules.js";
import type { CandleRecord, FrozenSample } from "./fetch.js";

const DEFAULT_DATA_DIR = "C:/Users/Ryanp/Projects/research-ideas-data/esports-fav";
const PROGRESS_LOG =
  "C:/Users/Ryanp/Projects/create-typescript-server/.holding/esports-fav-progress.log";

const argv = process.argv.slice(2);
const argVal = (flag: string, fallback: string): string => {
  const idx = argv.indexOf(`--${flag}`);
  return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : fallback;
};
const dataDir = argVal("data-dir", DEFAULT_DATA_DIR);

function logProgress(step: string, status: string): void {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const line = `${hh}:${mm}:${ss} ${step} ${status}\n`;
  try {
    appendFileSync(PROGRESS_LOG, line, "utf8");
  } catch {
    // ignore
  }
}

interface ScoredEntry {
  series: TargetSeries;
  eventTicker: string;
  match: string;
  mapNumber: number;
  ticker: string;
  result: "yes" | "no";
  openTime: string;
  closeTime: string;
  scheduledStartUtc: number;
  entryMatch: EntryMatch;
  settlement: number;
  entryPrice: number;
  fee: number;
  netResult: number;
  won: boolean;
  bars: MinuteBar[];
}

interface CutRunResult {
  overall: ClusteredSummary;
  bySeries: Record<TargetSeries, ClusteredSummary>;
  diagnostics: {
    marketsEvaluated: number;
    marketsWithEmptySeries: number;
    entriesWithCarriedEntryBar: number;
    entriesWithCarriedSignalBar: number;
    entriesAfterSkippedAboveCap: number;
    eventsWithTwoEntries: number;
  };
}

function toObs(e: ScoredEntry): EntryObservation {
  return {
    cluster: e.match,
    netResult: e.netResult,
    entryPrice: e.entryPrice,
    fee: e.fee,
    won: e.won,
  };
}

function runStrategy(
  records: readonly { rec: CandleRecord; mapNumber: number; bars: MinuteBar[] }[],
  config: StrategyConfig,
): { entries: ScoredEntry[]; summary: CutRunResult } {
  const entries: ScoredEntry[] = [];
  let marketsWithEmptySeries = 0;
  let entriesWithCarriedEntryBar = 0;
  let entriesWithCarriedSignalBar = 0;
  let entriesAfterSkippedAboveCap = 0;
  const entriesPerEvent = new Map<string, number>();

  for (const item of records) {
    if (item.bars.length === 0) {
      marketsWithEmptySeries++;
      continue;
    }
    const found = findFirstEntry(item.bars, item.rec.scheduledStartUtc, config);
    if (!found) continue;

    const outcome = computeTradeOutcome(found.entryPrice, item.rec.result);
    if (found.entryBar.carried) entriesWithCarriedEntryBar++;
    if (found.signalBar.carried) entriesWithCarriedSignalBar++;
    if (found.skippedSignalsAboveCap > 0) entriesAfterSkippedAboveCap++;
    entriesPerEvent.set(item.rec.eventTicker, (entriesPerEvent.get(item.rec.eventTicker) ?? 0) + 1);

    entries.push({
      series: item.rec.series,
      eventTicker: item.rec.eventTicker,
      match: item.rec.match,
      mapNumber: item.mapNumber,
      ticker: item.rec.ticker,
      result: item.rec.result,
      openTime: item.rec.openTime,
      closeTime: item.rec.closeTime,
      scheduledStartUtc: item.rec.scheduledStartUtc,
      entryMatch: found,
      settlement: outcome.settlement,
      entryPrice: outcome.entryPrice,
      fee: outcome.fee,
      netResult: outcome.netResult,
      won: outcome.won,
      bars: item.bars,
    });
  }

  const bySeries = {} as Record<TargetSeries, ClusteredSummary>;
  for (const s of TARGET_SERIES) {
    bySeries[s] = computeClusteredSummary(entries.filter((e) => e.series === s).map(toObs));
  }
  const overall = computeClusteredSummary(entries.map(toObs));
  const eventsWithTwoEntries = [...entriesPerEvent.values()].filter((c) => c >= 2).length;

  return {
    entries,
    summary: {
      overall,
      bySeries,
      diagnostics: {
        marketsEvaluated: records.length,
        marketsWithEmptySeries,
        entriesWithCarriedEntryBar,
        entriesWithCarriedSignalBar,
        entriesAfterSkippedAboveCap,
        eventsWithTwoEntries,
      },
    },
  };
}

interface HandCheckEntry {
  label: string;
  series: TargetSeries;
  eventTicker: string;
  match: string;
  mapNumber: number;
  ticker: string;
  result: "yes" | "no";
  openTime: string;
  closeTime: string;
  scheduledStartUtc: number;
  scheduledStartIso: string;
  signalEndTs: number;
  signalEndIso: string;
  entryEndTs: number;
  entryEndIso: string;
  skippedSignalsAboveCap: number;
  entryPrice: number;
  fee: number;
  settlement: number;
  netResult: number;
  netResultCents: number;
  surroundingMinutes: {
    offsetFromSignal: number;
    endTs: number;
    endIso: string;
    carried: boolean;
    bidClose: number;
    askClose: number;
    askHigh: number;
    spread: number;
    volume: number;
    priceOpen: number | null;
    priceClose: number | null;
  }[];
}

function buildHandCheck(label: string, e: ScoredEntry): HandCheckEntry {
  const startIdx = Math.max(0, e.entryMatch.signalIndex - 2);
  const endIdx = Math.min(e.bars.length - 1, e.entryMatch.entryIndex + 2);
  const surroundingMinutes = [];
  for (let i = startIdx; i <= endIdx; i++) {
    const b = e.bars[i];
    surroundingMinutes.push({
      offsetFromSignal: i - e.entryMatch.signalIndex,
      endTs: b.endTs,
      endIso: new Date(b.endTs * 1000).toISOString(),
      carried: b.carried,
      bidClose: b.bidClose,
      askClose: b.askClose,
      askHigh: b.askHigh,
      spread: Number((b.askClose - b.bidClose).toFixed(4)),
      volume: b.volume,
      priceOpen: b.priceOpen,
      priceClose: b.priceClose,
    });
  }

  return {
    label,
    series: e.series,
    eventTicker: e.eventTicker,
    match: e.match,
    mapNumber: e.mapNumber,
    ticker: e.ticker,
    result: e.result,
    openTime: e.openTime,
    closeTime: e.closeTime,
    scheduledStartUtc: e.scheduledStartUtc,
    scheduledStartIso: new Date(e.scheduledStartUtc * 1000).toISOString(),
    signalEndTs: e.entryMatch.signalBar.endTs,
    signalEndIso: new Date(e.entryMatch.signalBar.endTs * 1000).toISOString(),
    entryEndTs: e.entryMatch.entryBar.endTs,
    entryEndIso: new Date(e.entryMatch.entryBar.endTs * 1000).toISOString(),
    skippedSignalsAboveCap: e.entryMatch.skippedSignalsAboveCap,
    entryPrice: e.entryPrice,
    fee: e.fee,
    settlement: e.settlement,
    netResult: Number(e.netResult.toFixed(6)),
    netResultCents: Number((e.netResult * 100).toFixed(4)),
    surroundingMinutes,
  };
}

function pickHandChecks(entries: readonly ScoredEntry[]): HandCheckEntry[] {
  const picked: { label: string; entry: ScoredEntry }[] = [];
  const usedTickers = new Set<string>();

  const pick = (label: string, pred: (e: ScoredEntry) => boolean) => {
    const found = entries.find((e) => !usedTickers.has(e.ticker) && pred(e));
    if (found) {
      usedTickers.add(found.ticker);
      picked.push({ label, entry: found });
    }
  };

  // 1. A KXCS2MAP winning entry (prefer active t+1 bar with askHigh > askClose to show highest-ask rule)
  pick(
    "KXCS2MAP win (active t+1 bar)",
    (e) =>
      e.series === "KXCS2MAP" &&
      e.won &&
      !e.entryMatch.entryBar.carried &&
      dollarsToBp(e.entryMatch.entryBar.askHigh) > dollarsToBp(e.entryMatch.entryBar.askClose),
  );
  if (picked.length < 1) {
    pick("KXCS2MAP win", (e) => e.series === "KXCS2MAP" && e.won);
  }

  // 2. A KXDOTA2MAP entry with a carried-forward t+1 minute or skipped >0.96 signal
  pick(
    "KXDOTA2MAP entry (carried-forward t+1)",
    (e) => e.series === "KXDOTA2MAP" && e.entryMatch.entryBar.carried,
  );
  if (picked.length < 2) {
    pick("KXDOTA2MAP entry", (e) => e.series === "KXDOTA2MAP");
  }

  // 3. A losing entry (prefer one that also skipped an earlier >0.96 signal, else any loss)
  pick("Losing entry (after >0.96 cap skip)", (e) => !e.won && e.entryMatch.skippedSignalsAboveCap > 0);
  if (picked.length < 3) {
    pick("Losing entry", (e) => !e.won);
  }

  // Fill up to 3 if any slot is still open
  while (picked.length < 3 && picked.length < entries.length) {
    pick(`Additional entry #${picked.length + 1}`, () => true);
  }

  return picked.map((p) => buildHandCheck(p.label, p.entry));
}

function main(): void {
  const samplePath = join(dataDir, "sample.json");
  const candlesPath = join(dataDir, "candles.jsonl");
  const statusPath = join(dataDir, "fetch-status.json");
  const budgetPath = join(dataDir, "request-budget.json");
  const scorePath = join(dataDir, "score.json");

  if (!existsSync(samplePath)) throw new Error(`Missing ${samplePath}`);
  if (!existsSync(candlesPath)) throw new Error(`Missing ${candlesPath}`);

  const sample = JSON.parse(readFileSync(samplePath, "utf8")) as FrozenSample;
  const fetchStatus = existsSync(statusPath)
    ? JSON.parse(readFileSync(statusPath, "utf8"))
    : null;
  const requestBudget = existsSync(budgetPath)
    ? JSON.parse(readFileSync(budgetPath, "utf8"))
    : null;

  // Map sample tickers to verify membership and avoid duplicate lines if resumed mid-write
  const sampleTickers = new Set<string>();
  const mapNumberByEvent = new Map<string, number>();
  for (const ev of sample.events) {
    mapNumberByEvent.set(ev.eventTicker, ev.mapNumber);
    for (const m of ev.markets) {
      sampleTickers.add(m.ticker);
    }
  }

  const byTicker = new Map<string, CandleRecord>();
  const rawLines = readFileSync(candlesPath, "utf8").split("\n");
  for (const line of rawLines) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line) as CandleRecord;
    if (!sampleTickers.has(rec.ticker)) continue;
    byTicker.set(rec.ticker, rec);
  }

  const completeSample =
    byTicker.size === sampleTickers.size &&
    (fetchStatus === null || fetchStatus.completed === true);

  // Build dense carry-forward minute series once per market
  const prepared: { rec: CandleRecord; mapNumber: number; bars: MinuteBar[] }[] = [];
  for (const ev of sample.events) {
    for (const m of ev.markets) {
      const rec = byTicker.get(m.ticker);
      if (!rec) continue;
      const closeTsSec = Math.floor(Date.parse(rec.closeTime) / 1000);
      const bars = buildMinuteSeries(rec.candles, closeTsSec);
      const mapNumber =
        mapNumberByEvent.get(rec.eventTicker) ??
        parseEventTicker(rec.eventTicker)?.mapNumber ??
        0;
      prepared.push({ rec, mapNumber, bars });
    }
  }

  // Primary strategy
  const primaryRun = runStrategy(prepared, PRIMARY_CONFIG);
  const verdict = evaluateTestFVerdict(primaryRun.summary.overall, primaryRun.summary.bySeries);

  // Cut (1): 0.65..0.84 signal band, 0.86 entry cap
  const cut1 = runStrategy(prepared, CUT1_BAND_65_84_CONFIG).summary;

  // Cut (2): entry at closing ask of minute t
  const cut2 = runStrategy(prepared, CUT2_SAME_MINUTE_CLOSE_CONFIG).summary;

  // Cut (3): volume >= 500 and priceClose > priceOpen in signal minute t
  const cut3 = runStrategy(prepared, CUT3_HIGH_VOL_UP_CONFIG).summary;

  // Cut (4): breakdowns of primary entries by series, map number, and entry price
  const mapNumbers = [...new Set(primaryRun.entries.map((e) => e.mapNumber))].sort((a, b) => a - b);
  const cut4ByMapNumber: Record<string, ClusteredSummary> = {};
  for (const mn of mapNumbers) {
    cut4ByMapNumber[`map_${mn}`] = computeClusteredSummary(
      primaryRun.entries.filter((e) => e.mapNumber === mn).map(toObs),
    );
  }

  const cut4ByEntryPrice: Record<string, ClusteredSummary> = {
    below_0_85: computeClusteredSummary(
      primaryRun.entries.filter((e) => dollarsToBp(e.entryPrice) < 8_500).map(toObs),
    ),
    "0.85_to_0.89": computeClusteredSummary(
      primaryRun.entries
        .filter((e) => {
          const bp = dollarsToBp(e.entryPrice);
          return bp >= 8_500 && bp <= 8_900;
        })
        .map(toObs),
    ),
    "0.90_to_0.96": computeClusteredSummary(
      primaryRun.entries
        .filter((e) => {
          const bp = dollarsToBp(e.entryPrice);
          return bp >= 9_000 && bp <= 9_600;
        })
        .map(toObs),
    ),
  };

  // Cut (5): signals before scheduled start
  const cut5 = runStrategy(prepared, CUT5_BEFORE_START_CONFIG).summary;

  // Hand-checks
  const handChecks = pickHandChecks(primaryRun.entries);

  const output = {
    scoredAt: new Date().toISOString(),
    completeSample,
    marketsExpected: sampleTickers.size,
    marketsScored: prepared.length,
    sampleFunnels: sample.funnels,
    totalEventsTaken: sample.totalEventsTaken,
    totalMarketsTaken: sample.totalMarketsTaken,
    verdict,
    primary: primaryRun.summary,
    cuts: {
      cut1_band_65_84_cap_86: cut1,
      cut2_same_minute_t_close: cut2,
      cut3_vol500_up_bar: cut3,
      cut4_primary_breakdowns: {
        bySeries: primaryRun.summary.bySeries,
        byMapNumber: cut4ByMapNumber,
        byEntryPrice: cut4ByEntryPrice,
      },
      cut5_before_scheduled_start: cut5,
    },
    handChecks,
    fetchStatus,
    requestBudget,
  };

  writeFileSync(scorePath, JSON.stringify(output, null, 2));
  logProgress(
    "score",
    `verdict=${verdict.verdict} complete=${completeSample} entries=${primaryRun.summary.overall.entries} matches=${primaryRun.summary.overall.matches} meanCents=${Number.isFinite(primaryRun.summary.overall.meanResultCents) ? primaryRun.summary.overall.meanResultCents.toFixed(3) : "NaN"} t=${Number.isFinite(primaryRun.summary.overall.tStat) ? primaryRun.summary.overall.tStat.toFixed(2) : "NaN"}`,
  );

  process.stdout.write(
    JSON.stringify(
      {
        completeSample,
        marketsExpected: output.marketsExpected,
        marketsScored: output.marketsScored,
        verdict: output.verdict,
        primaryOverall: output.primary.overall,
        primaryBySeries: output.primary.bySeries,
        scorePath,
      },
      null,
      2,
    ) + "\n",
  );
}

main();
