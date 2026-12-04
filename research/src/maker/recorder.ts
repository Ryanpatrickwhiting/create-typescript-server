/**
 * Read-only recorder for two studies of Kalshi order books (public market data only; places no orders, uses no key).
 *
 *   node --import tsx src/maker/recorder.ts [--out data] [--log-dir data/logs] [--gap 400] [--hedge-every 2000]
 *        [--longshot-every 600] [--series KXHIGHNY,...] [--levels 10] [--duration 0] [--min-free-gb 8]
 *
 * 1. Hour-end hedge (data/hour-end/YYYY-MM-DD.jsonl). From about :45:20 of every hour until the top of the hour, for
 *    BTC and ETH: the 15-minute "up or down" contract that closes at the top of the hour and the three hourly threshold
 *    contracts nearest its target on each side, all in ONE batch request about every 2 seconds, so the books of one
 *    snapshot share a time. Results are read about 6 minutes after the close.
 * 2. Long-shot books (data/longshot-books/YYYY-MM-DD.jsonl). Every 10 minutes: list the open markets of a fixed set of
 *    series whose fee type has no maker fee, and store the top of the book of every market that has a side priced at
 *    20 cents or less.
 *
 * One process, one request at a time, at least --gap ms apart, so that it cannot starve the main collector, which
 * shares this machine's address (two unpaced readers earned HTTP 429 on 2026-12-03). A 429 pauses everything 6 s.
 * Lines: {"k":"series"|"meta"|"snap"|"result"|"list", ...}; books are {b:[[price,size]], a:[[price,size]]} for the YES
 * side, best first. Times are local epoch ms: t0 when the request was sent, t1 when the reply arrived.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { acquireLock, freeBytes, teeConsoleToDailyLog } from "../lib/durable.js";
import { KALSHI_BASE, normalizeKalshiBook, type KalshiOrderbookResponse } from "../venues/kalshi.js";
import type { BinaryBook } from "../types.js";
import { pickStrikes, type Threshold } from "./hourEnd.js";

export const DEFAULT_SERIES = ["KXHIGHNY", "KXHIGHCHI", "KXHIGHMIA", "KXHIGHLAX", "KXHIGHAUS", "KXHIGHDEN", "KXHIGHPHIL", "KXAAAGASD", "KXINXU", "KXRT", "KXITFMATCH", "KXGOLDD"];
export const HEDGE_SYMBOLS = [
  { sym: "BTC", m15: "KXBTC15M", hourly: "KXBTCD" },
  { sym: "ETH", m15: "KXETH15M", hourly: "KXETHD" },
] as const;
/** A market is stored by the long-shot mode when one side can be bought for this much or less. */
export const LONGSHOT_RECORD_MAX = 0.2;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (ms: number) => new Date(ms).toISOString();

/** Compact YES-side book: best `levels` bids and asks as [price, size]. */
export function compactBook(b: BinaryBook, levels: number): { b: [number, number][]; a: [number, number][] } {
  return {
    b: b.yesBids.slice(0, levels).map((l) => [l.price, l.size]),
    a: b.yesAsks.slice(0, levels).map((l) => [l.price, l.size]),
  };
}

/** Start (ms) of the recording window before the hour top `top`, and whether `now` is inside it. */
export function hedgeWindow(now: number): { top: number; active: boolean } {
  const top = Math.ceil(now / 3_600_000) * 3_600_000;
  return { top, active: now >= top - 15 * 60_000 + 20_000 && now < top };
}

/** Is this listed market a long-shot candidate (a side at LONGSHOT_RECORD_MAX or less, with a real quote)? */
export function isCandidate(yesBid: number, yesAsk: number): boolean {
  const cheapYes = yesAsk > 0 && yesAsk <= LONGSHOT_RECORD_MAX + 1e-9;
  const cheapNo = yesBid < 1 && yesBid >= 1 - LONGSHOT_RECORD_MAX - 1e-9;
  return cheapYes || cheapNo;
}

interface RawMarket {
  ticker: string;
  event_ticker: string;
  close_time?: string;
  floor_strike?: number | string | null;
  strike_type?: string;
  yes_bid_dollars?: string;
  yes_ask_dollars?: string;
  volume_24h_fp?: string;
  rules_primary?: string;
  result?: string;
  expiration_value?: string;
  status?: string;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      out: { type: "string", default: "data" },
      "log-dir": { type: "string" },
      gap: { type: "string", default: "400" },
      "hedge-every": { type: "string", default: "2000" },
      "longshot-every": { type: "string", default: "600" },
      series: { type: "string", default: DEFAULT_SERIES.join(",") },
      levels: { type: "string", default: "10" },
      duration: { type: "string", default: "0" },
      "min-free-gb": { type: "string", default: "8" },
    },
  });
  const out = path.resolve(values.out);
  const lock = path.join(out, "maker-recorder.lock");
  if (!acquireLock(lock)) {
    console.log(`another maker recorder already holds ${lock}; exiting`);
    return;
  }
  if (values["log-dir"]) teeConsoleToDailyLog(path.resolve(values["log-dir"]), "maker-recorder", 30);
  const gapMs = Number(values.gap);
  const hedgeEveryMs = Number(values["hedge-every"]);
  const longshotEveryMs = Number(values["longshot-every"]) * 1000;
  const levels = Number(values.levels);
  const durationMs = Number(values.duration) * 1000;
  const minFreeBytes = Number(values["min-free-gb"]) * 1e9;
  const series = values.series.split(",").map((s) => s.trim()).filter(Boolean);
  const hedgeDir = path.join(out, "hour-end");
  const longDir = path.join(out, "longshot-books");
  mkdirSync(hedgeDir, { recursive: true });
  mkdirSync(longDir, { recursive: true });
  const write = (dir: string, line: unknown) => appendFileSync(path.join(dir, `${iso(Date.now()).slice(0, 10)}.jsonl`), JSON.stringify(line) + "\n");

  // ---- one paced request at a time ----
  const stats = { requests: 0, errors: 0, limited: 0, hedgeSnaps: 0, longBooks: 0 };
  let lastRequest = 0;
  async function get<T>(pathAndQuery: string): Promise<{ body: T; t0: number; t1: number } | null> {
    const wait = lastRequest + gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    const t0 = (lastRequest = Date.now());
    stats.requests++;
    try {
      const res = await fetch(KALSHI_BASE + pathAndQuery, { headers: { "User-Agent": "research-readonly/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      if (res.status === 429) {
        stats.limited++;
        console.warn(`${iso(t0)} HTTP 429 on ${pathAndQuery.slice(0, 60)}; pausing 6 s`);
        await sleep(6000);
        return null;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as T;
      return { body, t0, t1: Date.now() };
    } catch (e) {
      stats.errors++;
      console.warn(`${iso(t0)} ${pathAndQuery.slice(0, 80)}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }
  async function books(tickers: string[]): Promise<{ books: Record<string, ReturnType<typeof compactBook>>; t0: number; t1: number } | null> {
    const r = await get<{ orderbooks: ({ ticker: string } & KalshiOrderbookResponse)[] }>(`/markets/orderbooks?${tickers.map((t) => `tickers=${encodeURIComponent(t)}`).join("&")}`);
    if (!r) return null;
    const o: Record<string, ReturnType<typeof compactBook>> = {};
    for (const ob of r.body.orderbooks ?? []) o[ob.ticker] = compactBook(normalizeKalshiBook(ob.ticker, ob, r.t1), levels);
    return { books: o, t0: r.t0, t1: r.t1 };
  }
  async function seriesMeta(dir: string, s: string): Promise<void> {
    const r = await get<{ series: { fee_type?: string; fee_multiplier?: number } }>(`/series/${s}`);
    if (r) write(dir, { k: "series", t: r.t1, series: s, fee_type: r.body.series.fee_type, fee_multiplier: r.body.series.fee_multiplier });
  }

  // ---- hour-end hedge ----
  interface Win {
    top: number;
    tickers: string[];
    lastTry: number;
    complete: boolean;
    done: Set<string>;
  }
  let win: Win | null = null;
  let lastHedgeSnap = 0;
  const pendingResults: { top: number; tickers: string[]; due: number; tries: number }[] = [];
  async function discover(w: Win): Promise<void> {
    w.lastTry = Date.now();
    const topS = w.top / 1000;
    for (const h of HEDGE_SYMBOLS) {
      if (w.done.has(h.sym)) continue;
      const q = `status=open&min_close_ts=${topS - 1}&max_close_ts=${topS + 1}&limit=1000`;
      const a = await get<{ markets: RawMarket[] }>(`/markets?series_ticker=${h.m15}&${q}`);
      const m15 = a?.body.markets?.[0];
      const target = Number(m15?.floor_strike);
      if (!m15 || !Number.isFinite(target) || target <= 0) continue; // not listed yet, or its target is not set yet
      const b = await get<{ markets: RawMarket[] }>(`/markets?series_ticker=${h.hourly}&${q}`);
      if (!b) continue;
      const hourly = (b.body.markets ?? []).filter((m) => m.strike_type === "greater");
      const ths: Threshold[] = hourly.map((m) => ({ ticker: m.ticker, strike: Number(m.floor_strike) }));
      const { below, above } = pickStrikes(target, ths);
      const rules = hourly.find((m) => m.ticker === (below[0] ?? above[0])?.ticker)?.rules_primary;
      write(hedgeDir, {
        k: "meta", t: b.t1, sym: h.sym, top: w.top,
        m15: { ticker: m15.ticker, target, strike_type: m15.strike_type, close: m15.close_time, rules: m15.rules_primary },
        hourlyListed: hourly.length, below, above, hourlyRules: rules,
      });
      w.tickers.push(m15.ticker, ...below.map((x) => x.ticker), ...above.map((x) => x.ticker));
      w.done.add(h.sym);
    }
    w.complete = w.done.size === HEDGE_SYMBOLS.length;
  }
  async function hedgeSnap(w: Win): Promise<void> {
    lastHedgeSnap = Date.now();
    const r = await books(w.tickers);
    if (!r) return;
    write(hedgeDir, { k: "snap", top: w.top, t0: r.t0, t1: r.t1, books: r.books });
    stats.hedgeSnaps++;
  }
  async function results(p: { top: number; tickers: string[]; due: number; tries: number }): Promise<boolean> {
    const r = await get<{ markets: RawMarket[] }>(`/markets?tickers=${p.tickers.map(encodeURIComponent).join(",")}&limit=1000`);
    if (!r) return false;
    const o: Record<string, { result: string; value?: string; status?: string }> = {};
    for (const m of r.body.markets ?? []) o[m.ticker] = { result: m.result ?? "", value: m.expiration_value, status: m.status };
    const settled = p.tickers.every((t) => o[t]?.result);
    if (settled || p.tries >= 3) write(hedgeDir, { k: "result", top: p.top, t: r.t1, settled, results: o });
    return settled;
  }

  // ---- long-shot books ----
  type Step = () => Promise<void>;
  const steps: Step[] = [];
  let lastLongshotSlot = -1;
  let lastSeriesMeta = 0;
  function planLongshot(): void {
    const cands: string[] = [];
    for (const s of series) {
      const list = (cursor: string): Step => async () => {
        const r = await get<{ markets: RawMarket[]; cursor?: string }>(`/markets?series_ticker=${s}&status=open&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        if (!r) return;
        const ms = r.body.markets ?? [];
        const rows: [string, string, number, number, number, number][] = [];
        for (const m of ms) {
          const bid = Number(m.yes_bid_dollars);
          const ask = Number(m.yes_ask_dollars);
          if (!isCandidate(bid, ask)) continue;
          rows.push([m.ticker, m.event_ticker, m.close_time ? Date.parse(m.close_time) : 0, bid, ask, Number(m.volume_24h_fp) || 0]);
          cands.push(m.ticker);
        }
        write(longDir, { k: "list", t: r.t1, series: s, open: ms.length, cands: rows });
        if (r.body.cursor && ms.length) steps.unshift(list(r.body.cursor));
      };
      steps.push(list(""));
    }
    steps.push(async () => {
      // Runs after every listing step: queue the book requests for the candidates found.
      const unique = [...new Set(cands)];
      for (let i = Math.floor((unique.length - 1) / 50) * 50; i >= 0; i -= 50) {
        const part = unique.slice(i, i + 50);
        if (!part.length) continue;
        steps.unshift(async () => {
          const r = await books(part);
          if (!r) return;
          write(longDir, { k: "snap", t0: r.t0, t1: r.t1, books: r.books });
          stats.longBooks += Object.keys(r.books).length;
        });
      }
    });
  }

  // ---- main loop ----
  let stop = false;
  process.on("SIGINT", () => {
    stop = true;
    console.log("SIGINT: stopping");
  });
  const started = Date.now();
  let lastBeat = started;
  let lastFreeCheck = 0;
  console.log(`${iso(started)} maker recorder: hedge every ${hedgeEveryMs} ms in the last 15 minutes of each hour; long-shot books of ${series.length} series every ${longshotEveryMs / 1000} s; at least ${gapMs} ms between requests; out=${out}`);
  for (const h of HEDGE_SYMBOLS) for (const s of [h.m15, h.hourly]) await seriesMeta(hedgeDir, s);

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
      console.log(`${iso(now)} requests ${stats.requests} errors ${stats.errors} rate-limited ${stats.limited} hedge snapshots ${stats.hedgeSnaps} long-shot books ${stats.longBooks}`);
    }

    // Hour-end window: open it, keep it sampled, close it and queue the result read.
    const hw = hedgeWindow(now);
    if (win && now >= win.top) {
      if (win.tickers.length) pendingResults.push({ top: win.top, tickers: win.tickers, due: win.top + 6 * 60_000, tries: 0 });
      win = null;
    }
    if (hw.active && !win) win = { top: hw.top, tickers: [], lastTry: 0, complete: false, done: new Set() };
    if (win && !win.complete && now - win.lastTry >= 5000 && now < win.top - 5 * 60_000) {
      await discover(win);
      continue;
    }
    if (win && win.tickers.length && now - lastHedgeSnap >= hedgeEveryMs) {
      await hedgeSnap(win);
      continue;
    }
    const due = pendingResults.find((p) => now >= p.due);
    if (due) {
      due.tries++;
      const ok = await results(due);
      if (ok || due.tries >= 3) pendingResults.splice(pendingResults.indexOf(due), 1);
      else due.due = now + 6 * 60_000;
      continue;
    }

    // Long-shot books: plan one pass per interval, then work through it one request at a time.
    const slot = Math.floor(now / longshotEveryMs);
    if (slot !== lastLongshotSlot && !steps.length) {
      lastLongshotSlot = slot;
      if (now - lastSeriesMeta > 6 * 3_600_000) {
        lastSeriesMeta = now;
        for (const s of series) steps.push(() => seriesMeta(longDir, s));
      }
      planLongshot();
    }
    const step = steps.shift();
    if (step) {
      await step();
      continue;
    }
    await sleep(100);
  }
  console.log(`${iso(Date.now())} stopped after ${stats.requests} requests (${stats.limited} rate-limited, ${stats.errors} errors)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
