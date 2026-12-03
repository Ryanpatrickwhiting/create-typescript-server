/**
 * Strike-ladder consistency inside one venue (read-only). For crypto "at or above K at time T" contracts with the
 * same underlying and fixing time, a higher strike can never be worth more than a lower one. If the higher strike's
 * bid is above the lower strike's ask, buying YES on the lower strike and NO on the higher strike costs less than the
 * $1 it pays at least (it pays $2 when the price fixes between the strikes).
 *
 *   npx tsx scripts/crypto-ladder.ts [--symbols btc,eth,sol,xrp] [--max 1000]
 *
 * Screens listed quotes on both venues, then prices each violation on order books with the fee-aware engine. Kalshi
 * books are live. Polymarket US books come through a 30 s CDN cache, so the two legs of a Polymarket US violation are
 * snapshots up to 30 s apart; the cache age of each is printed.
 */
import * as kalshi from "../src/venues/kalshi.js";
import * as pmus from "../src/venues/polymarketUs.js";
import { polymarketUsFeeModel } from "../src/venues/fees.js";
import { polymarketUsScenario } from "../src/arb/scan.js";
import { findArb } from "../src/arb/engine.js";
import { fetchKalshiLegs, fetchPolymarketUsLegs, type CryptoLeg } from "../src/arb/cryptoMatch.js";
import type { BinaryBook, ContractPair, FeeModel, Venue } from "../src/types.js";

const args = process.argv.slice(2);
const opt = (f: string, d: string) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const symbols = opt("symbols", "btc,eth,sol,xrp").split(",");
const maxContracts = Number(opt("max", "1000"));

function violations(legs: CryptoLeg[]): { lo: CryptoLeg; hi: CryptoLeg; gross: number }[] {
  const groups = new Map<string, CryptoLeg[]>();
  for (const l of legs) {
    if (l.kind !== "above" || l.t < Date.now() + 60_000) continue;
    const key = `${l.symbol}|${l.t}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(l);
  }
  const out: { lo: CryptoLeg; hi: CryptoLeg; gross: number }[] = [];
  for (const g of groups.values()) {
    g.sort((a, b) => a.lo - b.lo);
    for (let i = 0; i < g.length; i++)
      for (let j = i + 1; j < g.length; j++) {
        const lo = g[i], hi = g[j];
        if (hi.lo > lo.lo && lo.ask !== undefined && hi.bid !== undefined && hi.bid > lo.ask) out.push({ lo, hi, gross: hi.bid - lo.ask });
      }
  }
  return out.sort((a, b) => b.gross - a.gross);
}

const [p, k] = await Promise.all([fetchPolymarketUsLegs(symbols), fetchKalshiLegs(symbols)]);
const pmFee = polymarketUsFeeModel(polymarketUsScenario());
console.log(`${new Date().toISOString()} ladders: Kalshi ${k.legs.filter((l) => l.kind === "above").length} "above" markets, Polymarket US ${p.filter((l) => l.kind === "above").length} (fee scenario ${polymarketUsScenario()})`);

async function check(venue: Venue, name: string, legs: CryptoLeg[], feeOf: (l: CryptoLeg) => FeeModel): Promise<void> {
  const v = violations(legs);
  console.log(`\n${name}: ${v.length} strike pairs where the higher strike's listed bid is above the lower strike's listed ask`);
  let withFill = 0, total = 0;
  for (const { lo, hi, gross } of v.slice(0, 60)) {
    let a: BinaryBook, b: BinaryBook, ages = "";
    try {
      if (venue === "kalshi") [a, b] = await Promise.all([kalshi.getBook(lo.id), kalshi.getBook(hi.id)]);
      else {
        const [ra, rb] = await Promise.all([pmus.getBookWithCacheInfo(lo.id), pmus.getBookWithCacheInfo(hi.id)]);
        a = ra.book; b = rb.book; ages = ` cache ages ${ra.ageS}/${rb.ageS} s`;
      }
    } catch (e) {
      console.log(`  ! ${lo.id} / ${hi.id}: ${(e as Error).message.slice(0, 80)}`);
      continue;
    }
    // Leg a = lower strike, leg b = higher strike; "yesA_noB" is the dominance trade. The engine's $1 payout is the minimum.
    const pair: ContractPair = {
      id: `ladder-${lo.id}`, topic: "crypto", a: { venue, marketId: lo.id, label: lo.label }, b: { venue, marketId: hi.id, label: hi.label },
      settlesAt: lo.t, resolution: "equivalent_with_caveats", rationale: "strike dominance within one venue", resolutionDifferences: [],
    };
    const fills = findArb(pair, a, b, feeOf(lo), feeOf(hi), { maxContracts, maxSkewMs: 5_000 }).filter((f) => f.direction === "yesA_noB");
    const q = (bk: BinaryBook) => `${bk.yesBids[0]?.size ?? "-"}@${bk.yesBids[0]?.price ?? "-"} / ${bk.yesAsks[0]?.size ?? "-"}@${bk.yesAsks[0]?.price ?? "-"}`;
    if (fills.length) { withFill++; total += fills[0].netProfit; }
    console.log(`  ${lo.id} (${lo.lo}) vs ${hi.id} (${hi.lo}) listed gross ${gross.toFixed(3)} | low ${q(a)} | high ${q(b)}${ages} | ${
      fills.length ? `${fills[0].contracts.toFixed(2)} contracts net $${fills[0].netProfit.toFixed(2)} (${(fills[0].netReturn * 100).toFixed(2)}%)` : "no net-positive fill on the books"}`);
  }
  console.log(`  ${name}: ${Math.min(v.length, 60)} checked on books, ${withFill} with a net-positive fill, sum $${total.toFixed(2)}`);
}

await check("kalshi", "Kalshi", k.legs, (l) => k.fees.get(l.group)!);
await check("polymarket_us", "Polymarket US", p, () => pmFee);

/**
 * Range bucket against the two strikes that bound it, one venue, same fixing: [K1 <= S < K2] = above(K1) - above(K2).
 *   A) YES above(K1) + NO above(K2) + NO bucket pays exactly $2: profit = bid(K2) + bid(bucket) - ask(K1) - fees
 *   B) YES above(K2) + YES bucket + NO above(K1) pays exactly $1: profit = bid(K1) - ask(K2) - ask(bucket) - fees
 * Listed quotes only; fees approximated as 0.07 p (1-p) per leg on Kalshi and the scenario coefficient on Polymarket US.
 */
function rangeVsStrikes(name: string, legs: CryptoLeg[], coef: number): void {
  const fee = (price: number) => coef * price * (1 - price);
  const above = new Map<string, CryptoLeg>();
  for (const l of legs) if (l.kind === "above" && l.t > Date.now() + 60_000) above.set(`${l.symbol}|${l.t}|${Math.round(l.lo * 1e5)}`, l);
  let sets = 0;
  const hits: string[] = [];
  for (const b of legs) {
    if (b.kind !== "range" || b.hi === undefined || b.t < Date.now() + 60_000) continue;
    const k1 = above.get(`${b.symbol}|${b.t}|${Math.round(b.lo * 1e5)}`);
    // The strike just above the bucket: the bucket's cap plus one price step, whatever step the venue uses.
    const k2 = [1, 0.01, 0.0001, 0].map((step) => above.get(`${b.symbol}|${b.t}|${Math.round((b.hi! + step) * 1e5)}`)).find(Boolean);
    if (!k1 || !k2 || k2.lo <= k1.lo) continue;
    sets++;
    if (k2.bid !== undefined && b.bid !== undefined && k1.ask !== undefined) {
      const e = k2.bid + b.bid - k1.ask - fee(k1.ask) - fee(1 - k2.bid) - fee(1 - b.bid);
      if (e > 0) hits.push(`  A ${e.toFixed(4)} ${k1.id} ask ${k1.ask} | ${k2.id} bid ${k2.bid} | ${b.id} bid ${b.bid}`);
    }
    if (k1.bid !== undefined && k2.ask !== undefined && b.ask !== undefined) {
      const e = k1.bid - k2.ask - b.ask - fee(k2.ask) - fee(b.ask) - fee(1 - k1.bid);
      if (e > 0) hits.push(`  B ${e.toFixed(4)} ${k1.id} bid ${k1.bid} | ${k2.id} ask ${k2.ask} | ${b.id} ask ${b.ask}`);
    }
  }
  console.log(`\n${name}: ${sets} range buckets bounded by two listed strikes at the same fixing; ${hits.length} with a positive three-leg edge after fees on listed quotes`);
  for (const h of hits.slice(0, 30)) console.log(h);
}
rangeVsStrikes("Kalshi", k.legs, 0.07);
rangeVsStrikes("Polymarket US", p, polymarketUsScenario() === "app-tier1" ? 0.11 : polymarketUsScenario() === "api-rebate" ? 0.0695 * 0.3 : 0.0695);
