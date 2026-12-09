/**
 * Pre-declared rules, pure functions, and statistical helpers for Test F:
 * "favourites in live esports map markets, at quoted prices"
 * (research/reports/predeclared-2026-12-08-makers.md).
 *
 * Every constant and threshold is fixed by the pre-declaration and must not be tuned.
 */
import { createHash } from "node:crypto";

// ---------- Pre-declared constants (fixed 2026-12-09 04:33 UTC) ----------

export const USER_AGENT = "research-readonly/1.0";
export const REQUEST_MIN_INTERVAL_MS = 1_120; // strictly >= 1,100 ms
export const RATE_LIMIT_429_PAUSE_MS = 6_000;
export const MAX_HTTP_REQUESTS = 6_000;
export const MIN_FREE_DISK_BYTES = Math.ceil(10.5 * 1024 * 1024 * 1024); // 10.5 GiB
export const MAX_DATA_DIR_BYTES = 300 * 1024 * 1024; // 300 MiB

export const TARGET_SERIES = ["KXCS2MAP", "KXDOTA2MAP"] as const;
export type TargetSeries = (typeof TARGET_SERIES)[number];

export const WINDOW_START_ISO = "2026-11-01T00:00:00Z";
export const WINDOW_END_ISO = "2026-12-08T00:00:00Z";
export const WINDOW_START_MS = Date.parse(WINDOW_START_ISO);
export const WINDOW_END_MS = Date.parse(WINDOW_END_ISO);
export const WINDOW_START_SEC = Math.floor(WINDOW_START_MS / 1000);
export const WINDOW_END_SEC = Math.floor(WINDOW_END_MS / 1000);

export const MAX_EVENTS_PER_SERIES = 500;
export const REQUIRED_PRICE_LEVEL_STRUCTURE = "linear_cent";

/** Primary signal & entry parameters. */
export const PRIMARY_MIN_ASK = 0.85;
export const PRIMARY_MAX_ASK = 0.94;
export const PRIMARY_MAX_SPREAD = 0.05;
export const PRIMARY_ENTRY_CAP = 0.96;

/** Reported-but-not-deciding Cut (1) parameters. */
export const CUT1_MIN_ASK = 0.65;
export const CUT1_MAX_ASK = 0.84;
export const CUT1_ENTRY_CAP = 0.86;

/** Reported-but-not-deciding Cut (3) volume threshold. */
export const CUT3_MIN_VOLUME = 500;

/** Cost model: Kalshi quadratic taker fee on a 100-contract order, rounded up to the cent. */
export const TAKER_FEE_RATE = 0.07;
export const TAKER_FEE_ORDER_CONTRACTS = 100;

/** Pre-declared pass rule thresholds. */
export const PASS_MIN_ENTRIES = 300;
export const PASS_MIN_MATCHES = 120;
export const PASS_MIN_MEAN_CENTS = 1.0;
export const PASS_MIN_T_STAT = 2.5;

export type BinaryResult = "yes" | "no";

/** Compact candle tuple stored in candles.jsonl. */
export type CompactCandle = [
  endTs: number,
  bidClose: number | null,
  askClose: number | null,
  askHigh: number | null,
  volume: number,
  priceOpen: number | null,
  priceClose: number | null,
];

export interface MinuteBar {
  /** Period end timestamp in Unix seconds (always a multiple of 60); bar covers [endTs - 60, endTs]. */
  endTs: number;
  bidClose: number;
  askClose: number;
  askHigh: number;
  volume: number;
  priceOpen: number | null;
  priceClose: number | null;
  /** True when the minute was absent from Kalshi's response and carried forward from the previous minute. */
  carried: boolean;
}

// ---------- Exact price-unit helpers (1 bp = $0.0001 = 0.01 cent) ----------

export function dollarsToBp(dollars: number): number {
  return Math.round(dollars * 10_000);
}

// ---------- Deterministic SHA-1 event ordering ----------

export function eventTickerHash(eventTicker: string): string {
  return createHash("sha1").update(eventTicker, "utf8").digest("hex");
}

export function selectEventsByHash<T extends { eventTicker: string }>(
  events: readonly T[],
  limit = MAX_EVENTS_PER_SERIES,
): (T & { sha1: string })[] {
  const withHash = events.map((e) => ({ ...e, sha1: eventTickerHash(e.eventTicker) }));
  withHash.sort((a, b) => {
    if (a.sha1 < b.sha1) return -1;
    if (a.sha1 > b.sha1) return 1;
    return a.eventTicker < b.eventTicker ? -1 : a.eventTicker > b.eventTicker ? 1 : 0;
  });
  return withHash.slice(0, limit);
}

// ---------- New York timezone & ticker/rules parsing ----------

export interface LocalDateTime {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
}

export type EasternTz = "EST" | "EDT";

const MONTH_MAP: Readonly<Record<string, number>> = {
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12,
};

function isValidCalendarDateTime(dt: LocalDateTime): boolean {
  if (
    !Number.isInteger(dt.year) ||
    !Number.isInteger(dt.month) ||
    !Number.isInteger(dt.day) ||
    !Number.isInteger(dt.hour) ||
    !Number.isInteger(dt.minute)
  ) {
    return false;
  }
  if (dt.month < 1 || dt.month > 12) return false;
  if (dt.day < 1 || dt.day > 31) return false;
  if (dt.hour < 0 || dt.hour > 23) return false;
  if (dt.minute < 0 || dt.minute > 59) return false;
  const check = new Date(Date.UTC(dt.year, dt.month - 1, dt.day));
  return (
    check.getUTCFullYear() === dt.year &&
    check.getUTCMonth() === dt.month - 1 &&
    check.getUTCDate() === dt.day
  );
}

/**
 * Day-of-month of the nth weekday (0=Sunday..6=Saturday) in a given year and month (1..12).
 */
function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): number {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = (weekday - firstDow + 7) % 7;
  return 1 + offset + (nth - 1) * 7;
}

/**
 * Classify a wall-clock New York LocalDateTime under US DST rules (2007+):
 * - Spring forward: 2nd Sunday in March at 02:00 EST -> 03:00 EDT (02:00..02:59 nonexistent)
 * - Fall back: 1st Sunday in November at 02:00 EDT -> 01:00 EST (01:00..01:59 ambiguous: EDT or EST)
 *
 * For 2026: DST begins 2026-03-08 07:00 UTC and ends 2026-11-01 06:00 UTC.
 */
export function classifyNewYorkLocalTime(
  dt: LocalDateTime,
): "EST" | "EDT" | "AMBIGUOUS" | "NONEXISTENT" | "INVALID" {
  if (!isValidCalendarDateTime(dt)) return "INVALID";

  const dstStartDay = nthWeekdayOfMonth(dt.year, 3, 0, 2); // 2nd Sunday of March
  const dstEndDay = nthWeekdayOfMonth(dt.year, 11, 0, 1); // 1st Sunday of November

  const key = (m: number, d: number, h: number, min: number) =>
    ((m * 100 + d) * 100 + h) * 100 + min;

  const cur = key(dt.month, dt.day, dt.hour, dt.minute);
  const springGapStart = key(3, dstStartDay, 2, 0);
  const springGapEnd = key(3, dstStartDay, 3, 0);
  const fallFoldStart = key(11, dstEndDay, 1, 0);
  const fallFoldEnd = key(11, dstEndDay, 2, 0);

  if (cur < springGapStart) return "EST";
  if (cur < springGapEnd) return "NONEXISTENT";
  if (cur < fallFoldStart) return "EDT";
  if (cur < fallFoldEnd) return "AMBIGUOUS";
  return "EST";
}

/**
 * Convert a New York wall-clock LocalDateTime to Unix seconds (UTC).
 *
 * When `tzHint` is provided:
 * - For unambiguous times, `tzHint` must agree with New York's actual DST status, else returns null.
 * - For the fall-back ambiguous hour (e.g. 2026-11-01 01:00..01:59), `tzHint` selects EDT (UTC-4) or EST (UTC-5).
 * When `tzHint` is omitted:
 * - For unambiguous times, uses the exact NY offset (EDT=-4h, EST=-5h).
 * - For the fall-back ambiguous hour, returns null (caller must disambiguate).
 */
export function newYorkLocalToUtcSec(dt: LocalDateTime, tzHint?: EasternTz): number | null {
  const kind = classifyNewYorkLocalTime(dt);
  if (kind === "INVALID" || kind === "NONEXISTENT") return null;

  let resolvedTz: EasternTz;
  if (kind === "AMBIGUOUS") {
    if (!tzHint) return null;
    resolvedTz = tzHint;
  } else {
    if (tzHint && tzHint !== kind) return null;
    resolvedTz = kind;
  }

  const offsetHours = resolvedTz === "EDT" ? 4 : 5;
  const utcMs = Date.UTC(dt.year, dt.month - 1, dt.day, dt.hour + offsetHours, dt.minute, 0, 0);
  return Math.floor(utcMs / 1000);
}

export interface ParsedEventTicker {
  series: string;
  match: string;
  mapNumber: number;
  localTime: LocalDateTime;
}

/**
 * Parse a Kalshi esports map event ticker such as:
 *   KXDOTA2MAP-26DEC020930FRO1WIN-1
 *   KXCS2MAP-26OCT0410001WING2-1
 *
 * Extracts series, match (event ticker without trailing -<map>), mapNumber, and New York local time.
 */
export function parseEventTicker(eventTicker: string): ParsedEventTicker | null {
  const m = /^([A-Z0-9]+)-(\d{2})([A-Z]{3})(\d{2})(\d{2})(\d{2})([A-Z0-9]+)-(\d+)$/.exec(
    eventTicker.trim(),
  );
  if (!m) return null;

  const series = m[1];
  const yy = Number(m[2]);
  const monStr = m[3];
  const day = Number(m[4]);
  const hour = Number(m[5]);
  const minute = Number(m[6]);
  const mapNumber = Number(m[8]);

  const month = MONTH_MAP[monStr];
  if (!month || !Number.isInteger(mapNumber) || mapNumber <= 0) return null;

  const localTime: LocalDateTime = {
    year: 2000 + yy,
    month,
    day,
    hour,
    minute,
  };
  if (!isValidCalendarDateTime(localTime)) return null;

  const match = eventTicker.trim().slice(0, eventTicker.trim().lastIndexOf("-"));
  return { series, match, mapNumber, localTime };
}

export interface ParsedRulesStartTime {
  localTime: LocalDateTime;
  tz: EasternTz;
}

/**
 * Parse the scheduled match start time from Kalshi's `rules_primary`, e.g.:
 *   "... originally scheduled for Dec 2, 2026 at 9:30 AM EST, then the market resolves to Yes."
 */
export function parseRulesPrimaryStartTime(rulesPrimary: string): ParsedRulesStartTime | null {
  if (typeof rulesPrimary !== "string" || !rulesPrimary) return null;
  const m =
    /originally\s+scheduled\s+for\s+([A-Za-z]{3,9})\.?\s+(\d{1,2}),\s+(\d{4})\s+at\s+(\d{1,2}):(\d{2})\s*(AM|PM)\s+(EST|EDT)\b/i.exec(
      rulesPrimary,
    );
  if (!m) return null;

  const month = MONTH_MAP[m[1].toUpperCase()];
  const day = Number(m[2]);
  const year = Number(m[3]);
  const hour12 = Number(m[4]);
  const minute = Number(m[5]);
  const ampm = m[6].toUpperCase();
  const tz = m[7].toUpperCase() as EasternTz;

  if (!month || hour12 < 1 || hour12 > 12) return null;
  const hour = ampm === "AM" ? (hour12 === 12 ? 0 : hour12) : hour12 === 12 ? 12 : hour12 + 12;

  const localTime: LocalDateTime = { year, month, day, hour, minute };
  if (!isValidCalendarDateTime(localTime)) return null;

  return { localTime, tz };
}

export type ScheduledStartResolution =
  | {
      ok: true;
      series: string;
      match: string;
      mapNumber: number;
      scheduledStartUtc: number;
      tz: EasternTz;
      localTime: LocalDateTime;
    }
  | {
      ok: false;
      reason:
        | "unreadable_ticker"
        | "unreadable_rules"
        | "disagree_local_time"
        | "disagree_ny_dst"
        | "nonexistent_local_time";
      detail: string;
    };

/**
 * Parse and cross-check an event's scheduled start from its event ticker and `rules_primary`.
 * Drops the event if either is unreadable or if they disagree (including DST mismatch).
 */
export function resolveScheduledStart(
  eventTicker: string,
  rulesPrimary: string,
): ScheduledStartResolution {
  const ticker = parseEventTicker(eventTicker);
  if (!ticker) {
    return { ok: false, reason: "unreadable_ticker", detail: `Cannot parse event ticker: ${eventTicker}` };
  }

  const rules = parseRulesPrimaryStartTime(rulesPrimary);
  if (!rules) {
    return {
      ok: false,
      reason: "unreadable_rules",
      detail: `Cannot parse scheduled start from rules_primary for ${eventTicker}`,
    };
  }

  const a = ticker.localTime;
  const b = rules.localTime;
  if (
    a.year !== b.year ||
    a.month !== b.month ||
    a.day !== b.day ||
    a.hour !== b.hour ||
    a.minute !== b.minute
  ) {
    return {
      ok: false,
      reason: "disagree_local_time",
      detail: `Ticker ${a.year}-${a.month}-${a.day} ${a.hour}:${a.minute} != rules ${b.year}-${b.month}-${b.day} ${b.hour}:${b.minute} ${rules.tz}`,
    };
  }

  const kind = classifyNewYorkLocalTime(a);
  if (kind === "NONEXISTENT" || kind === "INVALID") {
    return {
      ok: false,
      reason: "nonexistent_local_time",
      detail: `Invalid/nonexistent NY local time for ${eventTicker}`,
    };
  }

  const utcSec = newYorkLocalToUtcSec(a, rules.tz);
  if (utcSec === null) {
    return {
      ok: false,
      reason: "disagree_ny_dst",
      detail: `Rules timezone ${rules.tz} disagrees with America/New_York DST (${kind}) for ${eventTicker}`,
    };
  }

  return {
    ok: true,
    series: ticker.series,
    match: ticker.match,
    mapNumber: ticker.mapNumber,
    scheduledStartUtc: utcSec,
    tz: rules.tz,
    localTime: a,
  };
}

// ---------- Carry-forward one-minute series ----------

/**
 * Build a dense 1-minute series from sparse Kalshi candlesticks up to the last complete minute
 * at or before `closeTsSec` (floor(closeTsSec / 60) * 60).
 *
 * Rules (pre-declared):
 * - Missing minutes carry forward the previous minute's closing bid and ask.
 * - That carried ask also counts as the missing minute's high.
 * - Missing minutes have volume = 0 and priceOpen = priceClose = null.
 * - No minutes are fabricated before the first usable candle or after closeTsSec.
 */
export function buildMinuteSeries(
  rawCandles: readonly CompactCandle[],
  closeTsSec: number,
): MinuteBar[] {
  if (!Number.isFinite(closeTsSec) || rawCandles.length === 0) return [];

  const lastFullMinuteEndTs = Math.floor(closeTsSec / 60) * 60;
  const byTs = new Map<number, CompactCandle>();

  for (const c of rawCandles) {
    const endTs = c[0];
    if (!Number.isFinite(endTs) || endTs > lastFullMinuteEndTs) continue;
    // Kalshi 1-minute candlesticks end on 60s boundaries; keep latest if duplicate.
    if (endTs % 60 !== 0) continue;
    byTs.set(endTs, c);
  }

  if (byTs.size === 0) return [];

  const sortedTs = [...byTs.keys()].sort((a, b) => a - b);

  // Locate first candle with both closing bid and closing ask present.
  let startIdx = -1;
  for (let i = 0; i < sortedTs.length; i++) {
    const c = byTs.get(sortedTs[i])!;
    if (c[1] !== null && Number.isFinite(c[1]) && c[2] !== null && Number.isFinite(c[2])) {
      startIdx = i;
      break;
    }
  }
  if (startIdx < 0) return [];

  const firstEndTs = sortedTs[startIdx];
  const bars: MinuteBar[] = [];

  let prevBid = 0;
  let prevAsk = 1;

  for (let ts = firstEndTs; ts <= lastFullMinuteEndTs; ts += 60) {
    const raw = byTs.get(ts);
    if (raw) {
      const bidClose = raw[1] !== null && Number.isFinite(raw[1]) ? raw[1] : prevBid;
      const askClose = raw[2] !== null && Number.isFinite(raw[2]) ? raw[2] : prevAsk;
      const rawAskHigh = raw[3] !== null && Number.isFinite(raw[3]) ? raw[3] : askClose;
      const askHigh = Math.max(rawAskHigh, askClose);
      const volume = Number.isFinite(raw[4]) ? raw[4] : 0;
      const priceOpen = raw[5] !== null && Number.isFinite(raw[5]) ? raw[5] : null;
      const priceClose = raw[6] !== null && Number.isFinite(raw[6]) ? raw[6] : null;

      bars.push({
        endTs: ts,
        bidClose,
        askClose,
        askHigh,
        volume,
        priceOpen,
        priceClose,
        carried: false,
      });
      prevBid = bidClose;
      prevAsk = askClose;
    } else {
      bars.push({
        endTs: ts,
        bidClose: prevBid,
        askClose: prevAsk,
        askHigh: prevAsk,
        volume: 0,
        priceOpen: null,
        priceClose: null,
        carried: true,
      });
    }
  }

  return bars;
}

// ---------- Signal & entry evaluation ----------

export type TimeFilterMode = "at_or_after_start" | "before_start";
export type EntryMode = "t_plus_1_ask_high" | "t_close";

export interface StrategyConfig {
  minAsk: number;
  maxAsk: number;
  maxSpread: number;
  entryCap: number;
  timeFilter: TimeFilterMode;
  entryMode: EntryMode;
  minVolume?: number;
  requireCloseAboveOpen?: boolean;
}

export const PRIMARY_CONFIG: StrategyConfig = {
  minAsk: PRIMARY_MIN_ASK,
  maxAsk: PRIMARY_MAX_ASK,
  maxSpread: PRIMARY_MAX_SPREAD,
  entryCap: PRIMARY_ENTRY_CAP,
  timeFilter: "at_or_after_start",
  entryMode: "t_plus_1_ask_high",
};

export const CUT1_BAND_65_84_CONFIG: StrategyConfig = {
  minAsk: CUT1_MIN_ASK,
  maxAsk: CUT1_MAX_ASK,
  maxSpread: PRIMARY_MAX_SPREAD,
  entryCap: CUT1_ENTRY_CAP,
  timeFilter: "at_or_after_start",
  entryMode: "t_plus_1_ask_high",
};

export const CUT2_SAME_MINUTE_CLOSE_CONFIG: StrategyConfig = {
  minAsk: PRIMARY_MIN_ASK,
  maxAsk: PRIMARY_MAX_ASK,
  maxSpread: PRIMARY_MAX_SPREAD,
  entryCap: PRIMARY_ENTRY_CAP,
  timeFilter: "at_or_after_start",
  entryMode: "t_close",
};

export const CUT3_HIGH_VOL_UP_CONFIG: StrategyConfig = {
  minAsk: PRIMARY_MIN_ASK,
  maxAsk: PRIMARY_MAX_ASK,
  maxSpread: PRIMARY_MAX_SPREAD,
  entryCap: PRIMARY_ENTRY_CAP,
  timeFilter: "at_or_after_start",
  entryMode: "t_plus_1_ask_high",
  minVolume: CUT3_MIN_VOLUME,
  requireCloseAboveOpen: true,
};

export const CUT5_BEFORE_START_CONFIG: StrategyConfig = {
  minAsk: PRIMARY_MIN_ASK,
  maxAsk: PRIMARY_MAX_ASK,
  maxSpread: PRIMARY_MAX_SPREAD,
  entryCap: PRIMARY_ENTRY_CAP,
  timeFilter: "before_start",
  entryMode: "t_plus_1_ask_high",
};

/**
 * Test whether a minute bar qualifies as a signal minute.
 *
 * A Kalshi 1-minute bar with `endTs` covers [endTs - 60, endTs]:
 * - "at or after scheduled start" means minuteStart = endTs - 60 >= scheduledStartUtc
 *   (equivalently endTs >= scheduledStartUtc + 60).
 * - "before scheduled start" means minuteStart = endTs - 60 < scheduledStartUtc
 *   (equivalently endTs <= scheduledStartUtc).
 */
export function isSignalMinute(
  bar: MinuteBar,
  scheduledStartUtc: number,
  config: StrategyConfig,
): boolean {
  const minuteStart = bar.endTs - 60;
  if (config.timeFilter === "at_or_after_start") {
    if (minuteStart < scheduledStartUtc) return false;
  } else {
    if (minuteStart >= scheduledStartUtc) return false;
  }

  const bidBp = dollarsToBp(bar.bidClose);
  const askBp = dollarsToBp(bar.askClose);
  const minAskBp = dollarsToBp(config.minAsk);
  const maxAskBp = dollarsToBp(config.maxAsk);
  const maxSpreadBp = dollarsToBp(config.maxSpread);

  if (askBp < minAskBp || askBp > maxAskBp) return false;
  if (bidBp <= 0) return false;
  if (bidBp > askBp) return false;
  if (askBp - bidBp > maxSpreadBp) return false;

  if (config.minVolume !== undefined && bar.volume < config.minVolume) {
    return false;
  }
  if (config.requireCloseAboveOpen) {
    if (bar.priceOpen === null || bar.priceClose === null) return false;
    if (dollarsToBp(bar.priceClose) <= dollarsToBp(bar.priceOpen)) return false;
  }

  return true;
}

export interface EntryMatch {
  signalIndex: number;
  entryIndex: number;
  signalBar: MinuteBar;
  entryBar: MinuteBar;
  entryPrice: number;
  skippedSignalsAboveCap: number;
  skippedSignalsNoNextMinute: number;
}

/**
 * Find the first valid entry in a dense 1-minute series under `config`.
 * One entry per market, the first. If minute t+1 has askHigh > entryCap or does not exist
 * before close, there is no trade and the market waits for its next signal.
 */
export function findFirstEntry(
  bars: readonly MinuteBar[],
  scheduledStartUtc: number,
  config: StrategyConfig,
): EntryMatch | null {
  const capBp = dollarsToBp(config.entryCap);
  let skippedSignalsAboveCap = 0;
  let skippedSignalsNoNextMinute = 0;

  for (let i = 0; i < bars.length; i++) {
    const sigBar = bars[i];
    if (!isSignalMinute(sigBar, scheduledStartUtc, config)) continue;

    if (config.entryMode === "t_close") {
      const priceBp = dollarsToBp(sigBar.askClose);
      if (priceBp > 0 && priceBp <= capBp) {
        return {
          signalIndex: i,
          entryIndex: i,
          signalBar: sigBar,
          entryBar: sigBar,
          entryPrice: sigBar.askClose,
          skippedSignalsAboveCap,
          skippedSignalsNoNextMinute,
        };
      }
      skippedSignalsAboveCap++;
      continue;
    }

    // t_plus_1_ask_high
    if (i + 1 >= bars.length) {
      skippedSignalsNoNextMinute++;
      continue;
    }
    const nextBar = bars[i + 1];
    if (nextBar.endTs !== sigBar.endTs + 60) {
      skippedSignalsNoNextMinute++;
      continue;
    }
    const entryBp = dollarsToBp(nextBar.askHigh);
    if (entryBp > 0 && entryBp <= capBp) {
      return {
        signalIndex: i,
        entryIndex: i + 1,
        signalBar: sigBar,
        entryBar: nextBar,
        entryPrice: nextBar.askHigh,
        skippedSignalsAboveCap,
        skippedSignalsNoNextMinute,
      };
    }
    skippedSignalsAboveCap++;
  }

  return null;
}

// ---------- Taker fee & P&L ----------

/**
 * Kalshi quadratic taker fee per contract (in dollars), charged as on an order of `orderContracts`
 * (default 100) contracts and rounded UP to the nearest cent on that order:
 *   orderFeeCents = ceil(100 * orderContracts * 0.07 * p * (1 - p))
 *   feePerContract = (orderFeeCents / 100) / orderContracts
 *
 * Uses exact integer arithmetic in basis points (p = pBp / 10000) to avoid floating-point
 * ceil overshoot on exact cent boundaries (e.g. p = 0.90 => exact $0.63 on 100 contracts).
 */
export function takerFeePerContract(
  entryPriceDollars: number,
  orderContracts = TAKER_FEE_ORDER_CONTRACTS,
): number {
  if (!Number.isFinite(entryPriceDollars) || entryPriceDollars <= 0 || entryPriceDollars >= 1) {
    return 0;
  }
  const pBp = BigInt(dollarsToBp(entryPriceDollars));
  const c = BigInt(orderContracts);
  // Raw order fee in cents = 100 * c * (7 / 100) * (pBp / 10000) * ((10000 - pBp) / 10000)
  //                        = (7 * c * pBp * (10000 - pBp)) / 100_000_000
  const num = 7n * c * pBp * (10_000n - pBp);
  const den = 100_000_000n;
  const orderFeeCents = Number((num + den - 1n) / den);
  return orderFeeCents / (100 * orderContracts);
}

export interface TradeOutcome {
  settlement: number;
  entryPrice: number;
  fee: number;
  netResult: number;
  won: boolean;
}

/**
 * Realized per-contract result for buying 1 YES contract at `entryPrice` and holding to settlement:
 *   settlement (1 or 0) - entryPrice - fee.
 */
export function computeTradeOutcome(entryPrice: number, result: BinaryResult): TradeOutcome {
  const won = result === "yes";
  const settlement = won ? 1 : 0;
  const fee = takerFeePerContract(entryPrice);
  const netResult = settlement - entryPrice - fee;
  return { settlement, entryPrice, fee, netResult, won };
}

// ---------- Match-clustered statistics & verdict ----------

export interface EntryObservation {
  cluster: string; // match ID (event ticker without trailing -<map>)
  netResult: number; // dollars per contract
  entryPrice: number; // dollars
  fee: number; // dollars per contract
  won: boolean;
}

export interface ClusteredSummary {
  entries: number;
  matches: number;
  wins: number;
  winRate: number;
  meanEntryPrice: number;
  meanFee: number;
  meanResultDollars: number;
  meanResultCents: number;
  clusterSeDollars: number;
  clusterSeCents: number;
  tStat: number;
  totalNetDollars: number;
  positiveMatches: number;
}

/**
 * Compute mean per-contract result and cluster-robust (Liang-Zeger / sandwich) SE and t-stat
 * with equal weight per entry and clustering by match:
 *   mu = sum(y_i) / N
 *   e_c = Y_c - mu * n_c
 *   SE(mu) = sqrt((G / (G - 1)) * sum(e_c^2)) / N
 *   t = mu / SE(mu)
 */
export function computeClusteredSummary(observations: readonly EntryObservation[]): ClusteredSummary {
  const n = observations.length;
  if (n === 0) {
    return {
      entries: 0,
      matches: 0,
      wins: 0,
      winRate: NaN,
      meanEntryPrice: NaN,
      meanFee: NaN,
      meanResultDollars: NaN,
      meanResultCents: NaN,
      clusterSeDollars: NaN,
      clusterSeCents: NaN,
      tStat: NaN,
      totalNetDollars: 0,
      positiveMatches: 0,
    };
  }

  const byCluster = new Map<string, { count: number; sumResult: number }>();
  let totalNet = 0;
  let totalEntryPrice = 0;
  let totalFee = 0;
  let wins = 0;

  for (const obs of observations) {
    totalNet += obs.netResult;
    totalEntryPrice += obs.entryPrice;
    totalFee += obs.fee;
    if (obs.won) wins++;

    const cur = byCluster.get(obs.cluster) ?? { count: 0, sumResult: 0 };
    cur.count += 1;
    cur.sumResult += obs.netResult;
    byCluster.set(obs.cluster, cur);
  }

  const g = byCluster.size;
  const meanResultDollars = totalNet / n;
  const meanResultCents = meanResultDollars * 100;

  let ss = 0;
  let positiveMatches = 0;
  for (const c of byCluster.values()) {
    const resid = c.sumResult - meanResultDollars * c.count;
    ss += resid * resid;
    if (c.sumResult > 0) positiveMatches++;
  }

  const clusterSeDollars = g > 1 ? Math.sqrt((g / (g - 1)) * ss) / n : NaN;
  const clusterSeCents = clusterSeDollars * 100;

  let tStat: number;
  if (g <= 1 || !Number.isFinite(clusterSeDollars)) {
    tStat = NaN;
  } else if (clusterSeDollars > 0) {
    tStat = meanResultDollars / clusterSeDollars;
  } else {
    tStat = meanResultDollars > 0 ? Infinity : meanResultDollars < 0 ? -Infinity : 0;
  }

  return {
    entries: n,
    matches: g,
    wins,
    winRate: wins / n,
    meanEntryPrice: totalEntryPrice / n,
    meanFee: totalFee / n,
    meanResultDollars,
    meanResultCents,
    clusterSeDollars,
    clusterSeCents,
    tStat,
    totalNetDollars: totalNet,
    positiveMatches,
  };
}

export interface TestFVerdict {
  passed: boolean;
  verdict: "PASS" | "FAIL";
  checks: {
    meetsMinEntries: boolean;
    meetsMinMatches: boolean;
    meetsMinMean: boolean;
    meetsMinT: boolean;
    bothSeriesPositive: boolean;
  };
  reason: string;
}

/**
 * Evaluate the pre-declared Test F pass rule:
 * - At least 300 entries
 * - In at least 120 matches
 * - Mean result at least +1.0c a contract
 * - Match-clustered t at least 2.5
 * - Mean above zero in each of KXCS2MAP and KXDOTA2MAP separately.
 */
export function evaluateTestFVerdict(
  overall: ClusteredSummary,
  bySeries: Readonly<Record<TargetSeries, ClusteredSummary>>,
): TestFVerdict {
  const meetsMinEntries = overall.entries >= PASS_MIN_ENTRIES;
  const meetsMinMatches = overall.matches >= PASS_MIN_MATCHES;
  const meetsMinMean =
    overall.entries > 0 &&
    Number.isFinite(overall.meanResultCents) &&
    overall.meanResultCents >= PASS_MIN_MEAN_CENTS;
  const meetsMinT =
    !Number.isNaN(overall.tStat) && overall.tStat >= PASS_MIN_T_STAT;
  const cs2Pos =
    bySeries.KXCS2MAP.entries > 0 &&
    Number.isFinite(bySeries.KXCS2MAP.meanResultCents) &&
    bySeries.KXCS2MAP.meanResultCents > 0;
  const dotaPos =
    bySeries.KXDOTA2MAP.entries > 0 &&
    Number.isFinite(bySeries.KXDOTA2MAP.meanResultCents) &&
    bySeries.KXDOTA2MAP.meanResultCents > 0;
  const bothSeriesPositive = cs2Pos && dotaPos;

  const passed =
    meetsMinEntries && meetsMinMatches && meetsMinMean && meetsMinT && bothSeriesPositive;

  const failedParts: string[] = [];
  if (!meetsMinEntries) failedParts.push(`entries ${overall.entries} < ${PASS_MIN_ENTRIES}`);
  if (!meetsMinMatches) failedParts.push(`matches ${overall.matches} < ${PASS_MIN_MATCHES}`);
  if (!meetsMinMean) {
    failedParts.push(
      `mean ${Number.isFinite(overall.meanResultCents) ? overall.meanResultCents.toFixed(3) + "c" : "NaN"} < +${PASS_MIN_MEAN_CENTS.toFixed(1)}c`,
    );
  }
  if (!meetsMinT) {
    failedParts.push(
      `t ${Number.isFinite(overall.tStat) ? overall.tStat.toFixed(2) : String(overall.tStat)} < ${PASS_MIN_T_STAT}`,
    );
  }
  if (!bothSeriesPositive) {
    failedParts.push(
      `series means KXCS2MAP=${Number.isFinite(bySeries.KXCS2MAP.meanResultCents) ? bySeries.KXCS2MAP.meanResultCents.toFixed(3) + "c" : "NaN"}, KXDOTA2MAP=${Number.isFinite(bySeries.KXDOTA2MAP.meanResultCents) ? bySeries.KXDOTA2MAP.meanResultCents.toFixed(3) + "c" : "NaN"} (both must be > 0)`,
    );
  }

  const reason = passed
    ? `Passed all criteria: ${overall.entries} entries in ${overall.matches} matches, mean ${overall.meanResultCents.toFixed(3)}c >= +1.0c, t = ${overall.tStat.toFixed(2)} >= 2.5, both series positive.`
    : `Failed pre-declared pass rule: ${failedParts.join("; ")}.`;

  return {
    passed,
    verdict: passed ? "PASS" : "FAIL",
    checks: {
      meetsMinEntries,
      meetsMinMatches,
      meetsMinMean,
      meetsMinT,
      bothSeriesPositive,
    },
    reason,
  };
}
