/**
 * Read-only recorder for the two forward tests in rules.ts (public data only; places no orders, uses no key, and
 * does not touch research.db).
 *
 *   node --import tsx src/presignal/recorder.ts [--out data] [--log-dir data/logs] [--eo-series KXEOWEEK]
 *        [--petitions 2026110928:KXAFGHANTPSSIGS] [--books-every 30] [--levels 10] [--duration 0] [--min-free-gb 8]
 *
 * It writes one JSON line per observation to <out>/presignal/YYYY-MM-DD.jsonl (UTC day):
 *   {"k":"markets"}   every 10 min: the open markets of the executive-order series and of each petition's series
 *   {"k":"books"}     every 30 s: the YES order books of all of those markets, read in ONE batch request
 *   {"k":"wh"}        the White House presidential-actions feed, polled every 60 s with a conditional request;
 *                     a line is written when an item appears that was not there before
 *   {"k":"sched"}     the President's public schedule as compiled by Roll Call / Factba.se, every 5 min; a line
 *                     when an entry dated yesterday or later appears or changes
 *   {"k":"news"}      a Google News search feed for executive-order signings, every 5 min; a line per new headline
 *   {"k":"petition"}  the House Clerk's page of each petition, every 10 min: the signature count and a hash of the
 *                     signer table. When the count changes the page itself is saved under presignal/raw/.
 * "new" items carry `prev`, the time of the previous successful poll of that source, so a reader can see how long
 * the item could have been public before this recorder saw it. A line with "baseline":true is the state found at
 * startup with no earlier state on disk; nothing in it is a signal.
 *
 * Times are local epoch ms: t0 when the request was sent, t1 when the reply arrived. One request at a time. Kalshi
 * requests are at least 600 ms apart and a 429 pauses them 6 s, because the main collector shares this address.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { acquireLock, freeBytes, releaseLock, teeConsoleToDailyLog } from "../lib/durable.js";
import { KALSHI_BASE, normalizeKalshiBook, type KalshiOrderbookResponse } from "../venues/kalshi.js";
import { countSignatures } from "./rules.js";

const UA = "research-readonly/1.0";
export const WH_FEED = "https://www.whitehouse.gov/presidential-actions/feed/";
export const SCHEDULE_URL = "https://media-cdn.factba.se/rss/json/trump/calendar-full.json";
export const NEWS_FEED = "https://news.google.com/rss/search?q=%22executive+order%22+sign+when%3A1d&hl=en-US&gl=US&ceid=US%3Aen";
export const petitionUrl = (id: string): string => `https://clerk.house.gov/DischargePetition/${id}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (ms: number) => new Date(ms).toISOString();
const decode = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&#8217;|&rsquo;/g, "'").replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

export interface FeedItem {
  title: string;
  /** publication time from the feed, ISO; empty when the feed gave none */
  published: string;
  link: string;
  categories: string[];
  source?: string;
}

/** Items of an RSS 2.0 feed, in feed order. */
export function parseFeed(xml: string): FeedItem[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const body = m[1]!;
    const tag = (t: string) => decode(body.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] ?? "");
    const d = new Date(tag("pubDate"));
    const source = tag("source");
    return {
      title: tag("title"),
      published: Number.isNaN(d.getTime()) ? "" : d.toISOString(),
      link: tag("link"),
      categories: [...body.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/g)].map((c) => decode(c[1]!)),
      ...(source ? { source } : {}),
    };
  });
}

export interface ScheduleEntry {
  date: string;
  time: string | null;
  type: string;
  details: string;
  location: string | null;
  coverage: string | null;
}
export const scheduleKey = (e: ScheduleEntry): string => `${e.date}|${e.time ?? ""}|${e.type}|${e.details}`;

/** Entries dated `fromDate` (YYYY-MM-DD) or later, reduced to the fields that are recorded. */
export function scheduleEntries(json: unknown, fromDate: string): ScheduleEntry[] {
  if (!Array.isArray(json)) return [];
  const out: ScheduleEntry[] = [];
  for (const r of json as Record<string, unknown>[]) {
    if (typeof r?.date !== "string" || r.date < fromDate) continue;
    out.push({
      date: r.date,
      time: typeof r.time === "string" ? r.time : null,
      type: String(r.type ?? ""),
      details: String(r.details ?? ""),
      location: typeof r.location === "string" ? r.location : null,
      coverage: typeof r.coverage === "string" ? r.coverage : null,
    });
  }
  return out;
}

/** Calendar date in Washington for an instant. */
export function easternDate(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** Keep a seen-set from growing without bound: drop the oldest insertions beyond `max`. */
export function prune(seen: Map<string, number>, max: number): void {
  if (seen.size <= max) return;
  const drop = [...seen.entries()].sort((a, b) => a[1] - b[1]).slice(0, seen.size - max);
  for (const [k] of drop) seen.delete(k);
}

interface SourceState {
  etag?: string;
  lastModified?: string;
  /** time of the previous successful poll (200 or 304), epoch ms */
  lastOk?: number;
  seen: Record<string, number>;
}
interface State {
  wh: SourceState;
  sched: SourceState;
  news: SourceState;
  petitions: Record<string, { count: number | null; sha: string; lastOk?: number }>;
}
const emptySource = (): SourceState => ({ seen: {} });

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      out: { type: "string", default: "data" },
      "log-dir": { type: "string" },
      "eo-series": { type: "string", default: "KXEOWEEK" },
      petitions: { type: "string", default: "2026110928:KXAFGHANTPSSIGS" },
      "books-every": { type: "string", default: "30" },
      levels: { type: "string", default: "10" },
      duration: { type: "string", default: "0" },
      "min-free-gb": { type: "string", default: "8" },
    },
  });
  const out = path.resolve(values.out);
  const lock = path.join(out, "presignal-recorder.lock");
  if (!acquireLock(lock)) {
    console.log(`another presignal recorder already holds ${lock}; exiting`);
    return;
  }
  if (values["log-dir"]) teeConsoleToDailyLog(path.resolve(values["log-dir"]), "presignal-recorder", 30);
  const dir = path.join(out, "presignal");
  const rawDir = path.join(dir, "raw");
  mkdirSync(rawDir, { recursive: true });
  const statePath = path.join(dir, "state.json");
  const eoSeries = values["eo-series"];
  const petitions = values.petitions.split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
    const [id, series] = s.split(":");
    return { id: id!, series: series ?? "" };
  });
  const booksEveryMs = Number(values["books-every"]) * 1000;
  const levels = Number(values.levels);
  const durationMs = Number(values.duration) * 1000;
  const minFreeBytes = Number(values["min-free-gb"]) * 1e9;

  let state: State = { wh: emptySource(), sched: emptySource(), news: emptySource(), petitions: {} };
  const hadState = existsSync(statePath);
  if (hadState) {
    try {
      state = { ...state, ...(JSON.parse(readFileSync(statePath, "utf8")) as State) };
    } catch (e) {
      console.warn(`state file unreadable, starting from a new baseline: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const saveState = () => writeFileSync(statePath, JSON.stringify(state));
  const write = (line: unknown) => appendFileSync(path.join(dir, `${iso(Date.now()).slice(0, 10)}.jsonl`), JSON.stringify(line) + "\n");
  const stats = { requests: 0, errors: 0, limited: 0, books: 0, wh: 0, sched: 0, news: 0, petitionChanges: 0 };

  // ---- requests ----
  let lastKalshi = 0;
  async function kalshi<T>(pathAndQuery: string): Promise<{ body: T; t0: number; t1: number } | null> {
    const wait = lastKalshi + 600 - Date.now();
    if (wait > 0) await sleep(wait);
    const t0 = (lastKalshi = Date.now());
    stats.requests++;
    try {
      const res = await fetch(KALSHI_BASE + pathAndQuery, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
      if (res.status === 429) {
        stats.limited++;
        console.warn(`${iso(t0)} HTTP 429 from Kalshi; pausing 6 s`);
        await sleep(6000);
        return null;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { body: (await res.json()) as T, t0, t1: Date.now() };
    } catch (e) {
      stats.errors++;
      console.warn(`${iso(t0)} kalshi ${pathAndQuery.slice(0, 70)}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }
  /** A page or feed, with a conditional request when the source gave validators. status 304 means unchanged. */
  async function page(url: string, src?: SourceState): Promise<{ status: number; text: string; t0: number; t1: number } | null> {
    const headers: Record<string, string> = { "User-Agent": UA };
    if (src?.etag) headers["If-None-Match"] = src.etag;
    if (src?.lastModified) headers["If-Modified-Since"] = src.lastModified;
    const t0 = Date.now();
    stats.requests++;
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
      if (res.status !== 200 && res.status !== 304) throw new Error(`HTTP ${res.status}`);
      const text = res.status === 200 ? await res.text() : "";
      if (src && res.status === 200) {
        src.etag = res.headers.get("etag") ?? undefined;
        src.lastModified = res.headers.get("last-modified") ?? undefined;
      }
      return { status: res.status, text, t0, t1: Date.now() };
    } catch (e) {
      stats.errors++;
      console.warn(`${iso(t0)} ${new URL(url).host}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  // ---- jobs ----
  let tickers: string[] = [];
  async function markets(): Promise<void> {
    const found: string[] = [];
    for (const series of [eoSeries, ...petitions.map((p) => p.series).filter(Boolean)]) {
      const r = await kalshi<{ markets?: Record<string, unknown>[] }>(`/markets?series_ticker=${encodeURIComponent(series)}&status=open&limit=200`);
      if (!r) continue;
      const ms = (r.body.markets ?? []).map((m) => ({
        ticker: String(m.ticker), strikeType: m.strike_type ?? null, floor: m.floor_strike ?? null, close: m.close_time ?? null,
        bid: m.yes_bid_dollars ?? null, ask: m.yes_ask_dollars ?? null, last: m.last_price_dollars ?? null, volume: m.volume_fp ?? null,
      }));
      write({ k: "markets", series, t0: r.t0, t1: r.t1, markets: ms });
      found.push(...ms.map((m) => m.ticker));
    }
    if (found.length) tickers = found;
  }
  async function books(): Promise<void> {
    if (!tickers.length) return;
    const o: Record<string, { b: [number, number][]; a: [number, number][] }> = {};
    let t0 = 0, t1 = 0;
    for (let i = 0; i < tickers.length; i += 50) {
      const part = tickers.slice(i, i + 50);
      const r = await kalshi<{ orderbooks: ({ ticker: string } & KalshiOrderbookResponse)[] }>(`/markets/orderbooks?${part.map((t) => `tickers=${encodeURIComponent(t)}`).join("&")}`);
      if (!r) return;
      t0 ||= r.t0;
      t1 = r.t1;
      for (const ob of r.body.orderbooks ?? []) {
        const b = normalizeKalshiBook(ob.ticker, ob, r.t1);
        o[ob.ticker] = { b: b.yesBids.slice(0, levels).map((l) => [l.price, l.size]), a: b.yesAsks.slice(0, levels).map((l) => [l.price, l.size]) };
      }
    }
    write({ k: "books", t0, t1, books: o });
    stats.books += Object.keys(o).length;
  }
  /** Shared handling for a feed of items keyed by link. */
  async function feed(kind: "wh" | "news", url: string, src: SourceState, keep: number): Promise<void> {
    const r = await page(url, src);
    if (!r) return;
    const prev = src.lastOk ?? null;
    if (r.status === 200) {
      const items = parseFeed(r.text);
      if (!items.length) {
        console.warn(`${iso(r.t0)} ${kind}: reply had no items (${r.text.length} bytes); ignored`);
        return;
      }
      const baseline = Object.keys(src.seen).length === 0;
      const fresh = items.filter((it) => it.link && !(it.link in src.seen));
      for (const it of fresh) src.seen[it.link] = r.t1;
      if (fresh.length) {
        write({ k: kind, t0: r.t0, t1: r.t1, prev, ...(baseline ? { baseline: true } : {}), new: baseline ? fresh.slice(0, 40) : fresh, total: items.length });
        if (!baseline) {
          stats[kind] += fresh.length;
          if (kind === "wh") for (const it of fresh) console.log(`${iso(r.t1)} White House posted: ${it.title.slice(0, 90)} [${it.categories.join("/")}] published ${it.published}`);
        }
        const m = new Map(Object.entries(src.seen));
        prune(m, keep);
        src.seen = Object.fromEntries(m);
      }
    }
    src.lastOk = r.t1;
    saveState();
  }
  async function schedule(): Promise<void> {
    const src = state.sched;
    const r = await page(SCHEDULE_URL, src);
    if (!r) return;
    const prev = src.lastOk ?? null;
    if (r.status === 200) {
      let json: unknown;
      try {
        json = JSON.parse(r.text);
      } catch {
        console.warn(`${iso(r.t0)} schedule: reply was not JSON (${r.text.length} bytes); ignored`);
        return;
      }
      const from = easternDate(r.t1 - 86_400_000);
      const entries = scheduleEntries(json, from);
      const baseline = Object.keys(src.seen).length === 0;
      const fresh = entries.filter((e) => !(scheduleKey(e) in src.seen));
      for (const e of fresh) src.seen[scheduleKey(e)] = r.t1;
      if (fresh.length) {
        write({ k: "sched", t0: r.t0, t1: r.t1, prev, ...(baseline ? { baseline: true } : {}), new: fresh });
        if (!baseline) stats.sched += fresh.length;
      }
      // forget entries older than the window so the set stays small
      for (const key of Object.keys(src.seen)) if (key.slice(0, 10) < from) delete src.seen[key];
    }
    src.lastOk = r.t1;
    saveState();
  }
  async function petition(p: { id: string }): Promise<void> {
    const r = await page(petitionUrl(p.id));
    if (!r || r.status !== 200) return;
    const count = countSignatures(r.text);
    if (count === null) {
      console.warn(`${iso(r.t0)} petition ${p.id}: no signer table in the reply (${r.text.length} bytes); ignored`);
      return;
    }
    const table = r.text.match(/<tbody[\s\S]*?<\/tbody>/i)?.[0] ?? "";
    const sha = createHash("sha256").update(table).digest("hex").slice(0, 16);
    const before = state.petitions[p.id];
    write({ k: "petition", id: p.id, t0: r.t0, t1: r.t1, prev: before?.lastOk ?? null, count, previous: before?.count ?? null, sha });
    if (!before || before.count !== count || before.sha !== sha) {
      writeFileSync(path.join(rawDir, `petition-${p.id}-${iso(r.t1).replace(/[:.]/g, "")}.html`), r.text);
      if (before && before.count !== count) {
        stats.petitionChanges++;
        console.log(`${iso(r.t1)} petition ${p.id}: signatures ${before.count} -> ${count}`);
      }
    }
    state.petitions[p.id] = { count, sha, lastOk: r.t1 };
    saveState();
  }

  const jobs: { name: string; every: number; due: number; run: () => Promise<void> }[] = [
    { name: "markets", every: 600_000, due: 0, run: markets },
    { name: "books", every: booksEveryMs, due: 0, run: books },
    { name: "wh", every: 60_000, due: 0, run: () => feed("wh", WH_FEED, state.wh, 2000) },
    { name: "sched", every: 300_000, due: 0, run: schedule },
    { name: "news", every: 300_000, due: 0, run: () => feed("news", NEWS_FEED, state.news, 5000) },
    ...petitions.map((p) => ({ name: `petition ${p.id}`, every: 600_000, due: 0, run: () => petition(p) })),
  ];

  // ---- main loop ----
  let stop = false;
  process.on("SIGINT", () => {
    stop = true;
    console.log("SIGINT: stopping");
  });
  const started = Date.now();
  let lastBeat = started;
  let lastFreeCheck = 0;
  console.log(`${iso(started)} presignal recorder: series ${eoSeries}; petitions ${petitions.map((p) => `${p.id}${p.series ? ` (${p.series})` : ""}`).join(", ") || "none"}; books every ${booksEveryMs / 1000} s; ${hadState ? "resuming from saved state" : "no saved state, first polls are a baseline"}; output ${dir}`);
  while (!stop) {
    const now = Date.now();
    if (durationMs && now - started >= durationMs) break;
    if (now - lastFreeCheck > 600_000) {
      lastFreeCheck = now;
      const free = freeBytes(out);
      if (free < minFreeBytes) {
        console.error(`stopping: only ${(free / 1e9).toFixed(1)} GB free (minimum ${values["min-free-gb"]} GB)`);
        process.exitCode = 3;
        break;
      }
    }
    if (now - lastBeat >= 600_000) {
      lastBeat = now;
      console.log(`${iso(now)} requests ${stats.requests} errors ${stats.errors} rate-limited ${stats.limited} books ${stats.books} new: White House ${stats.wh}, schedule ${stats.sched}, news ${stats.news}, petition changes ${stats.petitionChanges}; markets ${tickers.length}`);
    }
    const job = jobs.filter((j) => j.due <= now).sort((a, b) => a.due - b.due)[0];
    if (!job) {
      await sleep(Math.min(1000, Math.max(50, Math.min(...jobs.map((j) => j.due)) - now)));
      continue;
    }
    job.due = now + job.every;
    try {
      await job.run();
    } catch (e) {
      stats.errors++;
      console.warn(`${iso(now)} ${job.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  saveState();
  releaseLock(lock);
  console.log(`${iso(Date.now())} presignal recorder stopped: requests ${stats.requests} errors ${stats.errors}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
