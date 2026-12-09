/**
 * Pre-declared rules, fixed constants, and pure statistical functions for Test S
 * (research/reports/predeclared-2026-12-08-makers.md).
 *
 * All constants and thresholds are fixed by the pre-declaration and must not be tuned.
 */
import { createHash } from "node:crypto";

// ---------- Pre-declared constants (fixed 2026-12-08) ----------

export const USER_AGENT = "research-readonly/1.0";
export const REQUEST_MIN_INTERVAL_MS = 1_000;
export const RATE_LIMIT_429_PAUSE_MS = 6_000;
export const MAX_HTTP_REQUESTS = 9_000;

export const REQUIRED_FEE_TYPE = "quadratic";
export const EXCLUDED_CATEGORY = "Crypto";
export const TOP_SERIES_LIMIT = 40;
export const MAX_EVENTS_PER_SERIES_PERIOD = 60;
export const MAX_TRADES_PER_MARKET = 20_000;
export const LARGE_TRADE_MIN_CONTRACTS = 500;

/** Discovery: events closing 2026-09-01 through 2026-10-31 UTC (inclusive). */
export const DISCOVERY_START_ISO = "2026-09-01T00:00:00Z";
export const DISCOVERY_END_EXCLUSIVE_ISO = "2026-11-01T00:00:00Z";
export const DISCOVERY_START_MS = Date.parse(DISCOVERY_START_ISO);
export const DISCOVERY_END_EXCLUSIVE_MS = Date.parse(DISCOVERY_END_EXCLUSIVE_ISO);

/** Confirmation: events closing 2026-11-01 through 2026-12-05 UTC (inclusive). */
export const CONFIRMATION_START_ISO = "2026-11-01T00:00:00Z";
export const CONFIRMATION_END_EXCLUSIVE_ISO = "2026-12-06T00:00:00Z";
export const CONFIRMATION_START_MS = Date.parse(CONFIRMATION_START_ISO);
export const CONFIRMATION_END_EXCLUSIVE_MS = Date.parse(CONFIRMATION_END_EXCLUSIVE_ISO);

export const PRICE_BANDS = [
  "1-5",
  "6-15",
  "16-35",
  "36-64",
  "65-84",
  "85-94",
  "95-99",
] as const;

export type PriceBand = (typeof PRICE_BANDS)[number];

export const SECONDARY_POOLED_BANDS: readonly PriceBand[] = ["1-5", "6-15"] as const;

export type StudyPeriod = "discovery" | "confirmation";
export type SizeClass = "small" | "large";
export type BinarySide = "yes" | "no";

/** Discovery cell selection thresholds. */
export const DISCOVERY_MIN_EVENTS = 20;
export const DISCOVERY_MIN_CONTRACTS = 5_000;
export const DISCOVERY_MIN_MEAN_CENTS = 1.0;
export const DISCOVERY_MIN_T_STAT = 2.0;

/** Confirmation pass thresholds. */
export const CONFIRMATION_MIN_POOLED_MEAN_CENTS = 1.0;
export const CONFIRMATION_MIN_POOLED_T_STAT = 2.5;
export const CONFIRMATION_MIN_POSITIVE_CELL_FRACTION = 0.5;

// ---------- Universe & sample helpers ----------

export interface SeriesMetaLike {
  ticker?: string;
  fee_type?: string;
  category?: string;
}

/** True iff series has fee_type === "quadratic" (zero maker fee) and category is not Crypto. */
export function isEligibleSeries(series: SeriesMetaLike): boolean {
  if (series.fee_type !== REQUIRED_FEE_TYPE) return false;
  const cat = String(series.category ?? "").trim().toLowerCase();
  if (cat === EXCLUDED_CATEGORY.toLowerCase()) return false;
  return true;
}

/** Assign an event close timestamp (ms since epoch) to discovery, confirmation, or null (outside window). */
export function classifyPeriod(closeTimeMs: number): StudyPeriod | null {
  if (!Number.isFinite(closeTimeMs)) return null;
  if (closeTimeMs >= DISCOVERY_START_MS && closeTimeMs < DISCOVERY_END_EXCLUSIVE_MS) {
    return "discovery";
  }
  if (closeTimeMs >= CONFIRMATION_START_MS && closeTimeMs < CONFIRMATION_END_EXCLUSIVE_MS) {
    return "confirmation";
  }
  return null;
}

/** Lowercase hex SHA-1 digest of an event ticker, used for deterministic event subsampling. */
export function eventTickerHash(eventTicker: string): string {
  return createHash("sha1").update(eventTicker, "utf8").digest("hex");
}

/** Select at most `limit` events with the lowest SHA-1 of `eventTicker` (deterministic tie-break by ticker). */
export function selectEventsByHash<T extends { eventTicker: string }>(
  events: readonly T[],
  limit = MAX_EVENTS_PER_SERIES_PERIOD,
): (T & { sha1: string })[] {
  const withHash = events.map((e) => ({ ...e, sha1: eventTickerHash(e.eventTicker) }));
  withHash.sort((a, b) => {
    if (a.sha1 < b.sha1) return -1;
    if (a.sha1 > b.sha1) return 1;
    return a.eventTicker < b.eventTicker ? -1 : a.eventTicker > b.eventTicker ? 1 : 0;
  });
  return withHash.slice(0, limit);
}

// ---------- Trade classification & maker P&L ----------

/**
 * Assign a taker price in dollars (0 < p < 1) to one of the 7 pre-declared cent bands:
 *   1-5, 6-15, 16-35, 36-64, 65-84, 85-94, 95-99.
 *
 * Uses exact symmetric half-cent boundaries around integer cents so every price in (0, 1)
 * including Kalshi deci-cent ticks (e.g., 0.001..0.009 and 0.991..0.999) maps cleanly with
 * exact YES/NO symmetry and zero dropped trades.
 */
export function assignPriceBand(takerPriceDollars: number): PriceBand | null {
  if (!Number.isFinite(takerPriceDollars) || takerPriceDollars <= 0 || takerPriceDollars >= 1) {
    return null;
  }
  if (takerPriceDollars < 0.055) return "1-5";
  if (takerPriceDollars < 0.155) return "6-15";
  if (takerPriceDollars < 0.355) return "16-35";
  if (takerPriceDollars < 0.645) return "36-64";
  if (takerPriceDollars < 0.845) return "65-84";
  if (takerPriceDollars < 0.945) return "85-94";
  return "95-99";
}

/** Pre-declared secondary trade-size cut: 500+ contracts vs smaller (< 500). */
export function classifyTradeSize(contracts: number): SizeClass {
  return contracts >= LARGE_TRADE_MIN_CONTRACTS ? "large" : "small";
}

/**
 * Resting side's realized result per contract in dollars (zero maker fee on quadratic series):
 *   taker's price for the taker's own side - (1 if taker's side won else 0).
 */
export function makerResultPerContract(
  takerPriceDollars: number,
  takerSide: BinarySide,
  marketResult: BinarySide,
): number {
  const takerWon = takerSide === marketResult;
  return takerPriceDollars - (takerWon ? 1 : 0);
}

export interface RawTradeLike {
  taker_side?: string;
  yes_price_dollars?: string | number;
  no_price_dollars?: string | number;
  count_fp?: string | number;
  count?: string | number;
}

/** Parse taker side, taker price (for taker's own side, in dollars), and contract count from a Kalshi trade record. */
export function parseTrade(
  trade: RawTradeLike,
): { takerSide: BinarySide; takerPrice: number; contracts: number } | null {
  const sideRaw = String(trade.taker_side ?? "").toLowerCase();
  if (sideRaw !== "yes" && sideRaw !== "no") return null;
  const takerSide: BinarySide = sideRaw;

  const yesPx = trade.yes_price_dollars !== undefined && trade.yes_price_dollars !== "" ? Number(trade.yes_price_dollars) : NaN;
  const noPx = trade.no_price_dollars !== undefined && trade.no_price_dollars !== "" ? Number(trade.no_price_dollars) : NaN;
  const takerPrice =
    takerSide === "yes"
      ? (Number.isFinite(yesPx) ? yesPx : Number.isFinite(noPx) ? 1 - noPx : NaN)
      : (Number.isFinite(noPx) ? noPx : Number.isFinite(yesPx) ? 1 - yesPx : NaN);

  const contracts = Number(trade.count_fp ?? trade.count ?? NaN);
  if (!Number.isFinite(takerPrice) || takerPrice <= 0 || takerPrice >= 1) return null;
  if (!Number.isFinite(contracts) || contracts <= 0) return null;

  return { takerSide, takerPrice, contracts };
}

// ---------- Event-clustered cell statistics ----------

export interface EventAggregateInput {
  eventTicker: string;
  trades: number;
  contracts: number;
  makerPnlUsd: number;
  takerNotionalUsd?: number;
  takerWinContracts?: number;
}

export interface ClusteredCellStats {
  events: number;
  trades: number;
  contracts: number;
  makerPnlUsd: number;
  /** Contract-weighted mean maker result in dollars per contract. */
  meanDollars: number;
  /** Contract-weighted mean maker result in cents per contract. */
  meanCents: number;
  /** Event-clustered standard error of meanDollars (ratio estimator sandwich SE). */
  clusterSeDollars: number;
  /** Event-clustered standard error in cents per contract. */
  clusterSeCents: number;
  /** Event-clustered t-statistic = meanDollars / clusterSeDollars. */
  tStat: number;
  /** Contract-weighted average taker entry price in cents (NaN if notional not supplied). */
  avgTakerPriceCents: number;
  /** Contract-weighted taker win rate in [0, 1] (NaN if takerWinContracts not supplied). */
  takerWinRate: number;
  /** Count of contributing events with strictly positive maker P&L. */
  positiveEvents: number;
  /** True when events >= 2 and all cluster residuals are zero (clusterSe === 0). */
  zeroVariance: boolean;
}

/**
 * Compute contract-weighted maker mean and event-clustered ratio-estimator SE and t-stat.
 *
 * Multiple inputs with the same `eventTicker` are summed into a single event cluster first
 * (essential when pooling across multiple markets or bands belonging to the same event).
 * Formula matches summarizeCalibrationCell in research/src/ideas-gemini/stats.ts:
 *   mu = sum(Y_c) / sum(W_c)
 *   e_c = Y_c - mu * W_c
 *   SE(mu) = sqrt((K / (K - 1)) * sum(e_c^2)) / sum(W_c)
 */
export function computeClusteredStats(inputs: readonly EventAggregateInput[]): ClusteredCellStats {
  const byEvent = new Map<
    string,
    { trades: number; contracts: number; makerPnlUsd: number; takerNotionalUsd: number; takerWinContracts: number; hasNotional: boolean; hasWins: boolean }
  >();

  for (const row of inputs) {
    if (!(row.contracts > 0)) continue;
    const cur = byEvent.get(row.eventTicker) ?? {
      trades: 0,
      contracts: 0,
      makerPnlUsd: 0,
      takerNotionalUsd: 0,
      takerWinContracts: 0,
      hasNotional: row.takerNotionalUsd !== undefined,
      hasWins: row.takerWinContracts !== undefined,
    };
    cur.trades += row.trades;
    cur.contracts += row.contracts;
    cur.makerPnlUsd += row.makerPnlUsd;
    if (row.takerNotionalUsd !== undefined) {
      cur.takerNotionalUsd += row.takerNotionalUsd;
    } else {
      cur.hasNotional = false;
    }
    if (row.takerWinContracts !== undefined) {
      cur.takerWinContracts += row.takerWinContracts;
    } else {
      cur.hasWins = false;
    }
    byEvent.set(row.eventTicker, cur);
  }

  const k = byEvent.size;
  if (k === 0) {
    return {
      events: 0,
      trades: 0,
      contracts: 0,
      makerPnlUsd: 0,
      meanDollars: NaN,
      meanCents: NaN,
      clusterSeDollars: NaN,
      clusterSeCents: NaN,
      tStat: NaN,
      avgTakerPriceCents: NaN,
      takerWinRate: NaN,
      positiveEvents: 0,
      zeroVariance: false,
    };
  }

  let totalTrades = 0;
  let totalContracts = 0;
  let totalMakerPnl = 0;
  let totalNotional = 0;
  let totalWins = 0;
  let allHaveNotional = true;
  let allHaveWins = true;
  let positiveEvents = 0;

  for (const c of byEvent.values()) {
    totalTrades += c.trades;
    totalContracts += c.contracts;
    totalMakerPnl += c.makerPnlUsd;
    totalNotional += c.takerNotionalUsd;
    totalWins += c.takerWinContracts;
    if (!c.hasNotional) allHaveNotional = false;
    if (!c.hasWins) allHaveWins = false;
    if (c.makerPnlUsd > 0) positiveEvents++;
  }

  const meanDollars = totalMakerPnl / totalContracts;
  const meanCents = meanDollars * 100;

  let ss = 0;
  for (const c of byEvent.values()) {
    const resid = c.makerPnlUsd - meanDollars * c.contracts;
    ss += resid * resid;
  }

  const clusterSeDollars = k > 1 ? Math.sqrt((k / (k - 1)) * ss) / totalContracts : NaN;
  const clusterSeCents = clusterSeDollars * 100;
  const zeroVariance = k > 1 && clusterSeDollars === 0;

  let tStat: number;
  if (k <= 1 || !Number.isFinite(clusterSeDollars)) {
    tStat = NaN;
  } else if (clusterSeDollars > 0) {
    tStat = meanDollars / clusterSeDollars;
  } else {
    tStat = meanDollars > 0 ? Infinity : meanDollars < 0 ? -Infinity : 0;
  }

  return {
    events: k,
    trades: totalTrades,
    contracts: totalContracts,
    makerPnlUsd: totalMakerPnl,
    meanDollars,
    meanCents,
    clusterSeDollars,
    clusterSeCents,
    tStat,
    avgTakerPriceCents: allHaveNotional ? (totalNotional / totalContracts) * 100 : NaN,
    takerWinRate: allHaveWins ? totalWins / totalContracts : NaN,
    positiveEvents,
    zeroVariance,
  };
}

// ---------- Discovery selection & confirmation verdict ----------

/**
 * Pre-declared discovery selection rule:
 *   >= 20 events, >= 5,000 contracts, contract-weighted maker mean >= 1.0 cent, event-clustered t >= 2.0.
 */
export function isSelectedInDiscovery(stats: ClusteredCellStats): boolean {
  return (
    stats.events >= DISCOVERY_MIN_EVENTS &&
    stats.contracts >= DISCOVERY_MIN_CONTRACTS &&
    Number.isFinite(stats.meanCents) &&
    stats.meanCents >= DISCOVERY_MIN_MEAN_CENTS &&
    !Number.isNaN(stats.tStat) &&
    stats.tStat >= DISCOVERY_MIN_T_STAT
  );
}

export interface SelectedCellConfirmation {
  series: string;
  band: PriceBand;
  discovery: ClusteredCellStats;
  confirmation: ClusteredCellStats;
}

export interface TestSVerdict {
  passed: boolean;
  verdict: "PASS" | "FAIL";
  reason: string;
  selectedCellCount: number;
  positiveConfirmationCells: number;
  positiveConfirmationFraction: number;
  pooledConfirmationMeanCents: number;
  pooledConfirmationTStat: number;
  meetsSelectedCount: boolean;
  meetsPooledMean: boolean;
  meetsPooledT: boolean;
  meetsHalfPositive: boolean;
}

/**
 * Pre-declared confirmation pass rule:
 *   - At least one cell selected in discovery
 *   - Pooled over the selected cells on confirmation: maker mean >= 1.0 cent AND event-clustered t >= 2.5
 *   - At least half of the selected cells individually positive on confirmation (meanCents > 0)
 *   - Fail otherwise, including when no cell is selected.
 */
export function evaluateTestSVerdict(
  selectedCells: readonly SelectedCellConfirmation[],
  pooledConfirmation: ClusteredCellStats,
): TestSVerdict {
  const selectedCellCount = selectedCells.length;
  const positiveConfirmationCells = selectedCells.filter(
    (c) => c.confirmation.contracts > 0 && Number.isFinite(c.confirmation.meanCents) && c.confirmation.meanCents > 0,
  ).length;
  const positiveConfirmationFraction =
    selectedCellCount > 0 ? positiveConfirmationCells / selectedCellCount : 0;

  const meetsSelectedCount = selectedCellCount > 0;
  const meetsPooledMean =
    pooledConfirmation.contracts > 0 &&
    Number.isFinite(pooledConfirmation.meanCents) &&
    pooledConfirmation.meanCents >= CONFIRMATION_MIN_POOLED_MEAN_CENTS;
  const meetsPooledT =
    !Number.isNaN(pooledConfirmation.tStat) &&
    pooledConfirmation.tStat >= CONFIRMATION_MIN_POOLED_T_STAT;
  const meetsHalfPositive =
    meetsSelectedCount && positiveConfirmationCells * 2 >= selectedCellCount;

  const passed = meetsSelectedCount && meetsPooledMean && meetsPooledT && meetsHalfPositive;

  let reason: string;
  if (!meetsSelectedCount) {
    reason = "No cell met the discovery selection criteria.";
  } else if (passed) {
    reason =
      `Passed all confirmation criteria: pooled maker mean ${pooledConfirmation.meanCents.toFixed(3)}c >= ${CONFIRMATION_MIN_POOLED_MEAN_CENTS}c, ` +
      `t = ${pooledConfirmation.tStat.toFixed(2)} >= ${CONFIRMATION_MIN_POOLED_T_STAT}, ` +
      `${positiveConfirmationCells}/${selectedCellCount} selected cells individually positive.`;
  } else {
    const failedParts: string[] = [];
    if (!meetsPooledMean) {
      failedParts.push(
        `pooled mean ${Number.isFinite(pooledConfirmation.meanCents) ? pooledConfirmation.meanCents.toFixed(3) + "c" : "NaN"} < ${CONFIRMATION_MIN_POOLED_MEAN_CENTS}c`,
      );
    }
    if (!meetsPooledT) {
      failedParts.push(
        `pooled t ${Number.isFinite(pooledConfirmation.tStat) ? pooledConfirmation.tStat.toFixed(2) : String(pooledConfirmation.tStat)} < ${CONFIRMATION_MIN_POOLED_T_STAT}`,
      );
    }
    if (!meetsHalfPositive) {
      failedParts.push(
        `individually positive cells ${positiveConfirmationCells}/${selectedCellCount} < 50%`,
      );
    }
    reason = `Failed confirmation criteria: ${failedParts.join("; ")}.`;
  }

  return {
    passed,
    verdict: passed ? "PASS" : "FAIL",
    reason,
    selectedCellCount,
    positiveConfirmationCells,
    positiveConfirmationFraction,
    pooledConfirmationMeanCents: pooledConfirmation.meanCents,
    pooledConfirmationTStat: pooledConfirmation.tStat,
    meetsSelectedCount,
    meetsPooledMean,
    meetsPooledT,
    meetsHalfPositive,
  };
}
