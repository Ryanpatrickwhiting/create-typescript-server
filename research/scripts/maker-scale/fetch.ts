/**
 * Resumable, strictly read-only Kalshi fetcher for Test S (research/reports/predeclared-2026-12-08-makers.md).
 *
 * Enforces all non-negotiable ground rules:
 * - Public unauthenticated endpoints only (https://api.elections.kalshi.com/trade-api/v2)
 * - User-Agent: research-readonly/1.0
 * - Strictly sequential HTTP requests, >= 1,000 ms apart (1,050 ms pacing)
 * - >= 6,000 ms pause on HTTP 429
 * - Hard cumulative HTTP request budget (default cap 8,950 to leave headroom for hand-check under 9,000)
 * - Phase 1 builds and freezes <dataDir>/sample.json BEFORE fetching any trade tape
 * - Phase 2 streams trades per market (newest first, max 20,000, deduped by trade_id across live+historical),
 *   stores compact per-market aggregates by price band and trade-size class in <dataDir>/markets.jsonl
 *   (resumable: skips tickers already in markets.jsonl).
 *
 * Usage (from research/):
 *   node --import tsx scripts/maker-scale/fetch.ts --data-dir C:/Users/Ryanp/Projects/research-ideas-data/maker-scale [--sample-only] [--max-requests 8950] [--prior-requests 30]
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  assignPriceBand,
  classifyPeriod,
  classifyTradeSize,
  CONFIRMATION_END_EXCLUSIVE_MS,
  DISCOVERY_START_MS,
  isEligibleSeries,
  makerResultPerContract,
  MAX_EVENTS_PER_SERIES_PERIOD,
  MAX_TRADES_PER_MARKET,
  parseTrade,
  PRICE_BANDS,
  RATE_LIMIT_429_PAUSE_MS,
  selectEventsByHash,
  TOP_SERIES_LIMIT,
  USER_AGENT,
  type BinarySide,
  type PriceBand,
  type SizeClass,
  type StudyPeriod,
} from "../../src/makerscale/rules.js";

const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const REQUEST_PACING_MS = 1_050; // strictly >= 1,000 ms
const HIST_STOP_BUFFER_MS = Date.parse("2026-08-25T00:00:00Z"); // 7-day buffer before 2026-09-01
const PROGRESS_LOG = "C:/Users/Ryanp/Projects/create-typescript-server/.holding/maker-scale-progress.log";

// ---------- CLI args ----------

const argv = process.argv.slice(2);
const argVal = (flag: string, fallback: string): string => {
  const idx = argv.indexOf(`--${flag}`);
  return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : fallback;
};
const dataDir = argVal("data-dir", "C:/Users/Ryanp/Projects/research-ideas-data/maker-scale");
const sampleOnly = argv.includes("--sample-only");
const maxRequests = Number(argVal("max-requests", "8950"));
const priorRequestsArg = Number(argVal("prior-requests", "30"));

mkdirSync(dataDir, { recursive: true });

// ---------- Progress logging ----------

function logProgress(step: string, status: string): void {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const line = `${hh}:${mm}:${ss} ${step} ${status}\n`;
  try {
    appendFileSync(PROGRESS_LOG, line, "utf8");
  } catch {
    // ignore if holding dir unavailable
  }
  process.stderr.write(`[progress] ${line}`);
}

// ---------- Budgeted sequential HTTP client ----------

interface BudgetState {
  priorProbeRequests: number;
  fetchScriptRequests: number;
  totalRequests: number;
  http429Count: number;
  http5xxCount: number;
  networkErrorCount: number;
  updatedAt: string;
}

const budgetPath = join(dataDir, "request-budget.json");
let budget: BudgetState;
if (existsSync(budgetPath)) {
  budget = JSON.parse(readFileSync(budgetPath, "utf8")) as BudgetState;
} else {
  budget = {
    priorProbeRequests: priorRequestsArg,
    fetchScriptRequests: 0,
    totalRequests: priorRequestsArg,
    http429Count: 0,
    http5xxCount: 0,
    networkErrorCount: 0,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(budgetPath, JSON.stringify(budget, null, 2));
}

function saveBudget(): void {
  budget.totalRequests = budget.priorProbeRequests + budget.fetchScriptRequests;
  budget.updatedAt = new Date().toISOString();
  writeFileSync(budgetPath, JSON.stringify(budget, null, 2));
}

class BudgetExhaustedError extends Error {
  constructor() {
    super(`HTTP request budget exhausted (${budget.totalRequests} / ${maxRequests})`);
    this.name = "BudgetExhaustedError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastReqStartMs = 0;

async function kalshiGet<T>(path: string): Promise<T> {
  const url = `${KALSHI_BASE}${path}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (budget.priorProbeRequests + budget.fetchScriptRequests >= maxRequests) {
      saveBudget();
      throw new BudgetExhaustedError();
    }
    const wait = lastReqStartMs + REQUEST_PACING_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastReqStartMs = Date.now();
    budget.fetchScriptRequests++;
    budget.totalRequests = budget.priorProbeRequests + budget.fetchScriptRequests;
    if (budget.fetchScriptRequests % 25 === 0) saveBudget();

    try {
      const r = await fetch(url, {
        headers: { accept: "application/json", "user-agent": USER_AGENT },
        signal: AbortSignal.timeout(30_000),
      });
      if (r.status === 429) {
        budget.http429Count++;
        const ra = Number(r.headers.get("retry-after"));
        const pauseMs = Number.isFinite(ra) && ra > 0 ? Math.max(RATE_LIMIT_429_PAUSE_MS, ra * 1000) : RATE_LIMIT_429_PAUSE_MS + attempt * 2_000;
        process.stderr.write(`  [429] req#${budget.totalRequests} pausing ${pauseMs}ms on ${path.slice(0, 80)}\n`);
        await sleep(pauseMs);
        continue;
      }
      if (r.status >= 500) {
        budget.http5xxCount++;
        const pauseMs = 2_000 * (attempt + 1);
        process.stderr.write(`  [${r.status}] req#${budget.totalRequests} pausing ${pauseMs}ms on ${path.slice(0, 80)}\n`);
        await sleep(pauseMs);
        continue;
      }
      const text = await r.text();
      if (!r.ok) {
        throw new Error(`HTTP ${r.status} ${path.slice(0, 90)}: ${text.slice(0, 200)}`);
      }
      return JSON.parse(text) as T;
    } catch (e) {
      if (e instanceof BudgetExhaustedError) throw e;
      if (e instanceof Error && /^HTTP 4\d\d/.test(e.message)) throw e;
      budget.networkErrorCount++;
      if (attempt >= 5) throw e;
      await sleep(2_000 * (attempt + 1));
    }
  }
  throw new Error(`Retries exhausted for ${path}`);
}

// ---------- Data schemas ----------

interface CutoffInfo {
  market_settled_ts: string;
  trades_created_ts: string;
  orders_updated_ts?: string;
  market_positions_last_updated_ts?: string;
}

interface RawSeries {
  ticker: string;
  title?: string;
  category?: string;
  frequency?: string;
  fee_type?: string;
  fee_multiplier?: number;
  volume_fp?: string;
}

export interface CompactMarket {
  ticker: string;
  eventTicker: string;
  result: BinarySide;
  openTime: string | null;
  openMs: number | null;
  closeTime: string;
  closeMs: number;
  settlementTs: string | null;
  volumeFp: number;
  historical: boolean;
}

export interface SampledEvent {
  eventTicker: string;
  sha1: string;
  period: StudyPeriod;
  closeTime: string;
  closeMs: number;
  markets: CompactMarket[];
  skippedNonBinaryMarkets: number;
}

export interface RankedSeriesSummary {
  rank: number;
  series: string;
  title: string;
  category: string;
  frequency: string;
  feeType: string;
  feeMultiplier: number;
  lifetimeVolumeFp: number;
  discoveryEventsTotal: number;
  confirmationEventsTotal: number;
  totalEventsInWindow: number;
  discoveryEventsSelected: number;
  confirmationEventsSelected: number;
  selectedMarketsCount: number;
  listingTruncated: boolean;
}

export interface SampledSeriesEntry extends RankedSeriesSummary {
  discoveryEvents: SampledEvent[];
  confirmationEvents: SampledEvent[];
}

export interface FrozenSample {
  createdAt: string;
  cutoff: CutoffInfo;
  eligibleSeriesCount: number;
  candidatePoolCount: number;
  fullyCountedSeriesCount: number;
  screenedOutSeriesCount: number;
  threshold40thEventCount: number;
  listingRequestsUsed: number;
  top40: SampledSeriesEntry[];
  rankedCandidates: {
    series: string;
    category: string;
    frequency: string;
    lifetimeVolumeFp: number;
    screenedOut: boolean;
    allTimeEventsIfScreened?: number;
    discoveryEventsTotal: number;
    confirmationEventsTotal: number;
    totalEventsInWindow: number;
    listingTruncated: boolean;
  }[];
}

export interface BandSizeCell {
  trades: number;
  contracts: number;
  makerPnlUsd: number;
  takerNotionalUsd: number;
  takerWinContracts: number;
}

export interface MarketAggregateRecord {
  series: string;
  period: StudyPeriod;
  eventTicker: string;
  ticker: string;
  result: BinarySide;
  closeTime: string;
  volumeFpListed: number;
  skippedZeroVolume: boolean;
  tradesCount: number;
  contracts: number;
  makerPnlUsd: number;
  truncated: boolean;
  liveTrades: number;
  historicalTrades: number;
  subCentLt1cContracts: number;
  subCentGt99cContracts: number;
  invalidTradesSkipped: number;
  requestsUsed: number;
  error?: string;
  byBandSize: Record<PriceBand, Record<SizeClass, BandSizeCell>>;
}

// ---------- Phase 1: Build and freeze sample.json ----------

function parseCompactMarket(m: Record<string, unknown>, historical: boolean): { market: CompactMarket | null; nonBinary: boolean } {
  const ticker = String(m.ticker ?? "");
  const eventTicker = String(m.event_ticker ?? "");
  const closeTime = String(m.close_time ?? "");
  const closeMs = closeTime ? Date.parse(closeTime) : NaN;
  if (!ticker || !eventTicker || !Number.isFinite(closeMs)) {
    return { market: null, nonBinary: false };
  }
  const resultRaw = String(m.result ?? "").toLowerCase();
  if (resultRaw !== "yes" && resultRaw !== "no") {
    return { market: null, nonBinary: true };
  }
  const openTime = typeof m.open_time === "string" && m.open_time ? m.open_time : null;
  const openMs = openTime ? Date.parse(openTime) : NaN;
  const volNum = Number(m.volume_fp ?? m.volume ?? 0);
  return {
    market: {
      ticker,
      eventTicker,
      result: resultRaw,
      openTime,
      openMs: Number.isFinite(openMs) ? openMs : null,
      closeTime,
      closeMs,
      settlementTs: typeof m.settlement_ts === "string" ? m.settlement_ts : null,
      volumeFp: Number.isFinite(volNum) ? volNum : 0,
      historical,
    },
    nonBinary: false,
  };
}

function matchEventToEligibleSeries(eventTicker: string, eligibleSet: Set<string>): string | null {
  const dashIdx = eventTicker.indexOf("-");
  const prefix = dashIdx > 0 ? eventTicker.slice(0, dashIdx) : eventTicker;
  if (eligibleSet.has(prefix)) return prefix;
  // Handle series tickers that themselves contain a hyphen (rare)
  let best: string | null = null;
  for (let i = eventTicker.length; i > 0; i--) {
    if (i === eventTicker.length || eventTicker[i] === "-") {
      const cand = eventTicker.slice(0, i);
      if (eligibleSet.has(cand)) {
        best = cand;
        break;
      }
    }
  }
  return best;
}

interface SeriesCountRecord {
  series: string;
  category: string;
  frequency: string;
  lifetimeVolumeFp: number;
  screenedOut: boolean;
  allTimeEventsIfScreened?: number;
  discoveryEventsTotal: number;
  confirmationEventsTotal: number;
  totalEventsInWindow: number;
  listingTruncated: boolean;
}

async function fetchSeriesWindowMarkets(
  seriesTicker: string,
): Promise<{
  discoveryEvents: { eventTicker: string; closeTime: string; closeMs: number; markets: CompactMarket[]; skippedNonBinaryMarkets: number }[];
  confirmationEvents: { eventTicker: string; closeTime: string; closeMs: number; markets: CompactMarket[]; skippedNonBinaryMarkets: number }[];
  listingTruncated: boolean;
}> {
  const marketMap = new Map<string, CompactMarket>();
  const nonBinaryByEvent = new Map<string, number>();
  let listingTruncated = false;

  const sep1Sec = Math.floor(DISCOVERY_START_MS / 1000);
  const dec5EndSec = Math.floor(CONFIRMATION_END_EXCLUSIVE_MS / 1000);

  // Step A: Live settled markets in window
  let cursor = "";
  let switchToEvents = false;
  for (let page = 0; page < 40; page++) {
    const q = `/markets?series_ticker=${encodeURIComponent(seriesTicker)}&status=settled&min_close_ts=${sep1Sec}&max_close_ts=${dec5EndSec}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const r = await kalshiGet<{ markets?: Record<string, unknown>[]; cursor?: string }>(q);
    const ms = r.markets ?? [];
    const pageEvents = new Set<string>();
    for (const raw of ms) {
      if (raw.event_ticker) pageEvents.add(String(raw.event_ticker));
      const parsed = parseCompactMarket(raw, false);
      if (parsed.market) {
        marketMap.set(parsed.market.ticker, parsed.market);
      } else if (parsed.nonBinary && raw.event_ticker) {
        const et = String(raw.event_ticker);
        nonBinaryByEvent.set(et, (nonBinaryByEvent.get(et) ?? 0) + 1);
      }
    }
    cursor = r.cursor ?? "";
    if (!cursor || ms.length === 0) break;
    // If page 1 has > 6.7 markets/event (< 150 distinct events in 1000 markets), switch to /events?with_nested_markets=true
    if (page === 0 && ms.length === 1000 && pageEvents.size < 150) {
      switchToEvents = true;
      break;
    }
    if (page === 39 && cursor) listingTruncated = true;
  }

  if (switchToEvents) {
    let evCursor = "";
    for (let page = 0; page < 30; page++) {
      const q = `/events?series_ticker=${encodeURIComponent(seriesTicker)}&status=settled&with_nested_markets=true&limit=200${evCursor ? `&cursor=${encodeURIComponent(evCursor)}` : ""}`;
      const r = await kalshiGet<{ events?: Record<string, unknown>[]; cursor?: string }>(q);
      const evs = r.events ?? [];
      let anyNested = false;
      let maxCloseOnPage = -Infinity;
      for (const ev of evs) {
        const nested = (ev.markets as Record<string, unknown>[] | undefined) ?? [];
        if (nested.length > 0) anyNested = true;
        for (const raw of nested) {
          const parsed = parseCompactMarket(raw, false);
          if (parsed.market) {
            if (parsed.market.closeMs > maxCloseOnPage) maxCloseOnPage = parsed.market.closeMs;
            if (parsed.market.closeMs >= DISCOVERY_START_MS && parsed.market.closeMs < CONFIRMATION_END_EXCLUSIVE_MS) {
              marketMap.set(parsed.market.ticker, parsed.market);
            }
          } else if (parsed.nonBinary && raw.event_ticker) {
            const et = String(raw.event_ticker);
            nonBinaryByEvent.set(et, (nonBinaryByEvent.get(et) ?? 0) + 1);
          }
        }
      }
      evCursor = r.cursor ?? "";
      if (!evCursor || evs.length === 0) break;
      // Once an entire page of events has no nested markets (all pre-cutoff) or all closes < Aug 25, stop live scan
      if (!anyNested) break;
      if (maxCloseOnPage > -Infinity && maxCloseOnPage < HIST_STOP_BUFFER_MS) break;
      if (page === 29 && evCursor) listingTruncated = true;
    }
  }

  // Step B: Historical markets (pre-cutoff, newest first)
  let hCursor = "";
  for (let page = 0; page < 35; page++) {
    const q = `/historical/markets?series_ticker=${encodeURIComponent(seriesTicker)}&limit=1000${hCursor ? `&cursor=${encodeURIComponent(hCursor)}` : ""}`;
    const r = await kalshiGet<{ markets?: Record<string, unknown>[]; cursor?: string }>(q);
    const ms = r.markets ?? [];
    let maxCloseOnPage = -Infinity;
    for (const raw of ms) {
      const parsed = parseCompactMarket(raw, true);
      if (parsed.market) {
        if (parsed.market.closeMs > maxCloseOnPage) maxCloseOnPage = parsed.market.closeMs;
        if (
          parsed.market.closeMs >= DISCOVERY_START_MS &&
          parsed.market.closeMs < CONFIRMATION_END_EXCLUSIVE_MS &&
          !marketMap.has(parsed.market.ticker)
        ) {
          marketMap.set(parsed.market.ticker, parsed.market);
        }
      } else if (parsed.nonBinary && raw.event_ticker) {
        const cMs = typeof raw.close_time === "string" ? Date.parse(raw.close_time) : NaN;
        if (Number.isFinite(cMs) && cMs > maxCloseOnPage) maxCloseOnPage = cMs;
        if (Number.isFinite(cMs) && cMs >= DISCOVERY_START_MS && cMs < CONFIRMATION_END_EXCLUSIVE_MS) {
          const et = String(raw.event_ticker);
          nonBinaryByEvent.set(et, (nonBinaryByEvent.get(et) ?? 0) + 1);
        }
      }
    }
    hCursor = r.cursor ?? "";
    if (!hCursor || ms.length === 0) break;
    if (maxCloseOnPage > -Infinity && maxCloseOnPage < HIST_STOP_BUFFER_MS) break;
    if (page === 34 && hCursor) listingTruncated = true;
  }

  // Group binary settled markets by event_ticker and classify event period by max close_time
  const byEvent = new Map<string, CompactMarket[]>();
  for (const m of marketMap.values()) {
    const arr = byEvent.get(m.eventTicker) ?? [];
    arr.push(m);
    byEvent.set(m.eventTicker, arr);
  }

  const discoveryEvents: { eventTicker: string; closeTime: string; closeMs: number; markets: CompactMarket[]; skippedNonBinaryMarkets: number }[] = [];
  const confirmationEvents: { eventTicker: string; closeTime: string; closeMs: number; markets: CompactMarket[]; skippedNonBinaryMarkets: number }[] = [];

  for (const [eventTicker, ms] of byEvent.entries()) {
    ms.sort((a, b) => (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0));
    let maxCloseMs = -Infinity;
    let maxCloseTime = "";
    for (const m of ms) {
      if (m.closeMs > maxCloseMs) {
        maxCloseMs = m.closeMs;
        maxCloseTime = m.closeTime;
      }
    }
    const period = classifyPeriod(maxCloseMs);
    if (!period) continue;
    const evObj = {
      eventTicker,
      closeTime: maxCloseTime,
      closeMs: maxCloseMs,
      markets: ms,
      skippedNonBinaryMarkets: nonBinaryByEvent.get(eventTicker) ?? 0,
    };
    if (period === "discovery") discoveryEvents.push(evObj);
    else confirmationEvents.push(evObj);
  }

  return { discoveryEvents, confirmationEvents, listingTruncated };
}

async function buildOrLoadSample(): Promise<FrozenSample> {
  const samplePath = join(dataDir, "sample.json");
  if (existsSync(samplePath)) {
    const existing = JSON.parse(readFileSync(samplePath, "utf8")) as FrozenSample;
    process.stderr.write(`[sample] Loaded frozen sample.json (${existing.top40.length} series, created ${existing.createdAt})\n`);
    return existing;
  }

  logProgress("phase1_listing", "started");
  const startReqCount = budget.totalRequests;

  // 1. Load or fetch cutoff
  const cutoffPath = join(dataDir, "cutoff.json");
  let cutoff: CutoffInfo;
  if (existsSync(cutoffPath)) {
    cutoff = JSON.parse(readFileSync(cutoffPath, "utf8")) as CutoffInfo;
  } else {
    cutoff = await kalshiGet<CutoffInfo>("/historical/cutoff");
    writeFileSync(cutoffPath, JSON.stringify(cutoff, null, 2));
  }

  // 2. Load or fetch series with lifetime volume
  const seriesPath = join(dataDir, "series-vol.json");
  let rawSeries: RawSeries[];
  if (existsSync(seriesPath)) {
    rawSeries = (JSON.parse(readFileSync(seriesPath, "utf8")) as { series: RawSeries[] }).series ?? [];
  } else {
    const r = await kalshiGet<{ series: RawSeries[] }>("/series?include_volume=true");
    writeFileSync(seriesPath, JSON.stringify(r));
    rawSeries = r.series ?? [];
  }

  const eligible = rawSeries.filter((s) => isEligibleSeries(s));
  const eligibleMap = new Map<string, RawSeries>();
  for (const s of eligible) eligibleMap.set(s.ticker, s);
  const eligibleSet = new Set(eligibleMap.keys());
  process.stderr.write(`[phase1] Eligible quadratic non-Crypto series: ${eligible.length} / ${rawSeries.length}\n`);

  // 3. Time-sliced live market sweep across 2026-10-09..2026-12-05 (36 slices x 1000 markets = 36,000 markets)
  const sweepPath = join(dataDir, "sweep-cache.json");
  let sweepCounts: Record<string, number>;
  if (existsSync(sweepPath)) {
    sweepCounts = JSON.parse(readFileSync(sweepPath, "utf8")) as Record<string, number>;
    process.stderr.write(`[phase1] Loaded cached sweep (${Object.keys(sweepCounts).length} eligible series seen)\n`);
  } else {
    const oct9Sec = Math.floor(Date.parse(cutoff.market_settled_ts) / 1000);
    const dec5EndSec = Math.floor(CONFIRMATION_END_EXCLUSIVE_MS / 1000) - 1;
    const numSlices = 36;
    const span = dec5EndSec - (oct9Sec + 43_200);
    const seriesEventSets = new Map<string, Set<string>>();
    for (let i = 0; i < numSlices; i++) {
      const maxTs = Math.floor(oct9Sec + 43_200 + (span * i) / (numSlices - 1));
      const minTs = Math.max(oct9Sec, maxTs - 86_400);
      const r = await kalshiGet<{ markets?: Record<string, unknown>[] }>(
        `/markets?status=settled&min_close_ts=${minTs}&max_close_ts=${maxTs}&mve_filter=exclude&limit=1000`,
      );
      for (const m of r.markets ?? []) {
        const et = String(m.event_ticker ?? "");
        if (!et) continue;
        const ser = matchEventToEligibleSeries(et, eligibleSet);
        if (!ser) continue;
        let s = seriesEventSets.get(ser);
        if (!s) {
          s = new Set<string>();
          seriesEventSets.set(ser, s);
        }
        s.add(et);
      }
      if ((i + 1) % 12 === 0) {
        process.stderr.write(`  [sweep] ${i + 1}/${numSlices} slices done (${seriesEventSets.size} eligible series seen, req=${budget.totalRequests})\n`);
      }
    }
    sweepCounts = {};
    for (const [ser, set] of seriesEventSets.entries()) sweepCounts[ser] = set.size;
    writeFileSync(sweepPath, JSON.stringify(sweepCounts, null, 2));
    saveBudget();
    logProgress("phase1_sweep", `ok_${Object.keys(sweepCounts).length}_series_req_${budget.totalRequests}`);
  }

  // 4. Construct priority-ordered candidate pool
  const sweepRanked = Object.entries(sweepCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);
  const volRanked = [...eligible]
    .sort((a, b) => Number(b.volume_fp ?? 0) - Number(a.volume_fp ?? 0))
    .map((s) => s.ticker);

  const priority1Set = new Set<string>();
  for (const s of eligible) {
    if ((s.frequency === "fifteen_min" || s.frequency === "hourly") && Number(s.volume_fp ?? 0) > 0) {
      priority1Set.add(s.ticker);
    }
  }
  for (const t of sweepRanked.slice(0, 80)) priority1Set.add(t);

  const priority2Set = new Set<string>();
  for (const s of eligible) {
    if (s.frequency === "fifteen_min" || s.frequency === "hourly") {
      if (!priority1Set.has(s.ticker)) priority2Set.add(s.ticker);
    }
  }
  for (const t of sweepRanked) {
    if (!priority1Set.has(t)) priority2Set.add(t);
  }
  for (const t of volRanked.slice(0, 220)) {
    if (!priority1Set.has(t)) priority2Set.add(t);
  }

  const candidateOrder = [...priority1Set, ...priority2Set];
  process.stderr.write(
    `[phase1] Candidate pool: ${candidateOrder.length} series (P1=${priority1Set.size}, P2=${priority2Set.size})\n`,
  );

  // 5. Resumable exact counting with branch-and-bound on P2
  const countsPath = join(dataDir, "series-counts.jsonl");
  const seriesMarketsDir = join(dataDir, "series-markets");
  mkdirSync(seriesMarketsDir, { recursive: true });

  const countedMap = new Map<string, SeriesCountRecord>();
  if (existsSync(countsPath)) {
    const lines = readFileSync(countsPath, "utf8").split("\n").filter(Boolean);
    for (const line of lines) {
      const rec = JSON.parse(line) as SeriesCountRecord;
      countedMap.set(rec.series, rec);
    }
    process.stderr.write(`[phase1] Resumed ${countedMap.size} previously counted candidate series\n`);
  }

  const getCurrentT40 = (): number => {
    const totals = [...countedMap.values()]
      .filter((r) => !r.screenedOut)
      .map((r) => r.totalEventsInWindow)
      .sort((a, b) => b - a);
    return totals.length >= TOP_SERIES_LIMIT ? totals[TOP_SERIES_LIMIT - 1] : 0;
  };

  let idx = 0;
  for (const seriesTicker of candidateOrder) {
    idx++;
    if (countedMap.has(seriesTicker)) continue;
    const meta = eligibleMap.get(seriesTicker)!;
    const isP2 = !priority1Set.has(seriesTicker);
    const t40 = getCurrentT40();

    // Branch-and-bound exact screen for P2 once we already have 40 counted series
    if (isP2 && t40 >= 20) {
      const evResp = await kalshiGet<{ events?: Record<string, unknown>[]; cursor?: string }>(
        `/events?series_ticker=${encodeURIComponent(seriesTicker)}&status=settled&limit=200`,
      );
      const evs = evResp.events ?? [];
      const hasMore = Boolean(evResp.cursor);
      if (!hasMore && evs.length < t40) {
        const rec: SeriesCountRecord = {
          series: seriesTicker,
          category: String(meta.category ?? ""),
          frequency: String(meta.frequency ?? ""),
          lifetimeVolumeFp: Number(meta.volume_fp ?? 0),
          screenedOut: true,
          allTimeEventsIfScreened: evs.length,
          discoveryEventsTotal: 0,
          confirmationEventsTotal: 0,
          totalEventsInWindow: 0,
          listingTruncated: false,
        };
        countedMap.set(seriesTicker, rec);
        appendFileSync(countsPath, JSON.stringify(rec) + "\n", "utf8");
        continue;
      }
      if (evs.length === 0) {
        const rec: SeriesCountRecord = {
          series: seriesTicker,
          category: String(meta.category ?? ""),
          frequency: String(meta.frequency ?? ""),
          lifetimeVolumeFp: Number(meta.volume_fp ?? 0),
          screenedOut: true,
          allTimeEventsIfScreened: 0,
          discoveryEventsTotal: 0,
          confirmationEventsTotal: 0,
          totalEventsInWindow: 0,
          listingTruncated: false,
        };
        countedMap.set(seriesTicker, rec);
        appendFileSync(countsPath, JSON.stringify(rec) + "\n", "utf8");
        continue;
      }
    }

    const res = await fetchSeriesWindowMarkets(seriesTicker);
    const total = res.discoveryEvents.length + res.confirmationEvents.length;
    const rec: SeriesCountRecord = {
      series: seriesTicker,
      category: String(meta.category ?? ""),
      frequency: String(meta.frequency ?? ""),
      lifetimeVolumeFp: Number(meta.volume_fp ?? 0),
      screenedOut: false,
      discoveryEventsTotal: res.discoveryEvents.length,
      confirmationEventsTotal: res.confirmationEvents.length,
      totalEventsInWindow: total,
      listingTruncated: res.listingTruncated,
    };
    countedMap.set(seriesTicker, rec);
    appendFileSync(countsPath, JSON.stringify(rec) + "\n", "utf8");

    // Save compact event/market lists if this series is anywhere near Top 40
    const newT40 = getCurrentT40();
    if (total > 0 && (total >= Math.max(1, newT40 - 30) || countedMap.size <= 60)) {
      writeFileSync(
        join(seriesMarketsDir, `${seriesTicker}.json`),
        JSON.stringify({ discoveryEvents: res.discoveryEvents, confirmationEvents: res.confirmationEvents }),
      );
    }

    if (idx % 20 === 0 || total >= newT40) {
      process.stderr.write(
        `  [count ${idx}/${candidateOrder.length}] ${seriesTicker.padEnd(26)} disc=${String(res.discoveryEvents.length).padStart(4)} conf=${String(res.confirmationEvents.length).padStart(4)} tot=${String(total).padStart(4)} | T40=${newT40} req=${budget.totalRequests}\n`,
      );
    }
    saveBudget();
  }

  // If T40 < 120, also check daily series with volume > 0 that weren't in candidateOrder
  const t40AfterMain = getCurrentT40();
  if (t40AfterMain < 120) {
    const extraDaily = eligible.filter(
      (s) => s.frequency === "daily" && Number(s.volume_fp ?? 0) > 0 && !countedMap.has(s.ticker),
    );
    process.stderr.write(`[phase1] T40=${t40AfterMain} < 120, checking ${extraDaily.length} additional daily series\n`);
    for (const meta of extraDaily) {
      const seriesTicker = meta.ticker;
      const curT40 = getCurrentT40();
      const evResp = await kalshiGet<{ events?: Record<string, unknown>[]; cursor?: string }>(
        `/events?series_ticker=${encodeURIComponent(seriesTicker)}&status=settled&limit=200`,
      );
      const evs = evResp.events ?? [];
      if (!evResp.cursor && evs.length < curT40) {
        const rec: SeriesCountRecord = {
          series: seriesTicker,
          category: String(meta.category ?? ""),
          frequency: String(meta.frequency ?? ""),
          lifetimeVolumeFp: Number(meta.volume_fp ?? 0),
          screenedOut: true,
          allTimeEventsIfScreened: evs.length,
          discoveryEventsTotal: 0,
          confirmationEventsTotal: 0,
          totalEventsInWindow: 0,
          listingTruncated: false,
        };
        countedMap.set(seriesTicker, rec);
        appendFileSync(countsPath, JSON.stringify(rec) + "\n", "utf8");
        continue;
      }
      const res = await fetchSeriesWindowMarkets(seriesTicker);
      const total = res.discoveryEvents.length + res.confirmationEvents.length;
      const rec: SeriesCountRecord = {
        series: seriesTicker,
        category: String(meta.category ?? ""),
        frequency: String(meta.frequency ?? ""),
        lifetimeVolumeFp: Number(meta.volume_fp ?? 0),
        screenedOut: false,
        discoveryEventsTotal: res.discoveryEvents.length,
        confirmationEventsTotal: res.confirmationEvents.length,
        totalEventsInWindow: total,
        listingTruncated: res.listingTruncated,
      };
      countedMap.set(seriesTicker, rec);
      appendFileSync(countsPath, JSON.stringify(rec) + "\n", "utf8");
      if (total >= Math.max(1, getCurrentT40() - 30)) {
        writeFileSync(
          join(seriesMarketsDir, `${seriesTicker}.json`),
          JSON.stringify({ discoveryEvents: res.discoveryEvents, confirmationEvents: res.confirmationEvents }),
        );
      }
      saveBudget();
    }
  }

  // 6. Rank and build immutable Top 40 sample.json
  const allCounted = [...countedMap.values()];
  const fullyCounted = allCounted
    .filter((r) => !r.screenedOut && r.totalEventsInWindow > 0)
    .sort((a, b) => {
      if (b.totalEventsInWindow !== a.totalEventsInWindow) return b.totalEventsInWindow - a.totalEventsInWindow;
      return a.series < b.series ? -1 : a.series > b.series ? 1 : 0;
    });

  const top40Raw = fullyCounted.slice(0, TOP_SERIES_LIMIT);
  const top40: SampledSeriesEntry[] = [];

  for (let i = 0; i < top40Raw.length; i++) {
    const r = top40Raw[i];
    const meta = eligibleMap.get(r.series)!;
    const cacheFile = join(seriesMarketsDir, `${r.series}.json`);
    let evData: {
      discoveryEvents: { eventTicker: string; closeTime: string; closeMs: number; markets: CompactMarket[]; skippedNonBinaryMarkets: number }[];
      confirmationEvents: { eventTicker: string; closeTime: string; closeMs: number; markets: CompactMarket[]; skippedNonBinaryMarkets: number }[];
    };
    if (existsSync(cacheFile)) {
      evData = JSON.parse(readFileSync(cacheFile, "utf8"));
    } else {
      const fetched = await fetchSeriesWindowMarkets(r.series);
      evData = { discoveryEvents: fetched.discoveryEvents, confirmationEvents: fetched.confirmationEvents };
    }

    const discSelected: SampledEvent[] = selectEventsByHash(evData.discoveryEvents, MAX_EVENTS_PER_SERIES_PERIOD).map(
      (e) => ({ ...e, period: "discovery" as const }),
    );
    const confSelected: SampledEvent[] = selectEventsByHash(evData.confirmationEvents, MAX_EVENTS_PER_SERIES_PERIOD).map(
      (e) => ({ ...e, period: "confirmation" as const }),
    );
    const selectedMarketsCount =
      discSelected.reduce((s, e) => s + e.markets.length, 0) +
      confSelected.reduce((s, e) => s + e.markets.length, 0);

    top40.push({
      rank: i + 1,
      series: r.series,
      title: String(meta.title ?? ""),
      category: r.category,
      frequency: r.frequency,
      feeType: String(meta.fee_type ?? "quadratic"),
      feeMultiplier: Number(meta.fee_multiplier ?? 1),
      lifetimeVolumeFp: r.lifetimeVolumeFp,
      discoveryEventsTotal: r.discoveryEventsTotal,
      confirmationEventsTotal: r.confirmationEventsTotal,
      totalEventsInWindow: r.totalEventsInWindow,
      discoveryEventsSelected: discSelected.length,
      confirmationEventsSelected: confSelected.length,
      selectedMarketsCount,
      listingTruncated: r.listingTruncated,
      discoveryEvents: discSelected,
      confirmationEvents: confSelected,
    });
  }

  const frozen: FrozenSample = {
    createdAt: new Date().toISOString(),
    cutoff,
    eligibleSeriesCount: eligible.length,
    candidatePoolCount: allCounted.length,
    fullyCountedSeriesCount: allCounted.filter((r) => !r.screenedOut).length,
    screenedOutSeriesCount: allCounted.filter((r) => r.screenedOut).length,
    threshold40thEventCount: top40.length >= TOP_SERIES_LIMIT ? top40[TOP_SERIES_LIMIT - 1].totalEventsInWindow : 0,
    listingRequestsUsed: budget.totalRequests - startReqCount,
    top40,
    rankedCandidates: allCounted.sort((a, b) => b.totalEventsInWindow - a.totalEventsInWindow),
  };

  writeFileSync(samplePath, JSON.stringify(frozen, null, 2));
  // Clean up temporary per-series market caches to save disk space
  rmSync(seriesMarketsDir, { recursive: true, force: true });
  saveBudget();
  logProgress(
    "phase1_sample_frozen",
    `ok_top${top40.length}_T40_${frozen.threshold40thEventCount}_mkts_${top40.reduce((s, x) => s + x.selectedMarketsCount, 0)}_req_${budget.totalRequests}`,
  );
  return frozen;
}

// ---------- Phase 2: Resumable Trade Tape Fetching & Aggregation ----------

function emptyByBandSize(): Record<PriceBand, Record<SizeClass, BandSizeCell>> {
  const out = {} as Record<PriceBand, Record<SizeClass, BandSizeCell>>;
  for (const band of PRICE_BANDS) {
    out[band] = {
      small: { trades: 0, contracts: 0, makerPnlUsd: 0, takerNotionalUsd: 0, takerWinContracts: 0 },
      large: { trades: 0, contracts: 0, makerPnlUsd: 0, takerNotionalUsd: 0, takerWinContracts: 0 },
    };
  }
  return out;
}

async function fetchAndAggregateMarket(
  series: string,
  period: StudyPeriod,
  market: CompactMarket,
  cutoffMs: number,
  skipZeroVol: boolean,
): Promise<{ record: MarketAggregateRecord | null; budgetHit: boolean }> {
  const byBandSize = emptyByBandSize();

  if (skipZeroVol && market.volumeFp === 0) {
    return {
      record: {
        series,
        period,
        eventTicker: market.eventTicker,
        ticker: market.ticker,
        result: market.result,
        closeTime: market.closeTime,
        volumeFpListed: 0,
        skippedZeroVolume: true,
        tradesCount: 0,
        contracts: 0,
        makerPnlUsd: 0,
        truncated: false,
        liveTrades: 0,
        historicalTrades: 0,
        subCentLt1cContracts: 0,
        subCentGt99cContracts: 0,
        invalidTradesSkipped: 0,
        requestsUsed: 0,
        byBandSize,
      },
      budgetHit: false,
    };
  }

  // Determine which endpoints hold this market's trades (newest first)
  const endpoints: ("live" | "historical")[] = [];
  if (market.closeMs < cutoffMs) {
    endpoints.push("historical");
  } else if (market.openMs !== null && market.openMs >= cutoffMs) {
    endpoints.push("live");
  } else {
    endpoints.push("live", "historical");
  }

  const seenIds = new Set<string>();
  let tradesCount = 0;
  let contracts = 0;
  let makerPnlUsd = 0;
  let truncated = false;
  let liveTrades = 0;
  let historicalTrades = 0;
  let subCentLt1cContracts = 0;
  let subCentGt99cContracts = 0;
  let invalidTradesSkipped = 0;
  let reqsForMarket = 0;
  let errMsg: string | undefined;

  try {
    outer: for (let ei = 0; ei < endpoints.length; ei++) {
      const ep = endpoints[ei];
      const basePath = ep === "live" ? "/markets/trades" : "/historical/trades";
      let cursor = "";

      while (true) {
        const q = `${basePath}?ticker=${encodeURIComponent(market.ticker)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
        const r = await kalshiGet<{ trades?: Record<string, unknown>[]; cursor?: string }>(q);
        reqsForMarket++;
        const trs = r.trades ?? [];

        for (let ti = 0; ti < trs.length; ti++) {
          const tr = trs[ti];
          const tid =
            typeof tr.trade_id === "string" && tr.trade_id
              ? tr.trade_id
              : `${String(tr.created_time ?? "")}|${String(tr.taker_side ?? "")}|${String(tr.yes_price_dollars ?? "")}|${String(tr.count_fp ?? "")}|${ti}`;
          if (seenIds.has(tid)) continue;

          if (tradesCount >= MAX_TRADES_PER_MARKET) {
            truncated = true;
            break outer;
          }
          seenIds.add(tid);
          tradesCount++;
          if (ep === "live") liveTrades++;
          else historicalTrades++;

          const parsed = parseTrade({
            taker_side: tr.taker_side as string | undefined,
            yes_price_dollars: tr.yes_price_dollars as string | number | undefined,
            no_price_dollars: tr.no_price_dollars as string | number | undefined,
            count_fp: tr.count_fp as string | number | undefined,
            count: tr.count as string | number | undefined,
          });
          if (!parsed) {
            invalidTradesSkipped++;
            continue;
          }

          const band = assignPriceBand(parsed.takerPrice);
          if (!band) {
            invalidTradesSkipped++;
            continue;
          }

          const sizeClass = classifyTradeSize(parsed.contracts);
          const perCt = makerResultPerContract(parsed.takerPrice, parsed.takerSide, market.result);
          const pnl = parsed.contracts * perCt;
          const takerWon = parsed.takerSide === market.result;

          contracts += parsed.contracts;
          makerPnlUsd += pnl;
          if (parsed.takerPrice < 0.01) subCentLt1cContracts += parsed.contracts;
          if (parsed.takerPrice > 0.99) subCentGt99cContracts += parsed.contracts;

          const cell = byBandSize[band][sizeClass];
          cell.trades += 1;
          cell.contracts += parsed.contracts;
          cell.makerPnlUsd += pnl;
          cell.takerNotionalUsd += parsed.contracts * parsed.takerPrice;
          cell.takerWinContracts += takerWon ? parsed.contracts : 0;
        }

        cursor = r.cursor ?? "";
        if (tradesCount >= MAX_TRADES_PER_MARKET) {
          if (cursor || ei + 1 < endpoints.length) truncated = true;
          break outer;
        }
        if (!cursor || trs.length === 0) break;
      }
    }
  } catch (e) {
    if (e instanceof BudgetExhaustedError) {
      // Do NOT save a partial market aggregate when budget stops mid-market
      return { record: null, budgetHit: true };
    }
    errMsg = e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200);
    process.stderr.write(`  [err] ${market.ticker}: ${errMsg}\n`);
  }

  return {
    record: {
      series,
      period,
      eventTicker: market.eventTicker,
      ticker: market.ticker,
      result: market.result,
      closeTime: market.closeTime,
      volumeFpListed: market.volumeFp,
      skippedZeroVolume: false,
      tradesCount,
      contracts,
      makerPnlUsd,
      truncated,
      liveTrades,
      historicalTrades,
      subCentLt1cContracts,
      subCentGt99cContracts,
      invalidTradesSkipped,
      requestsUsed: reqsForMarket,
      ...(errMsg ? { error: errMsg } : {}),
      byBandSize,
    },
    budgetHit: false,
  };
}

async function runPhase2(sample: FrozenSample): Promise<void> {
  const marketsPath = join(dataDir, "markets.jsonl");
  const statusPath = join(dataDir, "fetch-status.json");
  const cutoffMs = Date.parse(sample.cutoff.trades_created_ts);

  const completedTickers = new Set<string>();
  let totalSaved = 0;
  let totalErrors = 0;
  let totalTruncated = 0;
  let totalSkippedZeroVol = 0;

  if (existsSync(marketsPath)) {
    const lines = readFileSync(marketsPath, "utf8").split("\n").filter(Boolean);
    for (const line of lines) {
      const rec = JSON.parse(line) as MarketAggregateRecord;
      completedTickers.add(rec.ticker);
      totalSaved++;
      if (rec.error) totalErrors++;
      if (rec.truncated) totalTruncated++;
      if (rec.skippedZeroVolume) totalSkippedZeroVol++;
    }
    process.stderr.write(`[phase2] Resumed with ${completedTickers.size} already-aggregated markets\n`);
  }

  logProgress("phase2_trades", `started_resumed_${completedTickers.size}_req_${budget.totalRequests}`);

  // Verify zero-volume fast path on the first 5 zero-volume markets before enabling skipZeroVol
  let zeroVolVerified = 0;
  let zeroVolHadTrades = false;
  let budgetStopped = false;
  let seriesCompleted = 0;
  let lastSeriesProcessed = "";
  let lastPeriodProcessed = "";
  let lastEventProcessed = "";

  outerAll: for (const ser of sample.top40) {
    let serAllDone = true;
    const periodLists: [StudyPeriod, SampledEvent[]][] = [
      ["discovery", ser.discoveryEvents],
      ["confirmation", ser.confirmationEvents],
    ];

    let serNewlyFetched = 0;
    for (const [period, events] of periodLists) {
      for (const ev of events) {
        for (const m of ev.markets) {
          if (completedTickers.has(m.ticker)) continue;

          const canSkipZero = !zeroVolHadTrades && zeroVolVerified >= 5;
          const res = await fetchAndAggregateMarket(ser.series, period, m, cutoffMs, canSkipZero);
          if (res.budgetHit || !res.record) {
            budgetStopped = true;
            serAllDone = false;
            break outerAll;
          }

          // Check zero-vol verification on first 5 zero-volume markets
          if (m.volumeFp === 0 && !res.record.skippedZeroVolume) {
            if (res.record.tradesCount > 0) {
              zeroVolHadTrades = true;
              process.stderr.write(`  [warn] zero-volume market ${m.ticker} actually had ${res.record.tradesCount} trades! Disabling zero-vol skip.\n`);
            } else {
              zeroVolVerified++;
            }
          }

          appendFileSync(marketsPath, JSON.stringify(res.record) + "\n", "utf8");
          completedTickers.add(m.ticker);
          totalSaved++;
          serNewlyFetched++;
          if (res.record.error) totalErrors++;
          if (res.record.truncated) totalTruncated++;
          if (res.record.skippedZeroVolume) totalSkippedZeroVol++;

          lastSeriesProcessed = ser.series;
          lastPeriodProcessed = period;
          lastEventProcessed = ev.eventTicker;

          if (totalSaved % 100 === 0) {
            saveBudget();
            process.stderr.write(
              `  [phase2] mkts=${totalSaved} ser=#${ser.rank}:${ser.series}(${period}) req=${budget.totalRequests}/${maxRequests} trunc=${totalTruncated} zeroSkip=${totalSkippedZeroVol}\n`,
            );
          }
        }
      }
    }

    if (serAllDone) {
      seriesCompleted++;
      if (serNewlyFetched > 0) {
        saveBudget();
        logProgress(
          `series_${String(ser.rank).padStart(2, "0")}_${ser.series}`,
          `done_mkts_${ser.selectedMarketsCount}_cumMkts_${totalSaved}_req_${budget.totalRequests}`,
        );
      }
    }
  }

  saveBudget();
  const totalSampledMarkets = sample.top40.reduce((s, x) => s + x.selectedMarketsCount, 0);
  const status = {
    finishedAt: new Date().toISOString(),
    budgetStopped,
    maxRequests,
    budget,
    totalSampledSeries: sample.top40.length,
    seriesFullyCompleted: seriesCompleted,
    totalSampledMarkets,
    marketsAggregated: completedTickers.size,
    marketsTruncated: totalTruncated,
    marketsSkippedZeroVolume: totalSkippedZeroVol,
    marketsWithErrors: totalErrors,
    zeroVolVerifiedCount: zeroVolVerified,
    zeroVolFastPathActive: !zeroVolHadTrades && zeroVolVerified >= 5,
    lastSeriesProcessed,
    lastPeriodProcessed,
    lastEventProcessed,
  };
  writeFileSync(statusPath, JSON.stringify(status, null, 2));
  logProgress(
    "phase2_trades",
    `${budgetStopped ? "stopped_at_budget" : "complete"}_ser_${seriesCompleted}/${sample.top40.length}_mkts_${completedTickers.size}/${totalSampledMarkets}_req_${budget.totalRequests}`,
  );
}

async function main(): Promise<void> {
  const sample = await buildOrLoadSample();
  if (sampleOnly) {
    process.stderr.write("[done] --sample-only specified; exiting after freezing sample.json\n");
    return;
  }
  await runPhase2(sample);
}

main().catch((err) => {
  saveBudget();
  logProgress("fetch_error", err instanceof Error ? err.message.slice(0, 120) : String(err).slice(0, 120));
  process.stderr.write(`[fatal] ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
