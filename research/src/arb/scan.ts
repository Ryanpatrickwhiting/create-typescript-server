/**
 * Cross-venue arbitrage scanner.
 *   npx tsx src/arb/scan.ts --live                 # fetch books now for every pair in PAIRS
 *   npx tsx src/arb/scan.ts --db [--skew 5000]     # replay collected book snapshots
 * Only pairs with resolution "identical" or "equivalent_with_caveats" are scanned unless --all is given;
 * materially_different pairs are never reported as arbitrage, and neither are a pair's unsafeDirections
 * (directions where a resolution difference can make both legs lose) unless --all is given.
 */
import { pathToFileURL } from "node:url";
import { PAIRS } from "../pairs/catalog.js";
import type { BinaryBook, ContractPair, ContractRef, FeeModel } from "../types.js";
import { findArb, topOfBookEdges, type ArbFill } from "./engine.js";
import * as kalshi from "../venues/kalshi.js";
import * as poly from "../venues/polymarket.js";
import { kalshiFeeModel, polymarketFeeModel } from "../venues/fees.js";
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
  } else {
    throw new Error(`no fee model for venue ${ref.venue}`);
  }
  feeCache.set(key, model);
  return model;
}

async function liveBook(ref: ContractRef): Promise<BinaryBook> {
  return ref.venue === "kalshi" ? kalshi.getBook(ref.marketId) : poly.getBook(ref.marketId);
}

const FEE_VENUES = new Set(["kalshi", "polymarket"]);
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
  const pairs = PAIRS.filter(eligible);
  console.log(`live scan of ${pairs.length} pairs at ${new Date().toISOString()}`);
  for (const p of pairs) {
    try {
      const [ba, bb, fa, fb] = await Promise.all([liveBook(p.a), liveBook(p.b), feeModelFor(p.a), feeModelFor(p.b)]);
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

export async function scanDb(maxSkewMs: number, pairs = PAIRS.filter(eligible)): Promise<DbScanSummary[]> {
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (has("live")) await scanLive();
  if (has("db")) {
    const res = await scanDb(Number(arg("skew", "5000")));
    for (const r of res) {
      console.log(
        `${r.pairId.padEnd(34)} n=${r.matchedSnapshots} gross>0=${(r.pctGrossPositive * 100).toFixed(1)}% net>0=${(r.pctNetPositive * 100).toFixed(1)}% episodes=${r.episodes} longest=${r.longestRun} maxNet=$${r.maxNetProfit.toFixed(2)} grossEdge p50=${fmt(r.grossEdgeQuantiles?.p50)} p99=${fmt(r.grossEdgeQuantiles?.p99)} max=${fmt(r.grossEdgeQuantiles?.max)}`,
      );
    }
  }
  if (!has("live") && !has("db")) console.log("usage: scan.ts --live | --db [--skew ms] [--all]");
}
