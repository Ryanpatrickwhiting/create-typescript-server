/**
 * Scorer for Test S (research/reports/predeclared-2026-12-08-makers.md).
 *
 * Reads frozen <dataDir>/sample.json, <dataDir>/markets.jsonl, <dataDir>/request-budget.json,
 * and <dataDir>/fetch-status.json, applies the exact pre-declared selection and confirmation
 * rules from src/makerscale/rules.ts, and writes <dataDir>/score.json.
 *
 * Usage (from research/):
 *   node --import tsx scripts/maker-scale/score.ts <data dir>
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  computeClusteredStats,
  evaluateTestSVerdict,
  isSelectedInDiscovery,
  PRICE_BANDS,
  SECONDARY_POOLED_BANDS,
  type ClusteredCellStats,
  type EventAggregateInput,
  type PriceBand,
  type SelectedCellConfirmation,
  type SizeClass,
  type StudyPeriod,
} from "../../src/makerscale/rules.js";
import type { FrozenSample, MarketAggregateRecord } from "./fetch.js";

function parseDataDir(): string {
  const args = process.argv.slice(2);
  const flagIdx = args.indexOf("--data-dir");
  if (flagIdx >= 0 && flagIdx + 1 < args.length) return resolve(args[flagIdx + 1]);
  const positional = args.find((a) => !a.startsWith("-"));
  if (positional) return resolve(positional);
  return resolve("C:/Users/Ryanp/Projects/research-ideas-data/maker-scale");
}

function addToEventMap(
  map: Map<string, EventAggregateInput>,
  eventTicker: string,
  trades: number,
  contracts: number,
  makerPnlUsd: number,
  takerNotionalUsd: number,
  takerWinContracts: number,
): void {
  if (!(contracts > 0)) return;
  const cur = map.get(eventTicker);
  if (cur) {
    cur.trades += trades;
    cur.contracts += contracts;
    cur.makerPnlUsd += makerPnlUsd;
    cur.takerNotionalUsd = (cur.takerNotionalUsd ?? 0) + takerNotionalUsd;
    cur.takerWinContracts = (cur.takerWinContracts ?? 0) + takerWinContracts;
  } else {
    map.set(eventTicker, {
      eventTicker,
      trades,
      contracts,
      makerPnlUsd,
      takerNotionalUsd,
      takerWinContracts,
    });
  }
}

function statsFromMap(map: Map<string, EventAggregateInput> | undefined): ClusteredCellStats {
  if (!map || map.size === 0) return computeClusteredStats([]);
  return computeClusteredStats([...map.values()]);
}

function fmtCents(v: number): string {
  return Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(3)}c` : "NaN";
}

function fmtT(v: number): string {
  if (v === Infinity) return "+Inf";
  if (v === -Infinity) return "-Inf";
  return Number.isFinite(v) ? v.toFixed(2) : "NaN";
}

function main(): void {
  const dataDir = parseDataDir();
  const samplePath = join(dataDir, "sample.json");
  const marketsPath = join(dataDir, "markets.jsonl");
  const budgetPath = join(dataDir, "request-budget.json");
  const statusPath = join(dataDir, "fetch-status.json");

  if (!existsSync(samplePath)) {
    throw new Error(`Missing frozen sample file: ${samplePath}`);
  }
  if (!existsSync(marketsPath)) {
    throw new Error(`Missing market aggregates file: ${marketsPath}`);
  }

  const sample = JSON.parse(readFileSync(samplePath, "utf8")) as FrozenSample;
  const budget = existsSync(budgetPath) ? JSON.parse(readFileSync(budgetPath, "utf8")) : null;
  const fetchStatus = existsSync(statusPath) ? JSON.parse(readFileSync(statusPath, "utf8")) : null;

  // Load market aggregates (dedupe by ticker if resumed twice, keep latest)
  const rawMarketMap = new Map<string, MarketAggregateRecord>();
  const lines = readFileSync(marketsPath, "utf8").split("\n").filter(Boolean);
  for (const line of lines) {
    const rec = JSON.parse(line) as MarketAggregateRecord;
    rawMarketMap.set(rec.ticker, rec);
  }

  // Determine complete events vs partial events (if budget stopped mid-event)
  const completeEventKeys = new Set<string>(); // `${series}|${period}|${eventTicker}`
  const partialEvents: { series: string; period: StudyPeriod; eventTicker: string; fetchedMarkets: number; plannedMarkets: number }[] = [];

  let eventsPlannedDiscovery = 0;
  let eventsPlannedConfirmation = 0;
  let eventsFetchedDiscovery = 0;
  let eventsFetchedConfirmation = 0;
  let marketsPlanned = 0;
  let seriesFullyFetched = 0;
  let seriesPartiallyFetched = 0;
  let seriesNotFetched = 0;

  const seriesMetaByTicker = new Map<string, { rank: number; category: string; frequency: string; feeMultiplier: number }>();
  const perSeriesCoverage: Record<string, unknown>[] = [];

  // Collect all valid records belonging to COMPLETE events in sample.top40
  const completeMarketRecords: MarketAggregateRecord[] = [];

  for (const ser of sample.top40) {
    seriesMetaByTicker.set(ser.series, {
      rank: ser.rank,
      category: ser.category,
      frequency: ser.frequency,
      feeMultiplier: ser.feeMultiplier,
    });

    eventsPlannedDiscovery += ser.discoveryEvents.length;
    eventsPlannedConfirmation += ser.confirmationEvents.length;
    marketsPlanned += ser.selectedMarketsCount;

    let serDiscFetched = 0;
    let serConfFetched = 0;
    let serMktsFetched = 0;
    let serMktsTrunc = 0;
    let serTrades = 0;
    let serContracts = 0;
    let serPnl = 0;

    const periods: [StudyPeriod, typeof ser.discoveryEvents][] = [
      ["discovery", ser.discoveryEvents],
      ["confirmation", ser.confirmationEvents],
    ];

    for (const [period, events] of periods) {
      for (const ev of events) {
        const fetchedForEv: MarketAggregateRecord[] = [];
        for (const m of ev.markets) {
          const rec = rawMarketMap.get(m.ticker);
          if (rec) fetchedForEv.push(rec);
        }
        if (fetchedForEv.length === ev.markets.length && ev.markets.length > 0) {
          completeEventKeys.add(`${ser.series}|${period}|${ev.eventTicker}`);
          if (period === "discovery") {
            eventsFetchedDiscovery++;
            serDiscFetched++;
          } else {
            eventsFetchedConfirmation++;
            serConfFetched++;
          }
          for (const rec of fetchedForEv) {
            completeMarketRecords.push(rec);
            serMktsFetched++;
            if (rec.truncated) serMktsTrunc++;
            serTrades += rec.tradesCount;
            serContracts += rec.contracts;
            serPnl += rec.makerPnlUsd;
          }
        } else if (fetchedForEv.length > 0) {
          partialEvents.push({
            series: ser.series,
            period,
            eventTicker: ev.eventTicker,
            fetchedMarkets: fetchedForEv.length,
            plannedMarkets: ev.markets.length,
          });
        }
      }
    }

    const totalPlannedEv = ser.discoveryEvents.length + ser.confirmationEvents.length;
    const totalFetchedEv = serDiscFetched + serConfFetched;
    if (totalFetchedEv === totalPlannedEv && totalPlannedEv > 0) seriesFullyFetched++;
    else if (totalFetchedEv > 0) seriesPartiallyFetched++;
    else seriesNotFetched++;

    perSeriesCoverage.push({
      rank: ser.rank,
      series: ser.series,
      category: ser.category,
      frequency: ser.frequency,
      feeMultiplier: ser.feeMultiplier,
      discoveryEventsTotal: ser.discoveryEventsTotal,
      confirmationEventsTotal: ser.confirmationEventsTotal,
      totalEventsInWindow: ser.totalEventsInWindow,
      discoveryEventsSelected: ser.discoveryEvents.length,
      confirmationEventsSelected: ser.confirmationEvents.length,
      discoveryEventsFetched: serDiscFetched,
      confirmationEventsFetched: serConfFetched,
      marketsPlanned: ser.selectedMarketsCount,
      marketsFetched: serMktsFetched,
      marketsTruncated: serMktsTrunc,
      trades: serTrades,
      contracts: serContracts,
      makerPnlUsd: serPnl,
      meanCents: serContracts > 0 ? (serPnl / serContracts) * 100 : null,
      complete: totalFetchedEv === totalPlannedEv,
    });
  }

  // ---------- Accumulate event-level aggregates for primary & secondary cuts ----------

  // Primary cells: `${series}|${band}` -> period -> eventTicker -> EventAggregateInput
  const cellEventMaps = new Map<string, Record<StudyPeriod, Map<string, EventAggregateInput>>>();
  const cellTruncCounts = new Map<string, Record<StudyPeriod, number>>();

  // Secondary 1: pooled by period x band (and "all", and "1-15")
  const pooledBandMaps: Record<StudyPeriod, Record<PriceBand | "all" | "1-15", Map<string, EventAggregateInput>>> = {
    discovery: {
      "1-5": new Map(),
      "6-15": new Map(),
      "16-35": new Map(),
      "36-64": new Map(),
      "65-84": new Map(),
      "85-94": new Map(),
      "95-99": new Map(),
      "1-15": new Map(),
      all: new Map(),
    },
    confirmation: {
      "1-5": new Map(),
      "6-15": new Map(),
      "16-35": new Map(),
      "36-64": new Map(),
      "65-84": new Map(),
      "85-94": new Map(),
      "95-99": new Map(),
      "1-15": new Map(),
      all: new Map(),
    },
  };

  // Secondary 2: trade size class ("small" < 500 vs "large" >= 500) by period x band (and "all", "1-15")
  const sizeBandMaps: Record<
    StudyPeriod,
    Record<SizeClass, Record<PriceBand | "all" | "1-15", Map<string, EventAggregateInput>>>
  > = {
    discovery: {
      small: {
        "1-5": new Map(), "6-15": new Map(), "16-35": new Map(), "36-64": new Map(),
        "65-84": new Map(), "85-94": new Map(), "95-99": new Map(), "1-15": new Map(), all: new Map(),
      },
      large: {
        "1-5": new Map(), "6-15": new Map(), "16-35": new Map(), "36-64": new Map(),
        "65-84": new Map(), "85-94": new Map(), "95-99": new Map(), "1-15": new Map(), all: new Map(),
      },
    },
    confirmation: {
      small: {
        "1-5": new Map(), "6-15": new Map(), "16-35": new Map(), "36-64": new Map(),
        "65-84": new Map(), "85-94": new Map(), "95-99": new Map(), "1-15": new Map(), all: new Map(),
      },
      large: {
        "1-5": new Map(), "6-15": new Map(), "16-35": new Map(), "36-64": new Map(),
        "65-84": new Map(), "85-94": new Map(), "95-99": new Map(), "1-15": new Map(), all: new Map(),
      },
    },
  };

  // Summary counters
  let marketsSkippedZeroVolume = 0;
  let marketsWithErrors = 0;
  let marketsTruncated = 0;
  let marketsTruncatedDiscovery = 0;
  let marketsTruncatedConfirmation = 0;
  let discoveryTrades = 0;
  let confirmationTrades = 0;
  let discoveryContracts = 0;
  let confirmationContracts = 0;
  let discoveryMakerPnlUsd = 0;
  let confirmationMakerPnlUsd = 0;
  let subCentLt1cContracts = 0;
  let subCentGt99cContracts = 0;
  let invalidTradesSkipped = 0;
  const eventsWithTradesDiscovery = new Set<string>();
  const eventsWithTradesConfirmation = new Set<string>();

  for (const m of completeMarketRecords) {
    if (m.skippedZeroVolume) marketsSkippedZeroVolume++;
    if (m.error) marketsWithErrors++;
    if (m.truncated) {
      marketsTruncated++;
      if (m.period === "discovery") marketsTruncatedDiscovery++;
      else marketsTruncatedConfirmation++;
    }
    subCentLt1cContracts += m.subCentLt1cContracts ?? 0;
    subCentGt99cContracts += m.subCentGt99cContracts ?? 0;
    invalidTradesSkipped += m.invalidTradesSkipped ?? 0;

    if (m.period === "discovery") {
      discoveryTrades += m.tradesCount;
      discoveryContracts += m.contracts;
      discoveryMakerPnlUsd += m.makerPnlUsd;
      if (m.contracts > 0) eventsWithTradesDiscovery.add(m.eventTicker);
    } else {
      confirmationTrades += m.tradesCount;
      confirmationContracts += m.contracts;
      confirmationMakerPnlUsd += m.makerPnlUsd;
      if (m.contracts > 0) eventsWithTradesConfirmation.add(m.eventTicker);
    }

    for (const band of PRICE_BANDS) {
      const cellKey = `${m.series}|${band}`;
      const small = m.byBandSize[band]?.small;
      const large = m.byBandSize[band]?.large;
      const bTrades = (small?.trades ?? 0) + (large?.trades ?? 0);
      const bContracts = (small?.contracts ?? 0) + (large?.contracts ?? 0);
      const bPnl = (small?.makerPnlUsd ?? 0) + (large?.makerPnlUsd ?? 0);
      const bNotional = (small?.takerNotionalUsd ?? 0) + (large?.takerNotionalUsd ?? 0);
      const bWins = (small?.takerWinContracts ?? 0) + (large?.takerWinContracts ?? 0);

      if (bContracts > 0) {
        let cmap = cellEventMaps.get(cellKey);
        if (!cmap) {
          cmap = { discovery: new Map(), confirmation: new Map() };
          cellEventMaps.set(cellKey, cmap);
        }
        addToEventMap(cmap[m.period], m.eventTicker, bTrades, bContracts, bPnl, bNotional, bWins);

        if (m.truncated) {
          const tc = cellTruncCounts.get(cellKey) ?? { discovery: 0, confirmation: 0 };
          tc[m.period]++;
          cellTruncCounts.set(cellKey, tc);
        }

        addToEventMap(pooledBandMaps[m.period][band], m.eventTicker, bTrades, bContracts, bPnl, bNotional, bWins);
        addToEventMap(pooledBandMaps[m.period].all, m.eventTicker, bTrades, bContracts, bPnl, bNotional, bWins);
        if (band === "1-5" || band === "6-15") {
          addToEventMap(pooledBandMaps[m.period]["1-15"], m.eventTicker, bTrades, bContracts, bPnl, bNotional, bWins);
        }
      }

      for (const sc of ["small", "large"] as SizeClass[]) {
        const sObj = m.byBandSize[band]?.[sc];
        if (sObj && sObj.contracts > 0) {
          addToEventMap(
            sizeBandMaps[m.period][sc][band],
            m.eventTicker,
            sObj.trades,
            sObj.contracts,
            sObj.makerPnlUsd,
            sObj.takerNotionalUsd,
            sObj.takerWinContracts,
          );
          addToEventMap(
            sizeBandMaps[m.period][sc].all,
            m.eventTicker,
            sObj.trades,
            sObj.contracts,
            sObj.makerPnlUsd,
            sObj.takerNotionalUsd,
            sObj.takerWinContracts,
          );
          if (band === "1-5" || band === "6-15") {
            addToEventMap(
              sizeBandMaps[m.period][sc]["1-15"],
              m.eventTicker,
              sObj.trades,
              sObj.contracts,
              sObj.makerPnlUsd,
              sObj.takerNotionalUsd,
              sObj.takerWinContracts,
            );
          }
        }
      }
    }
  }

  // ---------- Evaluate discovery cells & selection ----------

  const allEvaluatedCells: {
    series: string;
    rank: number;
    category: string;
    band: PriceBand;
    selected: boolean;
    meetsEventAndContractFloor: boolean;
    discovery: ClusteredCellStats;
    confirmation: ClusteredCellStats;
    truncatedMarketsDiscovery: number;
    truncatedMarketsConfirmation: number;
  }[] = [];

  for (const [cellKey, periodMaps] of cellEventMaps.entries()) {
    const [series, band] = cellKey.split("|") as [string, PriceBand];
    const disc = statsFromMap(periodMaps.discovery);
    if (disc.contracts <= 0) continue;
    const conf = statsFromMap(periodMaps.confirmation);
    const selected = isSelectedInDiscovery(disc);
    const meetsFloor = disc.events >= 20 && disc.contracts >= 5_000;
    const sm = seriesMetaByTicker.get(series);
    const tc = cellTruncCounts.get(cellKey) ?? { discovery: 0, confirmation: 0 };

    allEvaluatedCells.push({
      series,
      rank: sm?.rank ?? 999,
      category: sm?.category ?? "",
      band,
      selected,
      meetsEventAndContractFloor: meetsFloor,
      discovery: disc,
      confirmation: conf,
      truncatedMarketsDiscovery: tc.discovery,
      truncatedMarketsConfirmation: tc.confirmation,
    });
  }

  allEvaluatedCells.sort((a, b) => {
    const ta = Number.isFinite(a.discovery.tStat) ? a.discovery.tStat : a.discovery.tStat > 0 ? 1e9 : -1e9;
    const tb = Number.isFinite(b.discovery.tStat) ? b.discovery.tStat : b.discovery.tStat > 0 ? 1e9 : -1e9;
    if (tb !== ta) return tb - ta;
    return b.discovery.meanCents - a.discovery.meanCents;
  });

  const selectedCellRows = allEvaluatedCells.filter((c) => c.selected);
  const selectedKeySet = new Set(selectedCellRows.map((c) => `${c.series}|${c.band}`));

  // ---------- Pooled confirmation over selected cells (clustered by event_ticker!) ----------

  const pooledSelectedDiscMap = new Map<string, EventAggregateInput>();
  const pooledSelectedConfMap = new Map<string, EventAggregateInput>();
  const pooledSelectedConfNonTruncMap = new Map<string, EventAggregateInput>();
  const pooledSelectedSizeMaps: Record<StudyPeriod, Record<SizeClass, Map<string, EventAggregateInput>>> = {
    discovery: { small: new Map(), large: new Map() },
    confirmation: { small: new Map(), large: new Map() },
  };

  for (const m of completeMarketRecords) {
    for (const band of PRICE_BANDS) {
      if (!selectedKeySet.has(`${m.series}|${band}`)) continue;
      const small = m.byBandSize[band]?.small;
      const large = m.byBandSize[band]?.large;
      const bTrades = (small?.trades ?? 0) + (large?.trades ?? 0);
      const bContracts = (small?.contracts ?? 0) + (large?.contracts ?? 0);
      const bPnl = (small?.makerPnlUsd ?? 0) + (large?.makerPnlUsd ?? 0);
      const bNotional = (small?.takerNotionalUsd ?? 0) + (large?.takerNotionalUsd ?? 0);
      const bWins = (small?.takerWinContracts ?? 0) + (large?.takerWinContracts ?? 0);
      if (bContracts > 0) {
        if (m.period === "discovery") {
          addToEventMap(pooledSelectedDiscMap, m.eventTicker, bTrades, bContracts, bPnl, bNotional, bWins);
        } else {
          addToEventMap(pooledSelectedConfMap, m.eventTicker, bTrades, bContracts, bPnl, bNotional, bWins);
          if (!m.truncated) {
            addToEventMap(pooledSelectedConfNonTruncMap, m.eventTicker, bTrades, bContracts, bPnl, bNotional, bWins);
          }
        }
      }
      for (const sc of ["small", "large"] as SizeClass[]) {
        const sObj = m.byBandSize[band]?.[sc];
        if (sObj && sObj.contracts > 0) {
          addToEventMap(
            pooledSelectedSizeMaps[m.period][sc],
            m.eventTicker,
            sObj.trades,
            sObj.contracts,
            sObj.makerPnlUsd,
            sObj.takerNotionalUsd,
            sObj.takerWinContracts,
          );
        }
      }
    }
  }

  const pooledDiscoverySelected = statsFromMap(pooledSelectedDiscMap);
  const pooledConfirmationSelected = statsFromMap(pooledSelectedConfMap);
  const pooledConfirmationNonTruncated = statsFromMap(pooledSelectedConfNonTruncMap);

  const selectedConfirmations: SelectedCellConfirmation[] = selectedCellRows.map((c) => ({
    series: c.series,
    band: c.band,
    discovery: c.discovery,
    confirmation: c.confirmation,
  }));

  const verdict = evaluateTestSVerdict(selectedConfirmations, pooledConfirmationSelected);

  // ---------- Build secondary cuts tables ----------

  const pooledByBand: Record<StudyPeriod, Record<string, ClusteredCellStats>> = {
    discovery: {},
    confirmation: {},
  };
  for (const period of ["discovery", "confirmation"] as StudyPeriod[]) {
    for (const band of [...PRICE_BANDS, "1-15", "all"] as (PriceBand | "1-15" | "all")[]) {
      pooledByBand[period][band] = statsFromMap(pooledBandMaps[period][band]);
    }
  }

  const tradeSizeCuts: Record<StudyPeriod, Record<string, Record<SizeClass, ClusteredCellStats>>> = {
    discovery: {},
    confirmation: {},
  };
  for (const period of ["discovery", "confirmation"] as StudyPeriod[]) {
    for (const band of [...PRICE_BANDS, "1-15", "all"] as (PriceBand | "1-15" | "all")[]) {
      tradeSizeCuts[period][band] = {
        small: statsFromMap(sizeBandMaps[period].small[band]),
        large: statsFromMap(sizeBandMaps[period].large[band]),
      };
    }
    tradeSizeCuts[period]["selected_cells"] = {
      small: statsFromMap(pooledSelectedSizeMaps[period].small),
      large: statsFromMap(pooledSelectedSizeMaps[period].large),
    };
  }

  // ---------- Serialize score.json ----------

  const scoreOutput = {
    generatedAt: new Date().toISOString(),
    dataDir,
    verdict,
    sampleCoverage: {
      cutoff: sample.cutoff,
      eligibleSeriesCount: sample.eligibleSeriesCount,
      candidatePoolCount: sample.candidatePoolCount,
      fullyCountedSeriesCount: sample.fullyCountedSeriesCount,
      screenedOutSeriesCount: sample.screenedOutSeriesCount,
      threshold40thEventCount: sample.threshold40thEventCount,
      topSeriesPlanned: sample.top40.length,
      seriesFullyFetched,
      seriesPartiallyFetched,
      seriesNotFetched,
      eventsPlannedDiscovery,
      eventsPlannedConfirmation,
      eventsPlannedTotal: eventsPlannedDiscovery + eventsPlannedConfirmation,
      eventsFetchedDiscovery,
      eventsFetchedConfirmation,
      eventsFetchedTotal: eventsFetchedDiscovery + eventsFetchedConfirmation,
      eventsWithTradesDiscovery: eventsWithTradesDiscovery.size,
      eventsWithTradesConfirmation: eventsWithTradesConfirmation.size,
      partialEventsExcluded: partialEvents,
      marketsPlanned,
      marketsFetched: completeMarketRecords.length,
      marketsInJsonlTotal: rawMarketMap.size,
      marketsSkippedZeroVolume,
      marketsWithErrors,
      marketsTruncated,
      marketsTruncatedDiscovery,
      marketsTruncatedConfirmation,
      discoveryTrades,
      confirmationTrades,
      totalTrades: discoveryTrades + confirmationTrades,
      discoveryContracts,
      confirmationContracts,
      totalContracts: discoveryContracts + confirmationContracts,
      discoveryMakerPnlUsd,
      confirmationMakerPnlUsd,
      totalMakerPnlUsd: discoveryMakerPnlUsd + confirmationMakerPnlUsd,
      subCentLt1cContracts,
      subCentGt99cContracts,
      invalidTradesSkipped,
      listingRequestsUsed: sample.listingRequestsUsed,
      requestBudget: budget,
      fetchStatus,
      perSeriesCoverage,
    },
    discovery: {
      totalCellsWithTrades: allEvaluatedCells.length,
      cellsMeetingEventAndContractFloor: allEvaluatedCells.filter((c) => c.meetsEventAndContractFloor).length,
      selectedCellCount: selectedCellRows.length,
      pooledSelected: pooledDiscoverySelected,
      selectedCells: selectedCellRows.map((c) => ({
        ...c,
        individuallyPositiveInConfirmation:
          c.confirmation.contracts > 0 && Number.isFinite(c.confirmation.meanCents) && c.confirmation.meanCents > 0,
      })),
      // Also store top non-selected cells that met event/contract floor for transparency
      floorMeetingCells: allEvaluatedCells
        .filter((c) => c.meetsEventAndContractFloor)
        .map((c) => ({
          series: c.series,
          rank: c.rank,
          category: c.category,
          band: c.band,
          selected: c.selected,
          discovery: c.discovery,
          confirmation: c.confirmation,
        })),
    },
    confirmation: {
      pooledSelected: pooledConfirmationSelected,
      postHocNonTruncatedPooledSelected: pooledConfirmationNonTruncated,
    },
    secondaryCuts: {
      preDeclaredPooledBands: SECONDARY_POOLED_BANDS,
      pooledByBand,
      tradeSizeCuts,
    },
  };

  const outPath = join(dataDir, "score.json");
  writeFileSync(outPath, JSON.stringify(scoreOutput, null, 2));

  // Console summary
  console.log(`\n=== TEST S VERDICT: ${verdict.verdict} ===`);
  console.log(verdict.reason);
  console.log(
    `Coverage: ${seriesFullyFetched}/${sample.top40.length} series complete (${seriesPartiallyFetched} partial), ` +
      `${eventsFetchedDiscovery + eventsFetchedConfirmation}/${eventsPlannedDiscovery + eventsPlannedConfirmation} events, ` +
      `${completeMarketRecords.length}/${marketsPlanned} markets (${marketsTruncated} truncated), ` +
      `${(discoveryTrades + confirmationTrades).toLocaleString()} trades, ` +
      `${Math.round(discoveryContracts + confirmationContracts).toLocaleString()} contracts, ` +
      `requests=${budget?.totalRequests ?? "unknown"}`,
  );
  console.log(
    `Discovery: ${selectedCellRows.length} selected cells out of ${allEvaluatedCells.filter((c) => c.meetsEventAndContractFloor).length} cells meeting >=20 ev & >=5,000 ct floor.`,
  );
  console.log(
    `Confirmation pooled (selected): events=${pooledConfirmationSelected.events}, contracts=${Math.round(pooledConfirmationSelected.contracts).toLocaleString()}, ` +
      `mean=${fmtCents(pooledConfirmationSelected.meanCents)}, SE=${fmtCents(pooledConfirmationSelected.clusterSeCents)}, t=${fmtT(pooledConfirmationSelected.tStat)}, ` +
      `positive cells=${verdict.positiveConfirmationCells}/${verdict.selectedCellCount}`,
  );
  console.log("\nPre-declared Secondary Cut 1 (All series pooled, 1-5c and 6-15c):");
  for (const period of ["discovery", "confirmation"] as StudyPeriod[]) {
    for (const band of SECONDARY_POOLED_BANDS) {
      const s = pooledByBand[period][band];
      console.log(
        `  ${period.padEnd(12)} band=${band.padEnd(5)} ev=${String(s.events).padStart(4)} ct=${Math.round(s.contracts).toLocaleString().padStart(12)} mean=${fmtCents(s.meanCents).padStart(9)} t=${fmtT(s.tStat).padStart(7)}`,
      );
    }
  }
  console.log("\nPre-declared Secondary Cut 2 (Trade size >=500 vs <500, all bands & 1-15c):");
  for (const period of ["discovery", "confirmation"] as StudyPeriod[]) {
    for (const cut of ["all", "1-5", "6-15", "selected_cells"]) {
      const sm = tradeSizeCuts[period][cut].small;
      const lg = tradeSizeCuts[period][cut].large;
      console.log(
        `  ${period.padEnd(12)} ${cut.padEnd(14)} | <500: ct=${Math.round(sm.contracts).toLocaleString().padStart(11)} mean=${fmtCents(sm.meanCents).padStart(9)} t=${fmtT(sm.tStat).padStart(6)} | >=500: ct=${Math.round(lg.contracts).toLocaleString().padStart(11)} mean=${fmtCents(lg.meanCents).padStart(9)} t=${fmtT(lg.tStat).padStart(6)}`,
      );
    }
  }
  console.log(`\nWrote ${outPath}`);
}

main();
