/**
 * Independent re-check of the one pair another agent reported above the alert thresholds: Kalshi KXGREENLAND-29-27 YES
 * + Gemini Titan GEMI-BUYGREEN-B4Y2027 NO. Read-only: public books and rule texts, no account, no order.
 *
 *   npx tsx scripts/venues-main/check-greenland.ts [--repeat 1] [--every 60]
 */
import { parseArgs } from "node:util";
import { evaluateDirection } from "../../src/arb/engine.js";
import { kalshiFeeModel, ceilCents } from "../../src/venues/fees.js";
import { getBook, getMarket, getSeries } from "../../src/venues/kalshi.js";
import type { BinaryBook, ContractPair, FeeModel } from "../../src/types.js";

const { values } = parseArgs({ options: { repeat: { type: "string", default: "1" }, every: { type: "string", default: "60" } } });
const UA = { "User-Agent": "research-readonly/1.0", Accept: "application/json" };
const K = "KXGREENLAND-29-27";
const G = "GEMI-BUYGREEN-B4Y2027";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gem = async <T>(p: string): Promise<T> => {
  const r = await fetch(`https://api.gemini.com${p}`, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${p}`);
  return (await r.json()) as T;
};
// Gemini Titan's published schedule as the agent read it: taker 0.07 x p x (1-p) per contract, rounded up to the cent.
const geminiFee: FeeModel = {
  venue: "kalshi",
  fee: (price, contracts) => ceilCents(0.07 * contracts * price * (1 - price)),
  feeOfFills: (fills) => ceilCents(fills.reduce((s, f) => s + 0.07 * f.size * f.price * (1 - f.price), 0)),
  notes: "Gemini Titan taker fee as reported in reports/venues-gemini.md (not re-read from the fee schedule here)",
};

const km = await getMarket(K);
const ks = await getSeries(K.split("-")[0]);
console.log(`Kalshi ${K}: ${km.title} | status ${km.status} | close ${new Date(km.closeTime ?? 0).toISOString()} | fee ${ks.feeType} x${ks.feeMultiplier}`);
console.log(`  rules: ${km.rulesPrimary}\n  more:  ${km.rulesSecondary.slice(0, 900)}`);
const ev = await gem<Record<string, unknown>>("/v1/prediction-markets/events/BUYGREEN");
const contracts = (ev.contracts as Record<string, unknown>[] | undefined) ?? [];
const gc = contracts.find((c) => String(c.instrumentSymbol ?? c.symbol ?? "").includes("B4Y2027")) ?? contracts[0];
console.log(`Gemini event: ${String(ev.title)} | status ${String(ev.status)} | keys ${Object.keys(ev).join(",")}`);
console.log(`  description: ${String(ev.description ?? "").slice(0, 1500)}`);
if (gc) console.log(`  contract: ${JSON.stringify(gc).slice(0, 1200)}`);

const pair: ContractPair = {
  id: "greenland-2026",
  topic: "politics",
  a: { venue: "kalshi", marketId: K, label: "Kalshi: US buys part of Greenland before 2027" },
  b: { venue: "kalshi", marketId: G, label: "Gemini Titan: same" },
  settlesAt: Date.UTC(2027, 0, 1, 15),
  resolution: "equivalent_with_caveats",
  rationale: "see reports/venues-gemini.md",
  resolutionDifferences: [],
};
for (let i = 0; i < Number(values.repeat); i++) {
  if (i) await pause(Number(values.every) * 1000);
  const t0 = Date.now();
  const [kb, gbRaw] = await Promise.all([
    getBook(K),
    gem<{ bids: { price: string; amount: string; timestamp?: string }[]; asks: { price: string; amount: string; timestamp?: string }[] }>(`/v1/book/${G}`),
  ]);
  const gb: BinaryBook = {
    venue: "kalshi",
    marketId: G,
    ts: Date.now(),
    yesBids: gbRaw.bids.map((l) => ({ price: Number(l.price), size: Number(l.amount) })).sort((a, b) => b.price - a.price),
    yesAsks: gbRaw.asks.map((l) => ({ price: Number(l.price), size: Number(l.amount) })).sort((a, b) => a.price - b.price),
  };
  const show = (b: BinaryBook) => `bids ${b.yesBids.slice(0, 4).map((l) => `${l.price}x${l.size}`).join(" ")} | asks ${b.yesAsks.slice(0, 4).map((l) => `${l.price}x${l.size}`).join(" ")}`;
  console.log(`\n${new Date(t0).toISOString()} (both books read within ${Date.now() - t0} ms)`);
  console.log(`  Kalshi YES book: ${show(kb)}`);
  console.log(`  Gemini YES book: ${show(gb)}   bid timestamps ${gbRaw.bids.slice(0, 3).map((l) => l.timestamp).join(",")}`);
  const f = evaluateDirection("yesA_noB", pair, kb, gb, kalshiFeeModel(ks), geminiFee, { now: t0 });
  if (!f) console.log("  Kalshi YES + Gemini NO: no profitable contract after fees");
  else console.log(`  Kalshi YES + Gemini NO: ${f.contracts} contracts, paid $${f.cost.toFixed(2)} + fees $${f.fees.toFixed(2)}, net $${f.netProfit.toFixed(2)} (${(f.netReturn * 100).toFixed(2)}% in ${f.daysToSettlement.toFixed(1)} days, ${f.annualizedReturn === null ? "n/a" : (f.annualizedReturn * 100).toFixed(1) + "% a year"}); average prices ${f.vwapA.toFixed(4)} and ${f.vwapB.toFixed(4)}`);
}
const trades = await gem<{ timestampms: number; price: string; amount: string; type: string }[]>(`/v1/trades/${G}?limit_trades=10`);
console.log(`\nGemini last trades: ${trades.slice(0, 6).map((t) => `${new Date(t.timestampms).toISOString()} ${t.type} ${t.amount}@${t.price}`).join(" | ")}`);
