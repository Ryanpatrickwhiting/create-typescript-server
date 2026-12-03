/**
 * Kalshi vs Polymarket US crypto price contracts, matched strike by strike and priced on live order books
 * (read-only; public endpoints; nothing is traded). Matching rules and the rule texts are in src/arb/cryptoMatch.ts.
 *
 * IMPORTANT: Polymarket US serves its public book through a CDN cache (max-age 30 s; see src/venues/polymarketUs.ts
 * and scripts/book-freshness.mjs), so a Polymarket US book is up to 30 s older than the Kalshi book read "at the same
 * moment". Every line this script prints or records carries the cache age of the Polymarket US book, and only
 * samples with age 0-1 s compare the two venues at the same time.
 *
 *   npx tsx scripts/cross-crypto.ts [--symbols btc,eth,sol,xrp] [--near 0.03] [--max 1000] [--quiet]
 *       One pass: screen every matched pair on listed quotes, then price the pairs within --near of crossing on live
 *       books with the depth-walking, fee-aware engine.
 *
 *   npx tsx scripts/cross-crypto.ts --record data/crypto-fresh [--minutes 240] [--watch 60] [--refresh 300]
 *       Recorder: each watched pair is read once per cache lifetime, timed to just after its Polymarket US copy
 *       expires, so most samples are fetched from the origin for that request (cache age 0). Kalshi's book is
 *       requested in the same instant. One JSON line per sample goes to <dir>/cross-YYYY-MM-DD.jsonl: top of book,
 *       cache age and status, Polymarket US cumulative shares traded / last trade price / open interest (public
 *       /bbo, itself cached), and the engine's best fill under the Polymarket US "api" and "api-rebate" fee
 *       scenarios. Each fresh sample is followed about 15 s later by a control sample of the same pair ("ctl": 1),
 *       read from the cache on purpose, so the report can show what the same pairs look like on stale quotes. The watch list (near-the-money "above" pairs, nearest fixings first, at most --watch) is rebuilt
 *       every --refresh seconds. Writes only its own JSONL files, never the research database.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fetchJson } from "../src/lib/http.js";
import * as kalshi from "../src/venues/kalshi.js";
import * as pmus from "../src/venues/polymarketUs.js";
import { polymarketUsFeeModel } from "../src/venues/fees.js";
import { polymarketUsScenario } from "../src/arb/scan.js";
import { findArb, type ArbFill } from "../src/arb/engine.js";
import { fetchKalshiLegs, fetchPolymarketUsLegs, matchAsPair, matchLegs, type CryptoMatch } from "../src/arb/cryptoMatch.js";
import type { BinaryBook, FeeModel, Level } from "../src/types.js";

const args = process.argv.slice(2);
const has = (f: string) => args.includes(`--${f}`);
const opt = (f: string, d: string) => (has(f) ? args[args.indexOf(`--${f}`) + 1] : d);
const symbols = opt("symbols", "btc,eth,sol,xrp").split(",");
const maxContracts = Number(opt("max", "1000"));
const quiet = has("quiet");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function loadMatches(): Promise<{ matches: CryptoMatch[]; fees: Map<string, FeeModel>; counts: string }> {
  const [p, k] = await Promise.all([fetchPolymarketUsLegs(symbols), fetchKalshiLegs(symbols)]);
  const matches = matchLegs(k.legs, p);
  return { matches, fees: k.fees, counts: `Polymarket US legs ${p.length}, Kalshi legs ${k.legs.length}, matched pairs ${matches.length}` };
}

interface PairRead { a: BinaryBook; b: BinaryBook; ageS: number | null; cacheStatus: string | null; maxAgeS: number | null; transactTs: number | null }

/** Both books of one pair, requested together, with the cache age of the Polymarket US copy. */
async function readPair(m: CryptoMatch): Promise<PairRead | null> {
  try {
    const [a, b] = await Promise.all([kalshi.getBook(m.k.id), pmus.getBookWithCacheInfo(m.p.id)]);
    return { a, b: b.book, ageS: b.ageS, cacheStatus: b.cacheStatus, maxAgeS: b.maxAgeS, transactTs: b.transactTs };
  } catch {
    return null;
  }
}

/** Polymarket US cumulative shares traded, last trade price and open interest (public /bbo); null if unavailable. */
async function readFlow(slug: string): Promise<{ st: number; lt: number | null; oi: number } | null> {
  try {
    const r = await fetchJson<{ marketData?: Record<string, any> }>(`${pmus.POLYMARKET_US_BASE}/v1/markets/${encodeURIComponent(slug)}/bbo`, { retries: 0, timeoutMs: 8000 });
    const d = r.marketData;
    if (!d) return null;
    return { st: Number(d.sharesTraded), lt: d.lastTradePx?.value == null ? null : Number(d.lastTradePx.value), oi: Number(d.openInterest) };
  } catch {
    return null;
  }
}

const top = (l: Level[]) => (l[0] ? [l[0].price, l[0].size] : null);
const brief = (f: ArbFill) => ({ dir: f.direction, n: +f.contracts.toFixed(2), cost: +f.cost.toFixed(2), fees: +f.fees.toFixed(4), net: +f.netProfit.toFixed(2), ret: +(f.netReturn * 100).toFixed(3) });

if (has("record")) {
  const dir = opt("record", "data/crypto-fresh");
  mkdirSync(dir, { recursive: true });
  const until = Date.now() + Number(opt("minutes", "240")) * 60_000;
  const watchN = Number(opt("watch", "60"));
  const refresh = Number(opt("refresh", "300")) * 1000;
  const feeApi = polymarketUsFeeModel("api");
  const feeRebate = polymarketUsFeeModel("api-rebate");
  let watch: CryptoMatch[] = [];
  let fees = new Map<string, FeeModel>();
  /** Polymarket US slug -> earliest time its cached book can have been replaced. */
  const nextAt = new Map<string, number>();
  /** Control reads: Polymarket US slug -> time to read the same pair again from the cache, about half a lifetime old. */
  const controlAt = new Map<string, number>();
  let loadedAt = 0, lastLog = Date.now();
  let rows = 0, fresh = 0, freshHits = 0, staleHits = 0;
  while (Date.now() < until) {
    const now = Date.now();
    if (now - loadedAt > refresh) {
      try {
        const m = await loadMatches();
        fees = m.fees;
        // Near the money on Kalshi's listed quotes, at least 2 minutes to the fixing, nearest fixings first.
        watch = m.matches
          .filter(({ k, p }) => k.kind === "above" && p.t > Date.now() + 120_000 && k.bid !== undefined && k.ask !== undefined && (k.bid + k.ask) / 2 > 0.08 && (k.bid + k.ask) / 2 < 0.92)
          .sort((x, y) => x.p.t - y.p.t || Math.abs((x.k.bid! + x.k.ask!) / 2 - 0.5) - Math.abs((y.k.bid! + y.k.ask!) / 2 - 0.5))
          .slice(0, watchN);
        loadedAt = now;
        console.log(`${new Date().toISOString()} ${m.counts}; watching ${watch.length}`);
      } catch (e) {
        loadedAt = now - refresh + 30_000; // try again in 30 s
        console.log(`${new Date().toISOString()} ! match refresh failed: ${(e as Error).message.slice(0, 120)}`);
      }
    }
    // The watched pair whose cached Polymarket US book expired longest ago; failing that, a pair due for its
    // control read (the same pair, read again from the cache when the copy is about 15 s old).
    const live = watch.filter((x) => x.p.t > now + 5_000);
    let m = live.filter((x) => (nextAt.get(x.p.id) ?? 0) <= now).sort((x, y) => (nextAt.get(x.p.id) ?? 0) - (nextAt.get(y.p.id) ?? 0))[0];
    const control = !m;
    if (!m) m = live.filter((x) => controlAt.has(x.p.id) && controlAt.get(x.p.id)! <= now).sort((x, y) => controlAt.get(x.p.id)! - controlAt.get(y.p.id)!)[0];
    if (!m) {
      await sleep(50);
      continue;
    }
    if (control) controlAt.delete(m.p.id);
    const [books, flow] = await Promise.all([readPair(m), control ? null : readFlow(m.p.id)]);
    if (!books) {
      if (!control) nextAt.set(m.p.id, Date.now() + 5_000);
      continue;
    }
    if (!control) {
      const ttl = books.maxAgeS ?? 30;
      nextAt.set(m.p.id, books.b.ts + Math.max(1, ttl - (books.ageS ?? 0)) * 1000 + 200);
      if (books.ageS !== null && books.ageS <= 1) controlAt.set(m.p.id, books.b.ts + 15_000);
    }
    const pair = matchAsPair(m);
    const kFee = fees.get(m.k.group)!;
    const api = findArb(pair, books.a, books.b, kFee, feeApi, { maxContracts, maxSkewMs: 2_000 });
    const rebate = findArb(pair, books.a, books.b, kFee, feeRebate, { maxContracts, maxSkewMs: 2_000 });
    appendFileSync(join(dir, `cross-${new Date().toISOString().slice(0, 10)}.jsonl`), JSON.stringify({
      ts: Math.max(books.a.ts, books.b.ts), k: m.k.id, p: m.p.id, t: m.p.t, skew: Math.abs(books.a.ts - books.b.ts), age: books.ageS, cs: books.cacheStatus, tt: books.transactTs, ctl: control ? 1 : 0,
      kb: top(books.a.yesBids), ka: top(books.a.yesAsks), pb: top(books.b.yesBids), pa: top(books.b.yesAsks), st: flow?.st ?? null, lt: flow?.lt ?? null, oi: flow?.oi ?? null,
      api: api.map(brief), rebate: rebate.map(brief),
    }) + "\n");
    rows++;
    const isFresh = books.ageS !== null && books.ageS <= 1;
    if (isFresh) fresh++;
    if (api.length) isFresh ? freshHits++ : staleHits++;
    if (Date.now() - lastLog > 300_000) {
      lastLog = Date.now();
      console.log(`${new Date().toISOString()} rows ${rows}, with Polymarket US cache age <= 1 s ${fresh}; rows with a net-positive fill (api fees): fresh ${freshHits}, stale ${staleHits}`);
    }
  }
  console.log(`${new Date().toISOString()} done: rows ${rows}, with Polymarket US cache age <= 1 s ${fresh}; rows with a net-positive fill (api fees): fresh ${freshHits}, stale ${staleHits}`);
} else {
  const near = Number(opt("near", "0.03"));
  const { matches, fees, counts } = await loadMatches();
  const now = Date.now();
  console.log(`${new Date(now).toISOString()} ${counts} (fee scenario ${polymarketUsScenario()})`);
  if (!quiet) {
    const expiries = new Map<string, number>();
    for (const { p } of matches) {
      const key = `${p.symbol} ${p.kind} ${new Date(p.t).toISOString().slice(0, 16)}Z`;
      expiries.set(key, (expiries.get(key) ?? 0) + 1);
    }
    for (const [e, c] of [...expiries].sort()) console.log(`  ${e}: ${c} pairs`);
  }
  // Listed quotes: gross edge of buying YES on one venue and NO on the other, before fees.
  const screen = matches.map((m) => {
    const yesK = m.k.ask !== undefined && m.p.bid !== undefined ? m.p.bid - m.k.ask : -1;
    const yesP = m.p.ask !== undefined && m.k.bid !== undefined ? m.k.bid - m.p.ask : -1;
    return { m, gross: Math.max(yesK, yesP) };
  });
  const candidates = screen.filter((x) => x.gross > -near && x.m.p.t > now + 60_000).sort((a, b) => b.gross - a.gross);
  console.log(`listed quotes: ${screen.filter((x) => x.gross > 0).length} pairs crossed before fees, ${candidates.length} within ${near} of crossing`);
  const pmFee = polymarketUsFeeModel(polymarketUsScenario());
  let checked = 0, withFill = 0, total = 0, freshFill = 0;
  for (const { m } of candidates) {
    const books = await readPair(m);
    if (!books) continue;
    checked++;
    const fills = findArb(matchAsPair(m), books.a, books.b, fees.get(m.k.group)!, pmFee, { maxContracts, maxSkewMs: 2_000 });
    const q = (l: Level[]) => (l[0] ? `${l[0].size}@${l[0].price}` : "-");
    if (fills.length) {
      withFill++;
      total += fills.reduce((s, f) => s + f.netProfit, 0);
      if (books.ageS !== null && books.ageS <= 1) freshFill++;
    }
    if (fills.length || !quiet)
      console.log(`  ${m.k.id.padEnd(30)} K ${q(books.a.yesBids)} / ${q(books.a.yesAsks)} | P ${q(books.b.yesBids)} / ${q(books.b.yesAsks)} (cache age ${books.ageS ?? "?"} s) | ${
        fills.length ? fills.map((f) => `${f.direction} ${f.contracts.toFixed(0)} contracts net $${f.netProfit.toFixed(2)} (${(f.netReturn * 100).toFixed(2)}%)`).join("; ") : "no net-positive fill"}`);
  }
  console.log(`live books: ${checked} pairs checked, ${withFill} with a net-positive fill (${freshFill} of them on a Polymarket US book with cache age <= 1 s), sum of net profit $${total.toFixed(2)}`);
}
