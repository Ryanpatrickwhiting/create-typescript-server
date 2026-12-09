// Test L data: paid-out liquidity programs in the sample window, their markets and the trades inside each period.
// Usage: node --import tsx scripts/lip/fetch.ts <data dir> [--budget N]
// Resumable: listings and each market's tape are cached under the data dir.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { MAX_MARKETS, SAMPLE_FIRST_MS, SAMPLE_LAST_MS } from "../../src/lip/rules.js";
import { ensureDir, get, getMarkets, listPrograms, readJson, requests, writeJson, type Market, type Program } from "./lib.js";

const dir = process.argv[2];
if (!dir) throw new Error("usage: fetch.ts <data dir> [--budget N] [--offset N] [--first ISO --last ISO] [--exclude-sample dir,dir]");
const budgetArg = process.argv.indexOf("--budget");
const budget = budgetArg > 0 ? Number(process.argv[budgetArg + 1]) : 12_000;
const offsetArg = process.argv.indexOf("--offset");
const offset = offsetArg > 0 ? Number(process.argv[offsetArg + 1]) : 0;
const argOf = (name: string) => (process.argv.indexOf(name) > 0 ? process.argv[process.argv.indexOf(name) + 1] : undefined);
// The window and exclusions default to Test L's; other pre-declared samples pass their own.
const FIRST = argOf("--first") ? Date.parse(argOf("--first")!) : SAMPLE_FIRST_MS;
const LAST = argOf("--last") ? Date.parse(argOf("--last")!) : SAMPLE_LAST_MS;
if (!Number.isFinite(FIRST) || !Number.isFinite(LAST) || FIRST >= LAST) throw new Error("bad --first/--last");
const earlier = new Set<string>((argOf("--exclude-sample") ?? "").split(",").filter(Boolean).flatMap((d) => readJson<{ tickers: string[] }>(join(d, "sample.json")).tickers));
ensureDir(dir);
ensureDir(join(dir, "tapes"));
const sha = (s: string) => createHash("sha1").update(s).digest("hex");

// 1. Paid-out programs whose period ended inside the window.
const listFile = join(dir, "programs-paid.json");
let programs: Program[];
if (existsSync(listFile)) programs = readJson<Program[]>(listFile);
else {
  // The listing is ordered by start date, newest first, and a period lasts at most 31 days: stop once a whole page
  // started more than 31 days before the window.
  const horizon = FIRST - 31 * 86_400_000;
  const all = await listPrograms("paid_out", 400, (page) => page.every((p) => Date.parse(p.start_date) < horizon));
  let firstEnd = Infinity;
  let lastEnd = -Infinity;
  for (const p of all) {
    const e = Date.parse(p.end_date);
    if (e < firstEnd) firstEnd = e;
    if (e > lastEnd) lastEnd = e;
  }
  console.log(`paid_out listing: ${all.length} programs read, period ends ${new Date(firstEnd).toISOString()} to ${new Date(lastEnd).toISOString()}`);
  programs = all.filter((p) => p.incentive_type === "liquidity" && Date.parse(p.end_date) >= FIRST && Date.parse(p.end_date) < LAST);
  writeJson(listFile, programs);
}
const allTickers = [...new Set(programs.map((p) => p.market_ticker))].filter((t) => !earlier.has(t));
const tickers = [...allTickers].sort((a, b) => sha(a).localeCompare(sha(b))).slice(offset, offset + MAX_MARKETS);
console.log(`programs in window ${programs.length}; distinct markets ${allTickers.length}; sampled ${tickers.length}`);
writeJson(join(dir, "sample.json"), { distinctMarkets: allTickers.length, tickers });

// 2. Series fee types.
const seriesFile = join(dir, "series.json");
const series: Record<string, { fee_type: string; fee_multiplier: number; category: string }> = existsSync(seriesFile) ? readJson(seriesFile) : {};
const sampled = new Set(tickers);
for (const s of new Set(programs.filter((p) => sampled.has(p.market_ticker)).map((p) => p.series_ticker))) {
  if (series[s]) continue;
  try {
    const j = await get<{ series: { fee_type: string; fee_multiplier: number; category: string } }>(`/series/${encodeURIComponent(s)}`);
    series[s] = { fee_type: j.series.fee_type, fee_multiplier: j.series.fee_multiplier, category: j.series.category };
  } catch (e) {
    console.log(`series ${s} failed: ${(e as Error).message}`);
  }
  if (Object.keys(series).length % 50 === 0) writeJson(seriesFile, series);
}
writeJson(seriesFile, series);

// 3. Tapes: every trade between the market's first period start and last period end.
type Row = [number, number, number, 0 | 1]; // created ms, yes price, count, taker is yes
const span = new Map<string, { from: number; to: number }>();
for (const p of programs) {
  if (!sampled.has(p.market_ticker)) continue;
  const e = span.get(p.market_ticker) ?? { from: Infinity, to: -Infinity };
  e.from = Math.min(e.from, Date.parse(p.start_date));
  e.to = Math.max(e.to, Date.parse(p.end_date));
  span.set(p.market_ticker, e);
}
let done = 0;
let stopped = false;
for (const t of tickers) {
  const file = join(dir, "tapes", `${t}.json`);
  if (existsSync(file)) {
    done++;
    continue;
  }
  if (requests >= budget) {
    stopped = true;
    break;
  }
  const { from, to } = span.get(t)!;
  const seen = new Set<string>();
  const rows: Row[] = [];
  let cursor = "";
  let failed = false;
  for (let page = 0; page < 500; page++) {
    let j: { trades?: { trade_id: string; created_time: string; yes_price_dollars: string; count_fp: string; taker_side: string }[]; cursor?: string };
    try {
      j = await get(`/markets/trades?ticker=${encodeURIComponent(t)}&limit=1000&min_ts=${Math.floor(from / 1000)}&max_ts=${Math.ceil(to / 1000)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    } catch (e) {
      console.log(`tape ${t} failed: ${(e as Error).message}`);
      failed = true;
      break;
    }
    for (const tr of j.trades ?? []) {
      if (seen.has(tr.trade_id)) continue;
      seen.add(tr.trade_id);
      rows.push([Date.parse(tr.created_time), Number(tr.yes_price_dollars), Number(tr.count_fp), tr.taker_side === "yes" ? 1 : 0]);
    }
    cursor = j.cursor ?? "";
    if (!cursor || (j.trades ?? []).length === 0) break;
    if (page === 499) {
      console.log(`tape ${t} did not finish paging: not saved`);
      failed = true;
    }
  }
  if (!failed) {
    writeJson(file, rows);
    done++;
  }
  if (done % 100 === 0) console.log(`${new Date().toISOString().slice(11, 19)} tapes ${done}/${tickers.length} requests ${requests}`);
}

// 4. Market details last, so marks are taken at the end of the run (scoring time).
const markets: Map<string, Market> = await getMarkets(tickers);
writeJson(join(dir, "markets.json"), { takenAt: new Date().toISOString(), markets: [...markets.values()] });
console.log(`tapes ${done}/${tickers.length}${stopped ? " (stopped at the request budget)" : ""}; markets ${markets.size}; requests ${requests}`);
