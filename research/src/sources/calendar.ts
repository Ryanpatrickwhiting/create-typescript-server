/**
 * Macro event calendar (FOMC statements and US data releases) derived ONLY from Kalshi event/market metadata
 * (api.elections.kalshi.com, public, no auth) — not from memory or a hard-coded schedule.
 *
 * Sources per type (first series is primary; later ones only corroborate or fill gaps with non-inferred dates):
 *   FOMC   KXFEDDECISION, KXFED          event.strike_date = statement time (verified: always 14:00 ET, i.e. 18:00Z
 *                                        under EDT / 19:00Z under EST, back to 2023 incl. the Thu 2024-11-07 meeting)
 *   CPI    KXCPI, KXCPIYOY               BLS CPI
 *   NFP    KXPAYROLLS, KXU3              BLS Employment Situation
 *   PCE    KXPCECORE, KXPCEHEAD          BEA Personal Income & Outlays
 *   GDP    KXGDP                         BEA advance GDP
 *   PPI    KXUSPPI                       BLS PPI (Kalshi has few events)
 *   CLAIMS KXJOBLESSCLAIMS               DOL weekly initial claims
 *
 * How a data-release timestamp is derived (deriveReleaseTs, pure + unit-tested):
 *  1. Kalshi closes these markets just before the print; rules text says e.g. "The market will always close at 8:29 AM
 *     ET on the scheduled day of the data release (December 10, 2026)" (CPI/NFP/GDP/PPI/claims: 8:29, PCE core: 8:25;
 *     2025 claims markets closed at 08:30:00 exactly). If the representative market's close_time is at 08:25-08:30 ET we
 *     take the release as 08:30 ET on that day, converted ET->UTC with Intl (DST-aware): 12:30Z under EDT, 13:30Z under
 *     EST. basis="scheduled_close", inferred=false. (08:30 is the agencies' standard release time; Kalshi's metadata
 *     gives the 1-5 minute-earlier close, which pins the day and confirms the time.)
 *  2. For series Kalshi settles promptly (all but claims) the scheduled time is checked against settlement_ts:
 *     settlement on the same ET day => consistent.
 *  3. Settlement on a LATER day (e.g. Oct-Nov 2025 shutdown: KXCPI-25SEP scheduled 2025-10-15, settled 2025-10-24
 *     09:20 ET) means the release was delayed and the exact time is NOT in the metadata. If settlement happened between
 *     08:30 and 14:00 ET we INFER the release was 08:30 ET on the settlement day (basis="delayed_settlement_day",
 *     inferred=true). Otherwise (e.g. settled 21:06 ET, as for the cancelled Oct-2025 CPI) the event is SKIPPED, with
 *     the reason recorded in the cache file's `skipped` list.
 *  4. If the close_time is not a pre-release close (manual early/late close), the scheduled date comes from the rules
 *     text, else the ticker date, else expected_expiration_time (basis="rules_or_ticker_date", inferred=true), then
 *     steps 2-3 apply; settlement BEFORE the scheduled time => 08:30 ET on the settlement day ("early_settlement_day").
 *  5. Weekly claims settle irregularly (often days late), so settlement is not used to move their dates; a claims
 *     event settled >12h after schedule keeps its scheduled time but is flagged inferred=true.
 * Note: Kalshi's occurrence_datetime is NOT the release time (values like 12:51:45Z or 14:00Z for 08:30 ET prints)
 * and is ignored. Events settled before Kalshi's historical cutoff have no nested markets on /events; their markets
 * are fetched from /historical/markets?event_ticker=.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJson } from "../lib/http.js";
import { ET, formatZoned, toMs, zonedParts, zonedTimeToUtc } from "./time.js";

const KALSHI = "https://api.elections.kalshi.com/trade-api/v2";
const here = path.dirname(fileURLToPath(import.meta.url));
export const MACRO_EVENTS_CACHE = path.resolve(here, "../../data/macro-events.json");

export type MacroEventType = "FOMC" | "CPI" | "NFP" | "PCE" | "GDP" | "PPI" | "CLAIMS";
export type MacroTsBasis = "fomc_strike_date" | "fomc_close_plus_1m" | "scheduled_close" | "delayed_settlement_day" | "early_settlement_day" | "rules_or_ticker_date";

export interface MacroEvent {
  type: MacroEventType;
  /** Release / statement time, UTC ms. */
  ts: number;
  tsIso: string;
  tsEt: string;
  source: "kalshi";
  kalshiEventTicker: string;
  kalshiSeriesTicker: string;
  /** Other Kalshi events that map to the same release (same series or corroborating series). */
  relatedTickers?: string[];
  basis: MacroTsBasis;
  /** True when the timestamp could not be read from the metadata and was inferred (see inferenceNote). */
  inferred: boolean;
  inferenceNote?: string;
  /** Originally scheduled time (from close_time / rules), when different from ts or for reference. */
  scheduledTs?: number;
  settledTs?: number;
  title?: string;
}

export interface SkippedEvent {
  type: MacroEventType;
  kalshiEventTicker: string;
  reason: string;
  scheduledTs?: number;
}

export const MACRO_SERIES: { type: MacroEventType; series: string[]; promptSettlement: boolean }[] = [
  { type: "FOMC", series: ["KXFEDDECISION", "KXFED"], promptSettlement: true },
  { type: "CPI", series: ["KXCPI", "KXCPIYOY"], promptSettlement: true },
  { type: "NFP", series: ["KXPAYROLLS", "KXU3"], promptSettlement: true },
  { type: "PCE", series: ["KXPCECORE", "KXPCEHEAD"], promptSettlement: true },
  { type: "GDP", series: ["KXGDP"], promptSettlement: true },
  { type: "PPI", series: ["KXUSPPI"], promptSettlement: true },
  { type: "CLAIMS", series: ["KXJOBLESSCLAIMS"], promptSettlement: false },
];

// ---------- Kalshi API shapes (subset) ----------
export interface KalshiMarketMeta {
  ticker: string;
  event_ticker: string;
  close_time?: string | null;
  expected_expiration_time?: string | null;
  occurrence_datetime?: string | null;
  settlement_ts?: string | null;
  status?: string;
  result?: string;
  rules_primary?: string;
  rules_secondary?: string;
}
export interface KalshiEventMeta {
  event_ticker: string;
  series_ticker: string;
  title?: string;
  sub_title?: string;
  strike_date?: string | null;
  markets?: KalshiMarketMeta[];
}

// ---------- pure helpers ----------
const MONTHS: Record<string, number> = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const MONTH_NAMES: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

/** "KXCPI-25AUG" -> {year:2025, month:8}; "KXGDP-26OCT30" -> {..., day:30}. */
export function parseTickerDate(eventTicker: string): { year: number; month: number; day?: number } | undefined {
  const m = /-(\d{2})([A-Z]{3})(\d{2})?$/.exec(eventTicker);
  if (!m || !MONTHS[m[2]]) return undefined;
  return { year: 2000 + Number(m[1]), month: MONTHS[m[2]], day: m[3] ? Number(m[3]) : undefined };
}

/** Date in rules text such as "(December 10, 2026)" or "scheduled for September 11, 2025". */
export function parseRulesDate(text: string | undefined): { year: number; month: number; day: number } | undefined {
  if (!text) return undefined;
  const m = /\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})\b/.exec(text);
  if (!m) return undefined;
  return { year: Number(m[3]), month: MONTH_NAMES[m[1].toLowerCase()], day: Number(m[2]) };
}

export type ReleaseDerivation =
  | { ok: true; ts: number; basis: MacroTsBasis; inferred: boolean; note?: string; scheduledTs: number; settledTs?: number }
  | { ok: false; reason: string; scheduledTs?: number; settledTs?: number };

export interface DeriveOpts {
  /** Agency's standard release time, ET (default 08:30). */
  releaseEt?: [number, number];
  /**
   * True for series Kalshi normally settles within hours of the print (CPI, NFP, PCE, GDP, PPI): a settlement on a
   * LATER day than scheduled is then evidence of a delayed release. False for weekly claims, whose settlement lag is
   * irregular (often days, e.g. KXJOBLESSCLAIMS-25JUL03 settled Mon 2025-07-07) and says nothing about the print time.
   */
  promptSettlement?: boolean;
}

const hm = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

/**
 * Derive the release instant of a scheduled data print from one of its Kalshi markets. Pure.
 */
export function deriveReleaseTs(m: KalshiMarketMeta, eventTicker: string, opts: DeriveOpts = {}): ReleaseDerivation {
  const [rh, rm] = opts.releaseEt ?? [8, 30];
  const prompt = opts.promptSettlement ?? true;
  const closeTs = m.close_time ? Date.parse(m.close_time) : NaN;
  const settledTs = m.settlement_ts ? Date.parse(m.settlement_ts) : undefined;
  const at = (y: number, mo: number, d: number) => zonedTimeToUtc(ET, y, mo, d, rh, rm);
  let scheduledTs: number | undefined;
  let basis: MacroTsBasis = "scheduled_close";
  const notes: string[] = [];
  const cp = Number.isFinite(closeTs) ? zonedParts(closeTs, ET) : undefined;
  if (cp && cp.second === 0) {
    // Pre-release close at hh:25..hh:29 ET (release at the next half hour), or a close exactly at the release time
    // (older claims markets closed at 08:30:00 ET). Only accepted if it lands on the standard release time.
    const mm = cp.minute % 30;
    const up = mm === 0 ? { h: cp.hour, mi: cp.minute } : mm >= 25 ? (cp.minute >= 30 ? { h: cp.hour + 1, mi: 0 } : { h: cp.hour, mi: 30 }) : undefined;
    if (up && up.h === rh && up.mi === rm) scheduledTs = zonedTimeToUtc(ET, cp.year, cp.month, cp.day, up.h, up.mi);
  }
  if (scheduledTs == null) {
    const rd = parseRulesDate(m.rules_secondary) ?? parseRulesDate(m.rules_primary);
    const td = parseTickerDate(eventTicker);
    const ee = m.expected_expiration_time ? zonedParts(Date.parse(m.expected_expiration_time), ET) : undefined;
    const d = rd ?? (td?.day ? { year: td.year, month: td.month, day: td.day } : undefined) ?? (ee ? { year: ee.year, month: ee.month, day: ee.day } : undefined);
    if (!d) return { ok: false, reason: `no usable close_time (${m.close_time}) and no date in rules/ticker/expected_expiration`, settledTs };
    scheduledTs = at(d.year, d.month, d.day);
    basis = "rules_or_ticker_date";
    notes.push(
      `close_time ${m.close_time ?? "missing"} is not a pre-release close at ${hm(rh, rm)} ET; scheduled date ${d.year}-${d.month}-${d.day} taken from ${rd ? "rules text" : td?.day ? "ticker" : "expected_expiration_time"}, time ${hm(rh, rm)} ET assumed`,
    );
  }

  let inferred = basis !== "scheduled_close";
  if (settledTs != null && Number.isFinite(settledTs)) {
    const sp = zonedParts(settledTs, ET);
    const sched = zonedParts(scheduledTs, ET);
    const sameDay = sp.year === sched.year && sp.month === sched.month && sp.day === sched.day;
    const sMin = sp.hour * 60 + sp.minute;
    const plausibleReleaseDay = sMin >= rh * 60 + rm && sMin < 14 * 60;
    const settleDesc = `settled ${formatZoned(settledTs, ET)}`;
    if (!prompt) {
      if (settledTs > scheduledTs + 12 * 3600_000) {
        inferred = true;
        notes.push(`${settleDesc}, long after the scheduled time; this series settles irregularly so a delayed release cannot be ruled out — scheduled time kept`);
      }
    } else if (settledTs < scheduledTs - 5 * 60_000) {
      if (!plausibleReleaseDay) return { ok: false, reason: `${settleDesc}, before scheduled ${formatZoned(scheduledTs, ET)} and outside ${hm(rh, rm)}-14:00 ET`, scheduledTs, settledTs };
      return {
        ok: true,
        ts: at(sp.year, sp.month, sp.day),
        basis: "early_settlement_day",
        inferred: true,
        note: [...notes, `${settleDesc}, before the scheduled ${formatZoned(scheduledTs, ET)}: release assumed at ${hm(rh, rm)} ET on the settlement day (UNVERIFIED)`].join("; "),
        scheduledTs,
        settledTs,
      };
    } else if (!sameDay) {
      if (!plausibleReleaseDay)
        return {
          ok: false,
          reason: `${settleDesc}, on a later day than scheduled ${formatZoned(scheduledTs, ET)} and outside ${hm(rh, rm)}-14:00 ET: release delayed or cancelled, time not inferable from metadata`,
          scheduledTs,
          settledTs,
        };
      return {
        ok: true,
        ts: at(sp.year, sp.month, sp.day),
        basis: "delayed_settlement_day",
        inferred: true,
        note: [...notes, `release delayed: scheduled ${formatZoned(scheduledTs, ET)} but ${settleDesc}; release assumed at ${hm(rh, rm)} ET on the settlement day`].join("; "),
        scheduledTs,
        settledTs,
      };
    }
  }
  return { ok: true, ts: scheduledTs, basis, inferred, note: notes.length ? notes.join("; ") : undefined, scheduledTs, settledTs };
}

/** FOMC statement time from a Kalshi Fed event. Pure. */
export function deriveFomcTs(e: KalshiEventMeta): ReleaseDerivation {
  const notes: string[] = [];
  let ts: number;
  let basis: MacroTsBasis = "fomc_strike_date";
  if (e.strike_date) ts = Date.parse(e.strike_date);
  else {
    const m = e.markets?.[0];
    if (!m?.close_time) return { ok: false, reason: "no strike_date and no market close_time" };
    ts = Date.parse(m.close_time) + 60_000;
    basis = "fomc_close_plus_1m";
    notes.push("no strike_date; statement time = market close_time + 1 min");
  }
  const p = zonedParts(ts, ET);
  if (!(p.hour === 14 && p.minute === 0)) notes.push(`statement time ${formatZoned(ts, ET)} is not the usual 14:00 ET`);
  return { ok: true, ts, basis, inferred: basis !== "fomc_strike_date" || notes.length > 0, note: notes.length ? notes.join("; ") : undefined, scheduledTs: ts };
}

// ---------- fetching ----------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function listSeriesEvents(series: string): Promise<KalshiEventMeta[]> {
  const out: KalshiEventMeta[] = [];
  let cursor = "";
  for (let page = 0; page < 50; page++) {
    // No status filter = all statuses (open, closed, settled), verified to include both finalized and active events.
    const url = `${KALSHI}/events?series_ticker=${encodeURIComponent(series)}&limit=200&with_nested_markets=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const d = await fetchJson<{ events: KalshiEventMeta[]; cursor?: string }>(url, { retries: 6 });
    out.push(...(d.events ?? []));
    cursor = d.cursor ?? "";
    if (!cursor || !d.events?.length) break;
  }
  return out;
}

async function historicalMarket(eventTicker: string): Promise<KalshiMarketMeta | undefined> {
  await sleep(150); // the historical endpoint rate-limits more aggressively
  const d = await fetchJson<{ markets?: KalshiMarketMeta[] }>(`${KALSHI}/historical/markets?event_ticker=${encodeURIComponent(eventTicker)}&limit=5`, { retries: 6 });
  return d.markets?.[0];
}

/** Rough date window check before spending requests on old events. */
function roughlyInRange(e: KalshiEventMeta, from: number, to: number): boolean {
  const DAY = 86_400_000;
  if (e.strike_date) {
    const t = Date.parse(e.strike_date);
    return t >= from - 7 * DAY && t <= to + 7 * DAY;
  }
  const td = parseTickerDate(e.event_ticker);
  if (!td) return true;
  if (td.day) {
    const t = Date.UTC(td.year, td.month - 1, td.day);
    return t >= from - 14 * DAY && t <= to + 14 * DAY;
  }
  // reference month: release normally the following month, up to ~3 months later if delayed
  const monthStart = Date.UTC(td.year, td.month - 1, 1);
  return monthStart + 130 * DAY >= from && monthStart <= to + DAY;
}

/** Most common close_time among an event's markets (guards against a single oddly-closed strike). */
function representativeMarket(markets: KalshiMarketMeta[]): KalshiMarketMeta | undefined {
  if (!markets.length) return undefined;
  const counts = new Map<string, number>();
  for (const m of markets) counts.set(m.close_time ?? "", (counts.get(m.close_time ?? "") ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return markets.find((m) => (m.close_time ?? "") === best);
}

function etDateKey(ts: number): string {
  const p = zonedParts(ts, ET);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export async function buildMacroEvents(fromMs: number, toMs: number, types?: MacroEventType[]): Promise<{ events: MacroEvent[]; skipped: SkippedEvent[] }> {
  const events: MacroEvent[] = [];
  const skipped: SkippedEvent[] = [];
  for (const { type, series, promptSettlement } of MACRO_SERIES) {
    if (types && !types.includes(type)) continue;
    const byDay = new Map<string, MacroEvent>();
    for (let si = 0; si < series.length; si++) {
      const ser = series[si];
      const primary = si === 0;
      let evs: KalshiEventMeta[];
      try {
        evs = await listSeriesEvents(ser);
      } catch (e) {
        skipped.push({ type, kalshiEventTicker: `${ser}-*`, reason: `series fetch failed: ${(e as Error).message}` });
        continue;
      }
      for (const e of evs) {
        if (!roughlyInRange(e, fromMs, toMs)) continue;
        let d: ReleaseDerivation;
        if (type === "FOMC") d = deriveFomcTs(e);
        else {
          let m = representativeMarket(e.markets ?? []);
          if (!m) {
            try {
              m = await historicalMarket(e.event_ticker);
            } catch (err) {
              if (primary) skipped.push({ type, kalshiEventTicker: e.event_ticker, reason: `historical market fetch failed: ${(err as Error).message}` });
              continue;
            }
          }
          if (!m) {
            if (primary) skipped.push({ type, kalshiEventTicker: e.event_ticker, reason: "no markets (live or historical)" });
            continue;
          }
          d = deriveReleaseTs(m, e.event_ticker, { promptSettlement });
        }
        if (!d.ok) {
          if (primary) skipped.push({ type, kalshiEventTicker: e.event_ticker, reason: d.reason, scheduledTs: d.scheduledTs });
          continue;
        }
        const ev: MacroEvent = {
          type,
          ts: d.ts,
          tsIso: new Date(d.ts).toISOString(),
          tsEt: formatZoned(d.ts, ET),
          source: "kalshi",
          kalshiEventTicker: e.event_ticker,
          kalshiSeriesTicker: ser,
          basis: d.basis,
          inferred: d.inferred,
          inferenceNote: d.note,
          scheduledTs: d.scheduledTs,
          settledTs: d.settledTs,
          title: [e.title, e.sub_title].filter(Boolean).join(" — ") || undefined,
        };
        const key = etDateKey(ev.ts);
        const existing = byDay.get(key);
        if (!existing) {
          if (primary || !ev.inferred) {
            if (!primary) ev.inferenceNote = [ev.inferenceNote, `from fallback series ${ser} (no primary-series event on this date)`].filter(Boolean).join("; ");
            byDay.set(key, ev);
          }
          continue;
        }
        // Same release day: keep the non-inferred / primary record, remember the other ticker.
        const keepNew = primary && existing.inferred && !ev.inferred;
        const [keep, other] = keepNew ? [ev, existing] : [existing, ev];
        keep.relatedTickers = [...new Set([...(keep.relatedTickers ?? []), other.kalshiEventTicker, ...(other.relatedTickers ?? [])])];
        if (other.ts !== keep.ts) keep.inferenceNote = [keep.inferenceNote, `${other.kalshiEventTicker} implies ${other.tsIso}`].filter(Boolean).join("; ");
        byDay.set(key, keep);
      }
    }
    events.push(...byDay.values());
  }
  events.sort((a, b) => a.ts - b.ts || a.type.localeCompare(b.type));
  return {
    events: events.filter((e) => e.ts >= fromMs && e.ts <= toMs),
    skipped: skipped.filter((x) => x.scheduledTs == null || (x.scheduledTs >= fromMs && x.scheduledTs <= toMs)),
  };
}

// ---------- cache + public API ----------
interface CacheFile {
  generatedAt: string;
  from: string;
  to: string;
  method: string;
  counts: Record<string, number>;
  inferredCount: number;
  events: MacroEvent[];
  skipped: SkippedEvent[];
}

export function loadMacroEventsCache(file = MACRO_EVENTS_CACHE): CacheFile | undefined {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as CacheFile;
  } catch {
    return undefined;
  }
}

export interface MacroEventsQuery {
  from: number | string | Date;
  to: number | string | Date;
  types?: MacroEventType[];
  /** Ignore the cache and rebuild from Kalshi. */
  refresh?: boolean;
  /** Max cache age before rebuilding (default 24h). */
  maxCacheAgeMs?: number;
  cacheFile?: string;
}

/**
 * Macro events in [from, to] (inclusive, UTC ms or ISO date), sorted by ts. Uses data/macro-events.json when it
 * covers the range and is fresh; otherwise rebuilds from Kalshi and rewrites the cache.
 */
export async function getMacroEvents(q: MacroEventsQuery): Promise<MacroEvent[]> {
  const fromMs = toMs(q.from);
  const toMsV = toMs(q.to);
  const file = q.cacheFile ?? MACRO_EVENTS_CACHE;
  const cached = q.refresh ? undefined : loadMacroEventsCache(file);
  const fresh = cached && Date.now() - Date.parse(cached.generatedAt) < (q.maxCacheAgeMs ?? 24 * 3600_000);
  const filt = (evs: MacroEvent[]) => evs.filter((e) => e.ts >= fromMs && e.ts <= toMsV && (!q.types || q.types.includes(e.type)));
  if (cached && fresh && Date.parse(cached.from) <= fromMs && Date.parse(cached.to) >= toMsV) return filt(cached.events);

  // Build over the union of the requested and cached ranges so the cache only grows.
  const bFrom = cached ? Math.min(fromMs, Date.parse(cached.from)) : fromMs;
  const bTo = cached ? Math.max(toMsV, Date.parse(cached.to)) : toMsV;
  const { events, skipped } = await buildMacroEvents(bFrom, bTo);
  const counts: Record<string, number> = {};
  for (const e of events) counts[e.type] = (counts[e.type] ?? 0) + 1;
  const out: CacheFile = {
    generatedAt: new Date().toISOString(),
    from: new Date(bFrom).toISOString(),
    to: new Date(bTo).toISOString(),
    method:
      "Derived from Kalshi event/market metadata only. FOMC: event.strike_date. Data releases: market close_time at hh:25-29 ET => release at next half hour (08:30 ET), checked against settlement_ts; inferred=true marks timestamps not directly implied by close_time (delayed/early releases: 08:30 ET on settlement day). See src/sources/calendar.ts.",
    counts,
    inferredCount: events.filter((e) => e.inferred).length,
    events,
    skipped,
  };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(out, null, 2));
  return filt(events);
}
