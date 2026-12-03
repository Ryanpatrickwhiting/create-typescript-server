/**
 * Re-price screen hits from scripts/cross-futures.mjs on live order books (read-only). Works for both hit files:
 * Kalshi vs Polymarket US (default) and Kalshi vs international Polymarket (hits written with --other pm, which carry
 * each market's YES token and fee schedule).
 *
 *   npx tsx scripts/verify-hits.ts data/universe/hits-futures.json [--min-edge 0.01] [--max 2000] [--out file.json]
 *
 * For each per-candidate hit, both books are read together and the depth-walking, fee-aware engine reports the best
 * fill in each direction under the Polymarket US fee scenario from PMUS_FEE_SCENARIO. Annualized return uses the
 * Kalshi market's expected expiration. A positive fill here still says nothing about the rules: read both texts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fetchJson } from "../src/lib/http.js";
import * as kalshi from "../src/venues/kalshi.js";
import * as pmus from "../src/venues/polymarketUs.js";
import * as polymarket from "../src/venues/polymarket.js";
import { kalshiFeeModel, polymarketFeeModel, polymarketUsFeeModel } from "../src/venues/fees.js";
import { polymarketUsScenario } from "../src/arb/scan.js";
import { findArb } from "../src/arb/engine.js";
import type { ContractPair, FeeModel } from "../src/types.js";

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const file = args.find((a) => a.endsWith(".json") && args[args.indexOf(a) - 1] !== "--out");
if (!file) throw new Error("usage: verify-hits.ts <hits.json> [--min-edge 0.01] [--max 2000] [--out file.json]");
const minEdge = Number(opt("min-edge", "0.01"));
const max = Number(opt("max", "2000"));

interface Hit { other?: "pmus" | "pm"; pmus: string; pmusTitle: string; kalshi: string; kalshiTitle: string; expected?: string; close?: string; medianMidDiff: number; legs: { kind: string; label: string; edge: number; p: string; k: string; token?: string; feesEnabled?: boolean; feeSchedule?: polymarket.PolymarketFeeSchedule | null }[] }
const hits = JSON.parse(readFileSync(file, "utf8")) as Hit[];
const pmFee = polymarketUsFeeModel(polymarketUsScenario());
const seriesFee = new Map<string, FeeModel>();
async function kFee(ticker: string): Promise<FeeModel> {
  const series = ticker.split("-")[0];
  if (!seriesFee.has(series)) seriesFee.set(series, kalshiFeeModel(await kalshi.getSeries(series)));
  return seriesFee.get(series)!;
}

const rows: Record<string, unknown>[] = [];
const seen = new Set<string>();
for (const h of hits) {
  for (const leg of h.legs) {
    if (leg.edge < minEdge || seen.has(`${leg.k}|${leg.p}`)) continue;
    seen.add(`${leg.k}|${leg.p}`);
    try {
      const isPm = h.other === "pm";
      if (isPm && !leg.token) throw new Error("hit has no token id");
      const [a, b, meta] = await Promise.all([
        kalshi.getBook(leg.k), isPm ? polymarket.getBook(leg.token!) : pmus.getBook(leg.p),
        fetchJson<{ market: Record<string, any> }>(`${kalshi.KALSHI_BASE}/markets/${encodeURIComponent(leg.k)}`, { retries: 1 }),
      ]);
      const settlesAt = Date.parse(meta.market.expected_expiration_time ?? meta.market.close_time);
      const pair: ContractPair = {
        id: `hit-${leg.p}`, topic: "other", a: { venue: "kalshi", marketId: leg.k, label: `${h.kalshiTitle} — ${leg.label}` },
        b: { venue: isPm ? "polymarket" : "polymarket_us", marketId: isPm ? leg.token! : leg.p, label: `${h.pmusTitle} — ${leg.label}` }, settlesAt, resolution: "equivalent_with_caveats",
        rationale: "screen hit; rules not yet read", resolutionDifferences: [],
      };
      const feeB = isPm ? polymarketFeeModel({ feesEnabled: !!leg.feesEnabled, feeSchedule: leg.feeSchedule ?? undefined }) : pmFee;
      // These are slow, long-dated markets: a Polymarket US copy cached up to 30 s ago is still comparable.
      const fills = findArb(pair, a, b, await kFee(leg.k), feeB, { maxContracts: max, maxSkewMs: 35_000 });
      for (const f of fills)
        rows.push({ event: h.pmusTitle, label: leg.label, k: leg.k, p: leg.p, direction: f.direction, contracts: +f.contracts.toFixed(2), outlay: +(f.cost + f.fees).toFixed(2),
          net: +f.netProfit.toFixed(2), ret: +(f.netReturn * 100).toFixed(2), days: +f.daysToSettlement.toFixed(1), annualized: f.annualizedReturn === null ? null : +(f.annualizedReturn * 100).toFixed(1),
          kTop: `${a.yesBids[0]?.size ?? "-"}@${a.yesBids[0]?.price ?? "-"} / ${a.yesAsks[0]?.size ?? "-"}@${a.yesAsks[0]?.price ?? "-"}`,
          pTop: `${b.yesBids[0]?.size ?? "-"}@${b.yesBids[0]?.price ?? "-"} / ${b.yesAsks[0]?.size ?? "-"}@${b.yesAsks[0]?.price ?? "-"}` });
    } catch (e) {
      console.log(`! ${leg.k} ~ ${leg.p}: ${(e as Error).message.slice(0, 100)}`);
    }
  }
}
rows.sort((x, y) => (y.net as number) - (x.net as number));
console.log(`${new Date().toISOString()} checked ${seen.size} screen hits with listed edge >= ${minEdge}; ${rows.length} net-positive fills on live books (fee scenario ${polymarketUsScenario()}, max ${max} contracts)`);
for (const r of rows)
  console.log(`net $${String(r.net).padStart(7)} ${String(r.ret).padStart(6)}% ann ${String(r.annualized).padStart(6)}% ${String(r.days).padStart(6)}d ${String(r.contracts).padStart(8)} x  ${String(r.direction).padEnd(9)} ${String(r.event).slice(0, 38).padEnd(38)} ${String(r.label).slice(0, 24).padEnd(24)} K ${r.kTop} | P ${r.pTop}  [${r.k} ~ ${r.p}]`);
if (args.includes("--out")) writeFileSync(opt("out", "verified.json"), JSON.stringify(rows, null, 1));
