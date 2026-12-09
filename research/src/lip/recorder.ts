/**
 * Read-only recorder for Test L3 (reports/predeclared-2026-12-08-makers.md): order books of a fixed hash sample of
 * the Kalshi markets that carry a liquidity reward, every 5 minutes. Public market data only; places no orders and
 * uses no key.
 *
 *   node --import tsx src/lip/recorder.ts [--out data] [--log-dir data/logs] [--every 300] [--sample 400]
 *        [--gap 1000] [--duration 0] [--min-free-gb 9]
 *
 * Output: <out>/lip-books/YYYY-MM-DD.jsonl
 *   {"k":"pools","t":ms,"pools":{ticker:{e:event,s:series,d:pool dollars per day,g:target,f:discount,
 *                                         p:[[period start ms, period end ms, period reward dollars]]}}}  hourly
 *   {"k":"details","t":ms,"m":{ticker:[status, 24-hour volume, price level structure, expected expiration,
 *                                    close time]}}  hourly, so the schedule is archived as it stood at the time
 *   {"k":"snap","t0":ms,"t1":ms,"books":{ticker:{y:[[cents,size]],n:[[cents,size]],dy:depth,dn:depth}}}  per batch
 * y and n are the resting bids of each side, best first, down to the level that completes the target plus three
 * more; dy and dn are each side's whole displayed depth. One request at a time, at least --gap ms apart, and a 6 s
 * pause on HTTP 429, so that it cannot starve the main collector on the same address.
 */
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { acquireLock, freeBytes, teeConsoleToDailyLog } from "../lib/durable.js";
import { REWARD_UNIT } from "./rules.js";

const BASE = "https://api.elections.kalshi.com/trade-api/v2";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (ms: number) => new Date(ms).toISOString();
const sha = (s: string) => createHash("sha1").update(s).digest("hex");

export interface Pool {
  e: string;
  s: string;
  d: number;
  g: number;
  f: number;
  /** The running programs behind `d`: [period start ms, period end ms, period reward in dollars]. */
  p: [number, number, number][];
}

interface ProgramRow {
  market_ticker: string;
  event_ticker: string;
  series_ticker: string;
  incentive_type: string;
  period_reward: number;
  start_date: string;
  end_date: string;
  target_size_fp: string;
  discount_factor_bps: number;
}

/** Pools running at `now`, per market: dollars per day summed over the market's running programs. */
export function runningPools(programs: ProgramRow[], now: number): Map<string, Pool> {
  const pools = new Map<string, Pool>();
  for (const p of programs) {
    const start = Date.parse(p.start_date);
    const end = Date.parse(p.end_date);
    if (p.incentive_type !== "liquidity" || !(start <= now && now < end)) continue;
    const e = pools.get(p.market_ticker) ?? { e: p.event_ticker, s: p.series_ticker, d: 0, g: Number(p.target_size_fp), f: p.discount_factor_bps / 10_000, p: [] };
    e.d += p.period_reward / REWARD_UNIT / ((end - start) / 86_400_000);
    e.p.push([start, end, p.period_reward / REWARD_UNIT]);
    pools.set(p.market_ticker, e);
  }
  return pools;
}

/** The `n` tickers with the lowest SHA-1. */
export function hashSample(tickers: string[], n: number): string[] {
  return [...tickers].sort((a, b) => sha(a).localeCompare(sha(b))).slice(0, n);
}

/** Bids of one side, best first, cut after the level that completes the target plus `extra` more levels. */
export function cutLevels(rows: [string, string][] | null | undefined, target: number, extra = 3): { levels: [number, number][]; depth: number } {
  const all = (rows ?? [])
    .map(([p, s]) => [Math.round(Number(p) * 100), Number(s)] as [number, number])
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[0] - a[0]);
  const depth = all.reduce((s, [, z]) => s + z, 0);
  let cum = 0;
  let keep = all.length;
  for (let i = 0; i < all.length; i++) {
    cum += all[i][1];
    if (cum >= target) {
      keep = Math.min(all.length, i + 1 + extra);
      break;
    }
  }
  return { levels: all.slice(0, keep), depth };
}

async function main() {
  const { values } = parseArgs({
    options: {
      out: { type: "string", default: "data" },
      "log-dir": { type: "string", default: "data/logs" },
      every: { type: "string", default: "300" },
      sample: { type: "string", default: "400" },
      gap: { type: "string", default: "1000" },
      duration: { type: "string", default: "0" },
      "min-free-gb": { type: "string", default: "9" },
    },
  });
  const out = values.out!;
  const dir = path.join(out, "lip-books");
  mkdirSync(dir, { recursive: true });
  mkdirSync(values["log-dir"]!, { recursive: true });
  teeConsoleToDailyLog(values["log-dir"]!, "lip-recorder");
  if (!acquireLock(path.join(out, "lip-recorder.lock"))) {
    console.log("another lip recorder holds the lock; exiting");
    return;
  }
  const everyMs = Number(values.every) * 1000;
  const sampleSize = Number(values.sample);
  const gapMs = Number(values.gap);
  const durationMs = Number(values.duration) * 1000;
  const minFreeBytes = Number(values["min-free-gb"]) * 1e9;
  const stats = { requests: 0, limited: 0, errors: 0, snaps: 0, books: 0 };
  let last = 0;

  async function get<T>(pathAndQuery: string): Promise<{ body: T; t0: number; t1: number } | null> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const wait = last + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      const t0 = last;
      stats.requests++;
      try {
        const res = await fetch(`${BASE}${pathAndQuery}`, { headers: { "user-agent": "research-readonly/1.0" }, signal: AbortSignal.timeout(20_000) });
        if (res.status === 429) {
          stats.limited++;
          await sleep(6000);
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return { body: (await res.json()) as T, t0, t1: Date.now() };
      } catch (e) {
        stats.errors++;
        console.log(`${iso(Date.now())} ${pathAndQuery.slice(0, 60)}: ${(e as Error).message}`);
        await sleep(2000);
      }
    }
    return null;
  }
  const write = (line: unknown) => appendFileSync(path.join(dir, `${iso(Date.now()).slice(0, 10)}.jsonl`), `${JSON.stringify(line)}\n`);

  let pools = new Map<string, Pool>();
  let tickers: string[] = [];
  async function refresh(): Promise<boolean> {
    const programs: ProgramRow[] = [];
    let cursor = "";
    for (let page = 0; page < 40; page++) {
      const r = await get<{ incentive_programs?: ProgramRow[]; next_cursor?: string }>(`/incentive_programs?status=active&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      if (!r) return false;
      programs.push(...(r.body.incentive_programs ?? []));
      cursor = r.body.next_cursor ?? "";
      if (!cursor || (r.body.incentive_programs ?? []).length === 0) break;
    }
    const now = Date.now();
    const running = runningPools(programs, now);
    if (running.size === 0) return false;
    tickers = hashSample([...running.keys()], sampleSize);
    pools = new Map(tickers.map((t) => [t, running.get(t)!]));
    write({ k: "pools", t: now, running: running.size, pools: Object.fromEntries(pools) });
    const details: Record<string, [string, number, string, string, string]> = {};
    for (let i = 0; i < tickers.length; i += 80) {
      const r = await get<{ markets?: { ticker: string; status: string; volume_24h_fp: string; price_level_structure: string; expected_expiration_time: string; close_time: string }[] }>(
        `/markets?limit=1000&tickers=${tickers.slice(i, i + 80).map(encodeURIComponent).join(",")}`,
      );
      for (const m of r?.body.markets ?? []) details[m.ticker] = [m.status, Number(m.volume_24h_fp), m.price_level_structure, m.expected_expiration_time, m.close_time];
    }
    write({ k: "details", t: Date.now(), m: details });
    return true;
  }

  async function snapshot() {
    for (let i = 0; i < tickers.length; i += 90) {
      const part = tickers.slice(i, i + 90);
      const r = await get<{ orderbooks?: { ticker: string; orderbook_fp?: { yes_dollars?: [string, string][] | null; no_dollars?: [string, string][] | null } }[] }>(`/markets/orderbooks?${part.map((t) => `tickers=${encodeURIComponent(t)}`).join("&")}`);
      if (!r) continue;
      const books: Record<string, { y: [number, number][]; n: [number, number][]; dy: number; dn: number }> = {};
      for (const ob of r.body.orderbooks ?? []) {
        const target = pools.get(ob.ticker)?.g ?? 1000;
        const y = cutLevels(ob.orderbook_fp?.yes_dollars, target);
        const n = cutLevels(ob.orderbook_fp?.no_dollars, target);
        books[ob.ticker] = { y: y.levels, n: n.levels, dy: y.depth, dn: n.depth };
      }
      write({ k: "snap", t0: r.t0, t1: r.t1, books });
      stats.books += Object.keys(books).length;
    }
    stats.snaps++;
  }

  let stop = false;
  process.on("SIGINT", () => {
    stop = true;
  });
  const started = Date.now();
  let lastRefresh = 0;
  let lastSlot = -1;
  let lastBeat = started;
  let lastFreeCheck = 0;
  console.log(`${iso(started)} lip recorder: ${sampleSize} markets every ${everyMs / 1000} s, at least ${gapMs} ms between requests; out=${dir}`);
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
    if (now - lastBeat >= 1_800_000) {
      lastBeat = now;
      console.log(`${iso(now)} requests ${stats.requests} errors ${stats.errors} rate-limited ${stats.limited} snapshots ${stats.snaps} books ${stats.books} markets ${tickers.length}`);
    }
    if (now - lastRefresh >= 3_600_000 || tickers.length === 0) {
      lastRefresh = now;
      if (!(await refresh()) && tickers.length === 0) {
        await sleep(30_000);
        lastRefresh = 0;
      }
      continue;
    }
    const slot = Math.floor(now / everyMs);
    if (slot !== lastSlot) {
      lastSlot = slot;
      await snapshot();
      continue;
    }
    await sleep(500);
  }
  console.log(`${iso(Date.now())} stopped after ${stats.requests} requests (${stats.limited} rate-limited, ${stats.errors} errors), ${stats.snaps} snapshots`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
