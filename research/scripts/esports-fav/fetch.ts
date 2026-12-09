/**
 * Resumable, strictly read-only Kalshi fetcher for Test F:
 * "favourites in live esports map markets, at quoted prices"
 * (research/reports/predeclared-2026-12-08-makers.md).
 *
 * Ground rules enforced:
 * - Public unauthenticated endpoints only (https://api.elections.kalshi.com/trade-api/v2)
 * - User-Agent: research-readonly/1.0
 * - Strictly sequential requests, >= 1,120 ms apart
 * - >= 6,000 ms pause on HTTP 429
 * - Hard cumulative HTTP request cap (default 6,000, including prior probe requests)
 * - Free disk space on C: checked before fetching and every 200 markets (stops cleanly < 10.5 GiB)
 * - Data directory size checked alongside disk space (stops cleanly >= 300 MiB)
 * - Phase 1 builds and freezes <dataDir>/sample.json BEFORE any price history is fetched
 * - Phase 2 resumes cleanly, skipping tickers already saved in <dataDir>/candles.jsonl
 *
 * Usage (from research/):
 *   node --import tsx scripts/esports-fav/fetch.ts [--sample-only] [--data-dir ...] [--max-requests 6000] [--prior-requests 3]
 */
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statfsSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  MAX_DATA_DIR_BYTES,
  MAX_EVENTS_PER_SERIES,
  MAX_HTTP_REQUESTS,
  MIN_FREE_DISK_BYTES,
  RATE_LIMIT_429_PAUSE_MS,
  REQUEST_MIN_INTERVAL_MS,
  REQUIRED_PRICE_LEVEL_STRUCTURE,
  resolveScheduledStart,
  selectEventsByHash,
  TARGET_SERIES,
  USER_AGENT,
  WINDOW_END_ISO,
  WINDOW_END_MS,
  WINDOW_END_SEC,
  WINDOW_START_ISO,
  WINDOW_START_MS,
  WINDOW_START_SEC,
  type BinaryResult,
  type CompactCandle,
  type TargetSeries,
} from "../../src/esportsfav/rules.js";

const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";
const PROGRESS_LOG =
  "C:/Users/Ryanp/Projects/create-typescript-server/.holding/esports-fav-progress.log";
const DEFAULT_DATA_DIR = "C:/Users/Ryanp/Projects/research-ideas-data/esports-fav";
const DEFAULT_TEST_S_SAMPLE = "C:/Users/Ryanp/Projects/research-ideas-data/maker-scale/sample.json";

/** Kalshi caps candlesticks at 5,000 periods/request; use 4,990 min chunks with 1-min overlap. */
const CANDLE_CHUNK_SECONDS = 4_990 * 60;
const CANDLE_CHUNK_OVERLAP_SECONDS = 60;

// ---------- CLI args ----------

const argv = process.argv.slice(2);
const argVal = (flag: string, fallback: string): string => {
  const idx = argv.indexOf(`--${flag}`);
  return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : fallback;
};
const dataDir = argVal("data-dir", DEFAULT_DATA_DIR);
const testSSamplePath = argVal("test-s-sample", DEFAULT_TEST_S_SAMPLE);
const sampleOnly = argv.includes("--sample-only");
const maxRequests = Number(argVal("max-requests", String(MAX_HTTP_REQUESTS)));
const priorRequestsArg = Number(argVal("prior-requests", "3"));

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

// ---------- Disk space & directory size checks ----------

function getFreeDiskBytes(drivePath = "C:/"): number {
  const st = statfsSync(drivePath);
  return Number(st.bavail) * Number(st.bsize);
}

function getDirBytes(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    try {
      const s = statSync(p);
      if (s.isFile()) total += s.size;
    } catch {
      // ignore transient files
    }
  }
  return total;
}

class DiskLimitError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "DiskLimitError";
  }
}

function checkStorageLimits(context: string): { freeGB: number; dataDirMB: number } {
  const freeBytes = getFreeDiskBytes("C:/");
  const dirBytes = getDirBytes(dataDir);
  const freeGB = freeBytes / (1024 ** 3);
  const dataDirMB = dirBytes / (1024 ** 2);
  if (freeBytes < MIN_FREE_DISK_BYTES) {
    throw new DiskLimitError(
      `Free disk space on C: is ${freeGB.toFixed(2)} GiB (< 10.5 GiB limit) at ${context}`,
    );
  }
  if (dirBytes >= MAX_DATA_DIR_BYTES) {
    throw new DiskLimitError(
      `Data directory size is ${dataDirMB.toFixed(1)} MiB (>= 300 MiB limit) at ${context}`,
    );
  }
  return { freeGB, dataDirMB };
}

// ---------- Budgeted sequential HTTP client ----------

interface BudgetState {
  priorProbeRequests: number;
  fetchScriptRequests: number;
  listingRequests: number;
  candleRequests: number;
  totalRequests: number;
  http429Count: number;
  http5xxCount: number;
  networkErrorCount: number;
  historicalFallbackCount: number;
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
    listingRequests: 0,
    candleRequests: 0,
    totalRequests: priorRequestsArg,
    http429Count: 0,
    http5xxCount: 0,
    networkErrorCount: 0,
    historicalFallbackCount: 0,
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

class HttpStatusError extends Error {
  readonly status: number;
  constructor(status: number, msg: string) {
    super(msg);
    this.name = "HttpStatusError";
    this.status = status;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastReqStartMs = 0;

async function kalshiGet<T>(path: string, category: "listing" | "candle"): Promise<T> {
  const url = `${KALSHI_BASE}${path}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (budget.priorProbeRequests + budget.fetchScriptRequests >= maxRequests) {
      saveBudget();
      throw new BudgetExhaustedError();
    }
    const wait = lastReqStartMs + REQUEST_MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastReqStartMs = Date.now();
    budget.fetchScriptRequests++;
    if (category === "listing") budget.listingRequests++;
    else budget.candleRequests++;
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
        const pauseMs =
          Number.isFinite(ra) && ra > 0
            ? Math.max(RATE_LIMIT_429_PAUSE_MS, ra * 1000)
            : RATE_LIMIT_429_PAUSE_MS + attempt * 2_000;
        process.stderr.write(
          `  [429] req#${budget.totalRequests} pausing ${pauseMs}ms on ${path.slice(0, 90)}\n`,
        );
        await sleep(pauseMs);
        continue;
      }
      if (r.status >= 500) {
        budget.http5xxCount++;
        const pauseMs = 2_000 * (attempt + 1);
        process.stderr.write(
          `  [${r.status}] req#${budget.totalRequests} pausing ${pauseMs}ms on ${path.slice(0, 90)}\n`,
        );
        await sleep(pauseMs);
        continue;
      }
      const text = await r.text();
      if (!r.ok) {
        throw new HttpStatusError(r.status, `HTTP ${r.status} ${path.slice(0, 90)}: ${text.slice(0, 200)}`);
      }
      return JSON.parse(text) as T;
    } catch (err) {
      if (err instanceof BudgetExhaustedError || err instanceof HttpStatusError) throw err;
      budget.networkErrorCount++;
      const pauseMs = 2_000 * (attempt + 1);
      process.stderr.write(
        `  [net] req#${budget.totalRequests} attempt ${attempt + 1} err=${err instanceof Error ? err.message : String(err)}\n`,
      );
      if (attempt === 5) throw err;
      await sleep(pauseMs);
    }
  }
  throw new Error(`Exceeded retry attempts for ${path}`);
}

// ---------- Sample types & Phase 1 (freeze sample.json) ----------

interface RawKalshiMarket {
  ticker: string;
  event_ticker: string;
  open_time: string;
  close_time: string;
  result?: string;
  status?: string;
  price_level_structure?: string;
  rules_primary?: string;
}

export interface SampleMarket {
  series: TargetSeries;
  eventTicker: string;
  match: string;
  mapNumber: number;
  ticker: string;
  result: BinaryResult;
  openTime: string;
  closeTime: string;
  scheduledStartUtc: number;
  priceLevelStructure: string;
}

export interface SampleEvent {
  series: TargetSeries;
  eventTicker: string;
  match: string;
  mapNumber: number;
  sha1: string;
  scheduledStartUtc: number;
  markets: SampleMarket[];
}

export interface SeriesFunnel {
  series: TargetSeries;
  rawMarketsListed: number;
  rawEventsListed: number;
  droppedOutsideWindow: number;
  droppedNonBinarySettlement: number;
  droppedNonLinearCent: number;
  priceLevelStructuresSeen: Record<string, number>;
  eventsAvailable: number;
  excludedAsInTestS: number;
  droppedStartTimeTotal: number;
  droppedStartTimeReasons: Record<string, number>;
  droppedStartTimeExamples: { eventTicker: string; reason: string; detail: string }[];
  eligibleBeforeCap: number;
  eventsTaken: number;
  marketsTaken: number;
  uniqueMatchesTaken: number;
}

export interface FrozenSample {
  createdAt: string;
  windowStartIso: string;
  windowEndIso: string;
  maxEventsPerSeries: number;
  testSExcludedCount: number;
  listingRequestsUsed: number;
  funnels: Record<TargetSeries, SeriesFunnel>;
  events: SampleEvent[];
  totalEventsTaken: number;
  totalMarketsTaken: number;
}

function loadTestSExcludedEvents(path: string): Set<string> {
  const raw = JSON.parse(readFileSync(path, "utf8")) as {
    top40: {
      series: string;
      discoveryEvents?: { eventTicker: string }[];
      confirmationEvents?: { eventTicker: string }[];
    }[];
  };
  const excluded = new Set<string>();
  for (const s of raw.top40 ?? []) {
    if (s.series === "KXCS2MAP" || s.series === "KXDOTA2MAP") {
      for (const e of [...(s.discoveryEvents ?? []), ...(s.confirmationEvents ?? [])]) {
        if (e.eventTicker) excluded.add(e.eventTicker);
      }
    }
  }
  return excluded;
}

async function listSettledMarketsForSeries(series: TargetSeries): Promise<RawKalshiMarket[]> {
  const byTicker = new Map<string, RawKalshiMarket>();
  let cursor = "";
  let pages = 0;

  while (true) {
    const q =
      `/markets?series_ticker=${encodeURIComponent(series)}` +
      `&status=settled&min_close_ts=${WINDOW_START_SEC}&max_close_ts=${WINDOW_END_SEC}&limit=1000` +
      (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
    const resp = await kalshiGet<{ markets?: RawKalshiMarket[]; cursor?: string }>(q, "listing");
    pages++;
    const markets = resp.markets ?? [];
    for (const m of markets) {
      if (m.ticker) byTicker.set(m.ticker, m);
    }
    const nextCursor = resp.cursor ?? "";
    process.stderr.write(
      `  [list] ${series} page=${pages} got=${markets.length} unique=${byTicker.size} cursor=${Boolean(nextCursor)}\n`,
    );
    if (!nextCursor || markets.length === 0) break;
    cursor = nextCursor;
  }

  return [...byTicker.values()];
}

async function buildAndFreezeSample(samplePath: string): Promise<FrozenSample> {
  const storage = checkStorageLimits("before-sample-listing");
  logProgress("sample", `starting freeGB=${storage.freeGB.toFixed(2)}`);

  const excluded = loadTestSExcludedEvents(testSSamplePath);
  const startListingReqs = budget.listingRequests;
  const funnels = {} as Record<TargetSeries, SeriesFunnel>;
  const allTakenEvents: SampleEvent[] = [];

  for (const series of TARGET_SERIES) {
    const rawMarkets = await listSettledMarketsForSeries(series);
    const byEvent = new Map<string, RawKalshiMarket[]>();
    const plsCounts: Record<string, number> = {};

    for (const m of rawMarkets) {
      const pls = m.price_level_structure ?? "(missing)";
      plsCounts[pls] = (plsCounts[pls] ?? 0) + 1;
      const arr = byEvent.get(m.event_ticker) ?? [];
      arr.push(m);
      byEvent.set(m.event_ticker, arr);
    }

    let droppedOutsideWindow = 0;
    let droppedNonBinarySettlement = 0;
    let droppedNonLinearCent = 0;
    let eventsAvailable = 0;
    let excludedAsInTestS = 0;
    let droppedStartTimeTotal = 0;
    const droppedStartTimeReasons: Record<string, number> = {};
    const droppedStartTimeExamples: { eventTicker: string; reason: string; detail: string }[] = [];

    const eligible: Omit<SampleEvent, "sha1">[] = [];

    for (const [eventTicker, markets] of byEvent.entries()) {
      // 1. All markets of event closed within [2026-11-01 00:00 UTC, 2026-12-08 00:00 UTC]
      const inWindow = markets.every((m) => {
        const cMs = Date.parse(m.close_time);
        return Number.isFinite(cMs) && cMs >= WINDOW_START_MS && cMs <= WINDOW_END_MS;
      });
      if (!inWindow) {
        droppedOutsideWindow++;
        continue;
      }

      // 2. All markets settled yes or no
      const allBinary = markets.every((m) => {
        const r = String(m.result ?? "").toLowerCase();
        return r === "yes" || r === "no";
      });
      if (!allBinary) {
        droppedNonBinarySettlement++;
        continue;
      }

      // 3. All markets on 1-cent price grid (linear_cent)
      const allLinearCent = markets.every(
        (m) => m.price_level_structure === REQUIRED_PRICE_LEVEL_STRUCTURE,
      );
      if (!allLinearCent) {
        droppedNonLinearCent++;
        continue;
      }

      eventsAvailable++;

      // 4. Exclude Test S events
      if (excluded.has(eventTicker)) {
        excludedAsInTestS++;
        continue;
      }

      // 5. Parse & cross-check scheduled start time from ticker and rules_primary for every market
      let startOk = true;
      let resolvedStartUtc = 0;
      let resolvedMatch = "";
      let resolvedMapNumber = 0;
      let failReason = "";
      let failDetail = "";

      for (const m of markets) {
        const res = resolveScheduledStart(eventTicker, m.rules_primary ?? "");
        if (!res.ok) {
          startOk = false;
          failReason = res.reason;
          failDetail = res.detail;
          break;
        }
        if (resolvedStartUtc === 0) {
          resolvedStartUtc = res.scheduledStartUtc;
          resolvedMatch = res.match;
          resolvedMapNumber = res.mapNumber;
        } else if (res.scheduledStartUtc !== resolvedStartUtc) {
          startOk = false;
          failReason = "disagree_across_event_markets";
          failDetail = `Markets in ${eventTicker} disagreed on scheduledStartUtc`;
          break;
        }
      }

      if (!startOk) {
        droppedStartTimeTotal++;
        droppedStartTimeReasons[failReason] = (droppedStartTimeReasons[failReason] ?? 0) + 1;
        if (droppedStartTimeExamples.length < 15) {
          droppedStartTimeExamples.push({ eventTicker, reason: failReason, detail: failDetail });
        }
        continue;
      }

      // Sort markets deterministically by ticker
      const sampleMarkets: SampleMarket[] = [...markets]
        .sort((a, b) => (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0))
        .map((m) => ({
          series,
          eventTicker,
          match: resolvedMatch,
          mapNumber: resolvedMapNumber,
          ticker: m.ticker,
          result: String(m.result).toLowerCase() as BinaryResult,
          openTime: m.open_time,
          closeTime: m.close_time,
          scheduledStartUtc: resolvedStartUtc,
          priceLevelStructure: m.price_level_structure ?? REQUIRED_PRICE_LEVEL_STRUCTURE,
        }));

      eligible.push({
        series,
        eventTicker,
        match: resolvedMatch,
        mapNumber: resolvedMapNumber,
        scheduledStartUtc: resolvedStartUtc,
        markets: sampleMarkets,
      });
    }

    const taken = selectEventsByHash(eligible, MAX_EVENTS_PER_SERIES);
    const marketsTaken = taken.reduce((acc, e) => acc + e.markets.length, 0);
    const uniqueMatchesTaken = new Set(taken.map((e) => e.match)).size;

    funnels[series] = {
      series,
      rawMarketsListed: rawMarkets.length,
      rawEventsListed: byEvent.size,
      droppedOutsideWindow,
      droppedNonBinarySettlement,
      droppedNonLinearCent,
      priceLevelStructuresSeen: plsCounts,
      eventsAvailable,
      excludedAsInTestS,
      droppedStartTimeTotal,
      droppedStartTimeReasons,
      droppedStartTimeExamples,
      eligibleBeforeCap: eligible.length,
      eventsTaken: taken.length,
      marketsTaken,
      uniqueMatchesTaken,
    };

    allTakenEvents.push(...taken);
    logProgress(
      "sample",
      `${series} avail=${eventsAvailable} exclTestS=${excludedAsInTestS} dropStart=${droppedStartTimeTotal} eligible=${eligible.length} taken=${taken.length} mkts=${marketsTaken}`,
    );
  }

  const frozen: FrozenSample = {
    createdAt: new Date().toISOString(),
    windowStartIso: WINDOW_START_ISO,
    windowEndIso: WINDOW_END_ISO,
    maxEventsPerSeries: MAX_EVENTS_PER_SERIES,
    testSExcludedCount: excluded.size,
    listingRequestsUsed: budget.listingRequests - startListingReqs,
    funnels,
    events: allTakenEvents,
    totalEventsTaken: allTakenEvents.length,
    totalMarketsTaken: allTakenEvents.reduce((acc, e) => acc + e.markets.length, 0),
  };

  const tmpPath = `${samplePath}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(frozen, null, 2));
  renameSync(tmpPath, samplePath);
  saveBudget();
  logProgress(
    "sample",
    `frozen events=${frozen.totalEventsTaken} markets=${frozen.totalMarketsTaken} reqs=${budget.totalRequests}`,
  );
  return frozen;
}

// ---------- Phase 2: Resumable candlestick fetching ----------

interface RawKalshiCandle {
  end_period_ts: number;
  yes_bid?: Record<string, string | number | null | undefined>;
  yes_ask?: Record<string, string | number | null | undefined>;
  price?: Record<string, string | number | null | undefined>;
  volume_fp?: string | number;
  volume?: string | number;
}

function parseNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function candleField(
  obj: Record<string, string | number | null | undefined> | undefined,
  key: string,
): number | null {
  if (!obj) return null;
  return parseNum(obj[`${key}_dollars`]) ?? parseNum(obj[key]);
}

function toCompactCandle(c: RawKalshiCandle): CompactCandle | null {
  if (!Number.isFinite(c.end_period_ts)) return null;
  const bidClose = candleField(c.yes_bid, "close");
  const askClose = candleField(c.yes_ask, "close");
  const askHigh = candleField(c.yes_ask, "high");
  const volume = parseNum(c.volume_fp) ?? parseNum(c.volume) ?? 0;
  const priceOpen = candleField(c.price, "open");
  const priceClose = candleField(c.price, "close");
  return [c.end_period_ts, bidClose, askClose, askHigh, volume, priceOpen, priceClose];
}

async function fetchMarketCandles(m: SampleMarket): Promise<CompactCandle[]> {
  const openMs = Date.parse(m.openTime);
  const closeMs = Date.parse(m.closeTime);
  const startSec = Math.floor(openMs / 1000) - 60;
  const endSec = Math.ceil(closeMs / 1000) + 60;

  const byTs = new Map<number, CompactCandle>();
  let useHistorical = false;

  // Page strictly sequentially with 1-minute overlap so nothing can be lost at chunk boundaries.
  const stepSec = CANDLE_CHUNK_SECONDS - CANDLE_CHUNK_OVERLAP_SECONDS;
  for (let s = startSec; s < endSec; s += stepSec) {
    const e = Math.min(endSec, s + CANDLE_CHUNK_SECONDS);
    const qs = `?start_ts=${s}&end_ts=${e}&period_interval=1`;
    const livePath = `/series/${encodeURIComponent(m.series)}/markets/${encodeURIComponent(m.ticker)}/candlesticks${qs}`;
    const histPath = `/historical/markets/${encodeURIComponent(m.ticker)}/candlesticks${qs}`;

    let rawList: RawKalshiCandle[] | null | undefined;
    if (!useHistorical) {
      try {
        const resp = await kalshiGet<{ candlesticks?: RawKalshiCandle[] | null }>(livePath, "candle");
        rawList = resp.candlesticks;
      } catch (err) {
        if (err instanceof HttpStatusError && err.status === 404) {
          useHistorical = true;
          budget.historicalFallbackCount++;
        } else {
          throw err;
        }
      }
    }
    if (useHistorical) {
      const resp = await kalshiGet<{ candlesticks?: RawKalshiCandle[] | null }>(histPath, "candle");
      rawList = resp.candlesticks;
    }

    for (const c of rawList ?? []) {
      const compact = toCompactCandle(c);
      if (compact) byTs.set(compact[0], compact);
    }

    if (e >= endSec) break;
  }

  return [...byTs.values()].sort((a, b) => a[0] - b[0]);
}

export interface CandleRecord {
  series: TargetSeries;
  eventTicker: string;
  match: string;
  ticker: string;
  result: BinaryResult;
  openTime: string;
  closeTime: string;
  scheduledStartUtc: number;
  candles: CompactCandle[];
}

interface FetchStatus {
  completed: boolean;
  stoppedReason: string | null;
  marketsTotal: number;
  marketsSaved: number;
  marketsFailed: number;
  failedTickers: { ticker: string; error: string }[];
  totalRequests: number;
  http429Count: number;
  http5xxCount: number;
  networkErrorCount: number;
  historicalFallbackCount: number;
  freeDiskGiB: number;
  dataDirMiB: number;
  updatedAt: string;
}

function loadSavedTickers(candlesPath: string): Set<string> {
  const saved = new Set<string>();
  if (!existsSync(candlesPath)) return saved;
  const content = readFileSync(candlesPath, "utf8");
  for (const line of content.split("\n")) {
    if (!line.trim()) continue;
    const obj = JSON.parse(line) as { ticker?: string };
    if (obj.ticker) saved.add(obj.ticker);
  }
  return saved;
}

async function main(): Promise<void> {
  const samplePath = join(dataDir, "sample.json");
  const candlesPath = join(dataDir, "candles.jsonl");
  const statusPath = join(dataDir, "fetch-status.json");

  let sample: FrozenSample;
  if (existsSync(samplePath)) {
    sample = JSON.parse(readFileSync(samplePath, "utf8")) as FrozenSample;
    logProgress(
      "sample",
      `loaded_frozen events=${sample.totalEventsTaken} markets=${sample.totalMarketsTaken}`,
    );
  } else {
    sample = await buildAndFreezeSample(samplePath);
  }

  if (sampleOnly) {
    process.stdout.write(
      JSON.stringify(
        {
          samplePath,
          totalEventsTaken: sample.totalEventsTaken,
          totalMarketsTaken: sample.totalMarketsTaken,
          funnels: sample.funnels,
          budget,
        },
        null,
        2,
      ) + "\n",
    );
    return;
  }

  const allMarkets: SampleMarket[] = [];
  for (const ev of sample.events) {
    allMarkets.push(...ev.markets);
  }

  const savedTickers = loadSavedTickers(candlesPath);
  const failedTickers: { ticker: string; error: string }[] = [];
  let stoppedReason: string | null = null;

  const initStorage = checkStorageLimits("before-candles-fetch");
  logProgress(
    "fetch",
    `start already_saved=${savedTickers.size}/${allMarkets.length} reqs=${budget.totalRequests} freeGB=${initStorage.freeGB.toFixed(2)}`,
  );

  let fetchedThisRun = 0;

  for (const m of allMarkets) {
    if (savedTickers.has(m.ticker)) continue;

    // Check free space on C: and data dir size every 200 markets fetched
    if (fetchedThisRun > 0 && fetchedThisRun % 200 === 0) {
      try {
        const st = checkStorageLimits(`after-${savedTickers.size}-markets`);
        logProgress(
          "disk",
          `ok saved=${savedTickers.size}/${allMarkets.length} freeGB=${st.freeGB.toFixed(2)} dataMB=${st.dataDirMB.toFixed(1)}`,
        );
      } catch (err) {
        stoppedReason = err instanceof Error ? err.message : String(err);
        logProgress("fetch", `stopped_disk ${stoppedReason}`);
        break;
      }
    }

    try {
      const candles = await fetchMarketCandles(m);
      const record: CandleRecord = {
        series: m.series,
        eventTicker: m.eventTicker,
        match: m.match,
        ticker: m.ticker,
        result: m.result,
        openTime: m.openTime,
        closeTime: m.closeTime,
        scheduledStartUtc: m.scheduledStartUtc,
        candles,
      };
      appendFileSync(candlesPath, JSON.stringify(record) + "\n", "utf8");
      savedTickers.add(m.ticker);
      fetchedThisRun++;

      if (savedTickers.size % 100 === 0 || savedTickers.size === allMarkets.length) {
        const freeGB = getFreeDiskBytes("C:/") / (1024 ** 3);
        const dataMB = getDirBytes(dataDir) / (1024 ** 2);
        logProgress(
          "fetch",
          `saved=${savedTickers.size}/${allMarkets.length} reqs=${budget.totalRequests} 429=${budget.http429Count} freeGB=${freeGB.toFixed(2)} dataMB=${dataMB.toFixed(1)}`,
        );
      }
    } catch (err) {
      if (err instanceof BudgetExhaustedError) {
        stoppedReason = err.message;
        logProgress("fetch", `stopped_budget ${stoppedReason}`);
        break;
      }
      const msg = err instanceof Error ? err.message : String(err);
      failedTickers.push({ ticker: m.ticker, error: msg });
      process.stderr.write(`  [error] ${m.ticker}: ${msg}\n`);
    }
  }

  saveBudget();
  const finalFreeGiB = getFreeDiskBytes("C:/") / (1024 ** 3);
  const finalDataMiB = getDirBytes(dataDir) / (1024 ** 2);
  const completed =
    stoppedReason === null &&
    savedTickers.size === allMarkets.length &&
    failedTickers.length === 0;

  const status: FetchStatus = {
    completed,
    stoppedReason,
    marketsTotal: allMarkets.length,
    marketsSaved: savedTickers.size,
    marketsFailed: failedTickers.length,
    failedTickers,
    totalRequests: budget.totalRequests,
    http429Count: budget.http429Count,
    http5xxCount: budget.http5xxCount,
    networkErrorCount: budget.networkErrorCount,
    historicalFallbackCount: budget.historicalFallbackCount,
    freeDiskGiB: Number(finalFreeGiB.toFixed(3)),
    dataDirMiB: Number(finalDataMiB.toFixed(3)),
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(statusPath, JSON.stringify(status, null, 2));
  logProgress(
    "fetch",
    `finished completed=${completed} saved=${status.marketsSaved}/${status.marketsTotal} failed=${status.marketsFailed} reqs=${status.totalRequests}`,
  );

  process.stdout.write(JSON.stringify(status, null, 2) + "\n");
  if (!completed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  saveBudget();
  logProgress("fetch", `fatal ${err instanceof Error ? err.message : String(err)}`);
  console.error(err);
  process.exit(1);
});
