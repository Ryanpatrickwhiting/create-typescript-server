/**
 * Cross-venue arbitrage scanner.
 *   npx tsx src/arb/scan.ts --live                 # fetch books now for every pair in ALL_PAIRS
 *   Polymarket US legs use the fee scenario in PMUS_FEE_SCENARIO (api | api-rebate | app-tier1; default api).
 *   npx tsx src/arb/scan.ts --db [--skew 5000]     # replay collected book snapshots
 * The ordinary pair section scans "identical" or "equivalent_with_caveats" pairs unless --all is given;
 * materially_different pairs are never reported as arbitrage, and neither are a pair's unsafeDirections
 * (directions where a resolution difference can make both legs lose) unless --all is given.
 */
import { pathToFileURL } from "node:url";
import { PAIRS, PAIR_GROUPS, pairById } from "../pairs/catalog.js";
import { ALL_PAIRS } from "../pairs/all.js";
import type { BinaryBook, ContractPair, ContractRef, FeeModel } from "../types.js";
import { findArb, topOfBookEdges, type ArbFill } from "./engine.js";
import {
  assumeListedWinner, bucketSetStructure, dominanceStructure, evaluateStructure, guaranteedPayoff,
  NO_LISTED_BUCKET, settlementStates, type Quote, type Structure, type StructureFill,
} from "./dominance.js";
import * as kalshi from "../venues/kalshi.js";
import * as poly from "../venues/polymarket.js";
import * as polyUs from "../venues/polymarketUs.js";
import { kalshiFeeModel, polymarketFeeModel, polymarketUsFeeModel, POLYMARKET_US_TAKER_COEF, type PolymarketUsFeeScenario } from "../venues/fees.js";
import { fetchJson } from "../lib/http.js";
import { getDb, loadBooks } from "../lib/db.js";

const has = (f: string) => process.argv.includes(`--${f}`);
const arg = (f: string, d: string) => {
  const i = process.argv.indexOf(`--${f}`);
  return i >= 0 ? process.argv[i + 1] : d;
};

const feeCache = new Map<string, FeeModel>();
export async function feeModelFor(ref: ContractRef): Promise<FeeModel> {
  const key = `${ref.venue}:${ref.marketId}`;
  const hit = feeCache.get(key);
  if (hit) return hit;
  let model: FeeModel;
  if (ref.venue === "kalshi") {
    const series = ref.groupId ?? (await kalshi.getMarket(ref.marketId)).eventTicker.split("-")[0];
    model = kalshiFeeModel(await kalshi.getSeries(series));
  } else if (ref.venue === "polymarket") {
    let rows = await fetchJson<Record<string, unknown>[]>(`${poly.GAMMA_BASE}/markets?clob_token_ids=${ref.marketId}`);
    if (!rows[0]) rows = await fetchJson<Record<string, unknown>[]>(`${poly.GAMMA_BASE}/markets?clob_token_ids=${ref.marketId}&closed=true`);
    if (!rows[0]) throw new Error(`no polymarket market for token ${ref.marketId}`);
    model = polymarketFeeModel(poly.parseMarket(rows[0]));
  } else if (ref.venue === "polymarket_us") {
    model = polymarketUsFeeModel(polymarketUsScenario());
  } else {
    throw new Error(`no fee model for venue ${ref.venue}`);
  }
  feeCache.set(key, model);
  return model;
}

/**
 * Polymarket US fee scenario, from PMUS_FEE_SCENARIO: "api" (default; full API taker coefficient, no rebate),
 * "api-rebate" (70% API taker rebate, 2026-11-21 to 2026-12-31) or "app-tier1" (app/web, lowest volume tier).
 */
export function polymarketUsScenario(): PolymarketUsFeeScenario {
  const s = process.env.PMUS_FEE_SCENARIO ?? "api";
  if (!(s in POLYMARKET_US_TAKER_COEF)) throw new Error(`PMUS_FEE_SCENARIO must be one of ${Object.keys(POLYMARKET_US_TAKER_COEF).join(", ")}`);
  return s as PolymarketUsFeeScenario;
}

async function liveBook(ref: ContractRef): Promise<BinaryBook> {
  if (ref.venue === "kalshi") return kalshi.getBook(ref.marketId);
  if (ref.venue === "polymarket_us") return polyUs.getBook(ref.marketId);
  return poly.getBook(ref.marketId);
}

const FEE_VENUES = new Set(["kalshi", "polymarket", "polymarket_us"]);
function eligible(p: ContractPair): boolean {
  // PredictIt legs are skipped: no fee model (PredictIt charges 10% of profits + 5% withdrawal, which needs a
  // different, payoff-dependent treatment) and an $850-per-contract cap.
  if (!FEE_VENUES.has(p.a.venue) || !FEE_VENUES.has(p.b.venue)) return false;
  return has("all") || p.resolution !== "materially_different";
}

const fmt = (x: number | null | undefined, d = 3) => (x == null || Number.isNaN(x) ? "—" : x.toFixed(d));

function describe(f: ArbFill): string {
  return `${f.direction} ${f.contracts.toFixed(0)}c  vwapA=${fmt(f.vwapA)} vwapB=${fmt(f.vwapB)}  cost=$${f.cost.toFixed(2)} fees=$${f.fees.toFixed(2)} net=$${f.netProfit.toFixed(2)} (${(f.netReturn * 100).toFixed(2)}%, ann ${f.annualizedReturn == null ? "—" : (f.annualizedReturn * 100).toFixed(1) + "%"}, ${f.daysToSettlement.toFixed(1)}d)`;
}

async function scanLive(): Promise<void> {
  const pairs = ALL_PAIRS.filter(eligible);
  console.log(`live scan of ${pairs.length} pairs at ${new Date().toISOString()}`);
  for (const p of pairs) {
    try {
      const [ba, bb, fa, fb] = await Promise.all([liveBook(p.a), liveBook(p.b), feeModelFor(p.a), feeModelFor(p.b)]);
      // Polymarket US books carry the time the CDN cached them (up to 30 s before now), so a pair can be too far
      // apart in time to compare; say so instead of reporting "no fill".
      const apartMs = Math.abs(ba.ts - bb.ts);
      if (apartMs > 15_000) {
        console.log(`${p.id.padEnd(34)} [${p.resolution}] books ${(apartMs / 1000).toFixed(0)} s apart in time; not compared (run again)`);
        continue;
      }
      const edges = topOfBookEdges(p, ba, bb);
      const fills = findArb(p, ba, bb, fa, fb, { maxSkewMs: 15_000, includeUnsafe: has("all") });
      console.log(`${p.id.padEnd(34)} [${p.resolution}] gross edge yesA_noB=${fmt(edges.yesA_noB)} noA_yesB=${fmt(edges.noA_yesB)}  ${fills.length ? "ARB " + fills.map(describe).join(" | ") : "no net arb"}`);
    } catch (e) {
      console.log(`${p.id}: error ${(e as Error).message}`);
    }
  }
}

export interface DbScanSummary {
  pairId: string;
  resolution: string;
  matchedSnapshots: number;
  firstTs: number | null;
  lastTs: number | null;
  /** distribution of best gross edge (max over directions) */
  grossEdgeQuantiles: Record<string, number> | null;
  pctGrossPositive: number;
  pctNetPositive: number;
  maxNetProfit: number;
  maxNetReturn: number;
  /** longest run of consecutive snapshots with a net-positive arb */
  longestRun: number;
  /** sum over distinct episodes of the max net profit in each episode (rough capacity, not additive in reality) */
  episodeProfitSum: number;
  episodes: number;
}

function quantiles(xs: number[]): Record<string, number> {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
  return { p01: q(0.01), p10: q(0.1), p50: q(0.5), p90: q(0.9), p99: q(0.99), max: s[s.length - 1] };
}

export async function scanDb(maxSkewMs: number, pairs = ALL_PAIRS.filter(eligible)): Promise<DbScanSummary[]> {
  const db = getDb();
  const ins = db.prepare(
    `INSERT OR REPLACE INTO arb_observations (pair_id, ts, direction, contracts, cost, fees, net_profit, net_return, annualized_return, detail) VALUES (?,?,?,?,?,?,?,?,?,?)`,
  );
  const clear = db.prepare(`DELETE FROM arb_observations WHERE pair_id = ?`);
  const out: DbScanSummary[] = [];
  for (const p of pairs) {
    const A = loadBooks(p.a.venue, p.a.marketId);
    const B = loadBooks(p.b.venue, p.b.marketId);
    if (!A.length || !B.length) continue;
    let fa: FeeModel, fb: FeeModel;
    try {
      [fa, fb] = await Promise.all([feeModelFor(p.a), feeModelFor(p.b)]);
    } catch (e) {
      console.error(`${p.id}: skipped (${(e as Error).message})`);
      continue;
    }
    // Each --db scan recomputes the pair from all snapshots, so drop its previous rows (which may include
    // directions now excluded as unsafe).
    clear.run(p.id);
    const gross: number[] = [];
    let netPos = 0;
    let run = 0;
    let longest = 0;
    let maxNet = 0;
    let maxRet = 0;
    let episodes = 0;
    let episodeMax = 0;
    let episodeSum = 0;
    let firstTs: number | null = null;
    let lastTs: number | null = null;
    let j = 0;
    for (const a of A) {
      while (j + 1 < B.length && Math.abs(B[j + 1].ts - a.ts) <= Math.abs(B[j].ts - a.ts)) j++;
      const b = B[j];
      if (!b || Math.abs(b.ts - a.ts) > maxSkewMs) continue;
      firstTs ??= a.ts;
      lastTs = a.ts;
      const e = topOfBookEdges(p, a, b);
      const g = Math.max(e.yesA_noB ?? -1, e.noA_yesB ?? -1);
      if (g > -1) gross.push(g);
      const fills = findArb(p, a, b, fa, fb, { maxSkewMs, includeUnsafe: has("all") });
      const best = fills.sort((x, y) => y.netProfit - x.netProfit)[0];
      if (best) {
        netPos++;
        run++;
        if (run === 1) episodes++;
        episodeMax = Math.max(episodeMax, best.netProfit);
        maxNet = Math.max(maxNet, best.netProfit);
        maxRet = Math.max(maxRet, best.netReturn);
        ins.run(p.id, a.ts, best.direction, best.contracts, best.cost, best.fees, best.netProfit, best.netReturn, best.annualizedReturn, JSON.stringify({ vwapA: best.vwapA, vwapB: best.vwapB, skewMs: b.ts - a.ts }));
      } else {
        if (run > 0) episodeSum += episodeMax;
        episodeMax = 0;
        run = 0;
      }
      longest = Math.max(longest, run);
    }
    if (run > 0) episodeSum += episodeMax;
    const n = gross.length;
    out.push({
      pairId: p.id,
      resolution: p.resolution,
      matchedSnapshots: n,
      firstTs,
      lastTs,
      grossEdgeQuantiles: n ? quantiles(gross) : null,
      pctGrossPositive: n ? gross.filter((g) => g > 0).length / n : 0,
      pctNetPositive: n ? netPos / n : 0,
      maxNetProfit: maxNet,
      maxNetReturn: maxRet,
      longestRun: longest,
      episodeProfitSum: episodeSum,
      episodes,
    });
  }
  return out;
}

interface ScanStructure {
  id: string;
  refs: ContractRef[];
  build(quotes: Quote[]): Structure;
  /** Bucket sets only: the same basket restricted to venues with an exhaustive bucket set (null if impossible). */
  buildExhaustive?(quotes: Quote[]): Structure | null;
}

/**
 * Best guaranteed fill for a structure: the mixed-venue walk, or (for bucket sets) the walk restricted to
 * exhaustive venues, whichever nets more. The mixed walk alone reports nothing whenever a non-exhaustive venue
 * is cheapest on some leg, even if the exhaustive venue's own asks still sum below $1.
 */
function bestGuaranteed(job: ScanStructure, quotes: Quote[]): { structure: Structure; fill: StructureFill | null } {
  const structure = job.build(quotes);
  let fill = evaluateStructure(structure);
  const restricted = job.buildExhaustive?.(quotes);
  if (restricted) {
    const alt = evaluateStructure(restricted);
    if (alt && (!fill || alt.netProfit > fill.netProfit)) fill = alt;
  }
  return { structure, fill };
}

function structureSections(): [string, ScanStructure[]][] {
  const dominance: ScanStructure[] = PAIRS.filter((p) => p.dominance).map((p) => ({
    id: p.id, refs: [p.a, p.b], build: ([a, b]) => dominanceStructure(p, a, b),
  }));
  const buckets: ScanStructure[] = PAIR_GROUPS.map((group) => {
    const pairs = group.pairIds.map((id) => {
      const pair = pairById(id);
      if (!pair) throw new Error(`Unknown bucket ${id} in ${group.name}`);
      return pair;
    });
    const bucketQuotes = (quotes: Quote[]) => pairs.map((pair, i) => ({ pair, a: quotes[2 * i], b: quotes[2 * i + 1] }));
    return {
      id: group.name, refs: pairs.flatMap((p) => [p.a, p.b]),
      build: (quotes) => bucketSetStructure(group, bucketQuotes(quotes)),
      // Only meaningful when every listed bucket is paired; otherwise "no listed bucket" stays possible anyway.
      buildExhaustive: group.allBucketsIncluded ? (quotes) => bucketSetStructure(group, bucketQuotes(quotes), { onlyExhaustive: true }) : undefined,
    };
  });
  return [["DOMINANCE", dominance], ["BUCKET SET", buckets]];
}

function describeStructure(fill: StructureFill | null): string {
  if (!fill) return "no positive fill";
  const quantity = Number(fill.contracts.toFixed(6));
  return `${quantity} contracts, premium=$${fmt(fill.premium, 4)} fees=$${fmt(fill.fees, 4)} net=$${fmt(fill.netProfit, 4)} return=${fmt(100 * fill.netReturn, 2)}%`;
}

export function printDominance(structure: Structure): void {
  const fill = evaluateStructure(structure);
  const rows = settlementStates(structure, new Set());
  console.log(`  guaranteed floor=$${guaranteedPayoff(rows)}/unit; ${describeStructure(fill)}`);
  for (const [i, row] of rows.entries()) {
    const state = fill?.states[i];
    const status = row.excludedReason ? `excluded (${row.excludedReason})` : "possible";
    console.log(`  ${row.name}: $${row.payoffPerUnit}/unit${state ? `, payoff=$${fmt(state.payoff, 4)} net=$${fmt(state.netProfit, 4)}` : ""}; ${status}`);
  }
}

function printBucket(structure: Structure, guaranteed: StructureFill | null): void {
  const venues = guaranteed ? [...new Set(guaranteed.legs.flatMap((leg) => leg.orders.map((o) => o.ref.venue)))].join("+") : "";
  console.log(`  guaranteed: ${describeStructure(guaranteed)}${venues ? ` (venues used: ${venues})` : ""}`);
  const gap = structure.states.find((s) => s.name === NO_LISTED_BUCKET);
  if (!gap) return;
  const when = gap.possibleIfVenueUsed ? ` when the fill uses ${gap.possibleIfVenueUsed.join(" or ")}` : "";
  console.log(`  "${gap.name}" is possible${when} (floor=$0/unit).`);
  const conditional = evaluateStructure(assumeListedWinner(structure));
  const loss = conditional?.states.find((row) => row.name === gap.name)?.netProfit;
  console.log(`  conditional, excluding "${gap.name}": ${describeStructure(conditional)}${loss === undefined ? "" : `, net if all lose=-$${fmt(-loss, 4)}`}`);
}

async function scanStructuresLive(): Promise<void> {
  for (const [section, jobs] of structureSections()) {
    console.log(`\n${section}`);
    for (const job of jobs) {
      console.log(job.id);
      try {
        const quotes = await Promise.all(job.refs.map(async (ref) => {
          const [book, fee] = await Promise.all([liveBook(ref), feeModelFor(ref)]);
          return { book, fee };
        }));
        const times = quotes.map(({ book }) => book.ts);
        if (Math.max(...times) - Math.min(...times) > 15_000) {
          console.log("  skipped (book timestamps span more than 15000 ms)");
          continue;
        }
        const { structure, fill } = bestGuaranteed(job, quotes);
        if (section === "DOMINANCE") printDominance(structure);
        else printBucket(structure, fill);
      } catch (e) {
        console.log(`  skipped (${(e as Error).message})`);
      }
    }
  }
}

// Fetch depth in bounded pages. Some groups need ten histories from a multi-GB database.
function* bookHistory(ref: ContractRef): Generator<BinaryBook> {
  const times = getDb().prepare("SELECT ts FROM book_snapshots WHERE venue=? AND market_id=? ORDER BY ts")
    .all(ref.venue, ref.marketId) as { ts: number }[];
  const page = 256;
  for (let i = 0; i < times.length; i += page) {
    yield* loadBooks(ref.venue, ref.marketId, times[i].ts, times[Math.min(i + page, times.length) - 1].ts);
  }
}

/** Match complete tuples without reusing a snapshot. An oldest book outside the span can never match later books. */
export function* synchronizedBooks(histories: Iterable<BinaryBook>[], skew: number): Generator<BinaryBook[]> {
  if (!histories.length) return;
  const cursors = histories.map((books) => books[Symbol.iterator]());
  const heads = cursors.map((cursor) => cursor.next());
  while (!heads.some((head) => head.done)) {
    const books = heads.map((head) => head.value as BinaryBook);
    const times = books.map((book) => book.ts);
    const cutoff = Math.max(...times) - skew;
    const matched = Math.min(...times) >= cutoff;
    if (matched) yield books;
    for (let i = 0; i < heads.length; i++) {
      if (matched || times[i] < cutoff) heads[i] = cursors[i].next();
    }
  }
}

async function scanStructuresDb(skew: number): Promise<void> {
  for (const [section, jobs] of structureSections()) {
    console.log(`\n${section}`);
    for (const job of jobs) {
      try {
        let matched = 0, positive = 0, maxNet = 0, conditionalPositive = 0, conditionalMax = 0;
        let coverageGap = false;
        let fees: FeeModel[] | undefined;
        for (const books of synchronizedBooks(job.refs.map(bookHistory), skew)) {
          fees ??= await Promise.all(job.refs.map(feeModelFor));
          const { structure, fill } = bestGuaranteed(job, books.map((book, i) => ({ book, fee: fees![i] })));
          matched++;
          if (fill) {
            positive++;
            maxNet = Math.max(maxNet, fill.netProfit);
          }
          if (structure.states.some((s) => s.name === NO_LISTED_BUCKET)) {
            coverageGap = true;
            const conditional = evaluateStructure(assumeListedWinner(structure));
            if (conditional) {
              conditionalPositive++;
              conditionalMax = Math.max(conditionalMax, conditional.netProfit);
            }
          }
        }
        const condition = coverageGap ? `; conditional excluding "${NO_LISTED_BUCKET}": positive=${conditionalPositive} maxNet=$${fmt(conditionalMax, 4)}` : "";
        console.log(`${job.id} matched=${matched} guaranteedPositive=${positive} maxNet=$${fmt(maxNet, 4)}${condition}${matched ? "" : " (no complete snapshot within skew)"}`);
      } catch (e) {
        console.log(`${job.id}: skipped (${(e as Error).message})`);
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (has("live")) {
    await scanLive();
    await scanStructuresLive();
  }
  if (has("db")) {
    const skew = Number(arg("skew", "5000"));
    if (!Number.isFinite(skew) || skew < 0) throw new Error("--skew must be a nonnegative number of milliseconds");
    const res = await scanDb(skew);
    for (const r of res) {
      console.log(
        `${r.pairId.padEnd(34)} n=${r.matchedSnapshots} gross>0=${(r.pctGrossPositive * 100).toFixed(1)}% net>0=${(r.pctNetPositive * 100).toFixed(1)}% episodes=${r.episodes} longest=${r.longestRun} maxNet=$${r.maxNetProfit.toFixed(2)} grossEdge p50=${fmt(r.grossEdgeQuantiles?.p50)} p99=${fmt(r.grossEdgeQuantiles?.p99)} max=${fmt(r.grossEdgeQuantiles?.max)}`,
      );
    }
    await scanStructuresDb(skew);
  }
  if (!has("live") && !has("db")) console.log("usage: scan.ts --live | --db [--skew ms] [--all]");
}
