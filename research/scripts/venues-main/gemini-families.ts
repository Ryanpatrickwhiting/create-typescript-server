/**
 * Gemini's prediction exchange lists many of the same questions as Kalshi, often with the same title and the same
 * set of thresholds. This reads both venues' public listings for a hand-written table of event families, pairs the
 * contracts whose labels carry the same numbers (or the same name), and prices every pair whose top-of-book quotes
 * cross on LIVE order books with both venues' taker fees. Read-only: no account, no order.
 *
 *   npx tsx scripts/venues-main/gemini-families.ts [--all] [--min-net 0]
 *
 * A printed fill is a candidate. The two rulebooks still have to be read side by side before it means anything.
 */
import { parseArgs } from "node:util";
import { evaluateDirection } from "../../src/arb/engine.js";
import { kalshiFeeModel, ceilCents } from "../../src/venues/fees.js";
import { getBook, getEventMarkets, getSeries } from "../../src/venues/kalshi.js";
import type { BinaryBook, ContractPair, FeeModel } from "../../src/types.js";

const { values } = parseArgs({ options: { all: { type: "boolean", default: false }, "min-net": { type: "string", default: "0" }, family: { type: "string", multiple: true } } });
const UA = { "User-Agent": "research-readonly/1.0", Accept: "application/json" };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gem = async <T>(p: string): Promise<T> => {
  await pause(1100);
  const r = await fetch(`https://api.gemini.com${p}`, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${p}`);
  return (await r.json()) as T;
};
const geminiFee: FeeModel = {
  venue: "kalshi",
  fee: (price, contracts) => ceilCents(0.07 * contracts * price * (1 - price)),
  feeOfFills: (fills) => ceilCents(fills.reduce((s, f) => s + 0.07 * f.size * f.price * (1 - f.price), 0)),
  notes: "Gemini taker fee 0.07 x contracts x p x (1-p), rounded up to the cent (Gemini's fee page, read 2026-12-04)",
};

/** Gemini event ticker, Kalshi event ticker, how labels are matched. */
const FAMILIES: [string, string, "nums" | "name"][] = [
  ["SPXEND26", "KXINXY-26DEC31H1600", "nums"],
  ["NASDAQ2026", "KXNASDAQ100Y-26DEC31H1600", "nums"],
  ["SPXLOW26", "KXINXMINY-01JAN2027", "nums"],
  ["SPXHIGH26", "KXINXMAXY-01JAN2027", "nums"],
  ["GDP2026", "KXGDPYEAR-26", "nums"],
  ["DUNEPART3RT", "KXRT-DUNE", "nums"],
  ["AVENGERSDOOMSDAYRT", "KXRT-AVE", "nums"],
  ["GOTY2026", "KXGAMEAWARDS-2026", "name"],
  ["FEDCRIME26", "KXFEDERALCHARGE-27JAN01", "name"],
  ["FRA2027", "KXFRENCHPRES-27", "name"],
  ["ILPM26", "KXISRAELPM-26OCT27", "name"],
  ["HORMUZNORMAL", "KXHORMUZNORM-26MAR17", "nums"],
  ["ALITORETIRE", "KXALITOOUT", "nums"],
  ["STRIPEIPO", "KXSTRIPEIPO", "nums"],
  ["FED261211", "KXFEDDECISION-26DEC", "name"],
  ["BUYGREEN", "KXGREENLAND-29", "nums"],
  ["NASAMOON", "MOON", "nums"],
];
const MONTHS: Record<string, string> = { january: "jan", february: "feb", march: "mar", april: "apr", june: "jun", july: "jul", august: "aug", september: "sep", october: "oct", november: "nov", december: "dec" };
const words = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/(\d),(\d)/g, "$1$2").replace(/[^a-z0-9.>]+/g, " ").split(" ").filter(Boolean).map((w) => MONTHS[w] ?? w.replace(/\.$/, ""));
const numKey = (s: string) => {
  const w = words(s);
  const nums = w.filter((x) => /^\d/.test(x)).map((x) => String(Number(x))).join(",");
  const mon = w.filter((x) => Object.values(MONTHS).includes(x) || x === "may").join(",");
  const dir = /below|or less|under|lower/.test(s.toLowerCase()) ? "lo" : "";
  return `${nums}|${mon}|${dir}`;
};
const nameKey = (s: string) => words(s).filter((w) => !["the", "of", "bps", "fed", "rate", "j", "d", "jr"].includes(w)).sort().join(" ");

interface GContract { instrumentSymbol: string; label: string; status?: string; marketState?: string; expiryDate?: string; prices?: { bestBid?: string; bestAsk?: string } }
let pairsSeen = 0;
let crossed = 0;
// --family GEMINI_EVENT:KALSHI_EVENT[:nums|name] (repeatable) replaces the built-in table.
const families: [string, string, "nums" | "name"][] = values.family?.length
  ? values.family.map((f) => { const [g, k, m] = f.split(":"); return [g, k, m === "name" ? "name" : "nums"]; })
  : FAMILIES;
for (const [gT, kT, mode] of families) {
  let ge: { title: string; expiryDate?: string; contracts: GContract[] };
  let km: Awaited<ReturnType<typeof getEventMarkets>>;
  try {
    ge = await gem(`/v1/prediction-markets/events/${gT}`);
    await pause(500);
    km = await getEventMarkets(kT);
  } catch (e) {
    console.log(`${gT} / ${kT}: could not read (${(e as Error).message})`);
    continue;
  }
  const key = mode === "nums" ? numKey : nameKey;
  const kBy = new Map<string, (typeof km)[number][]>();
  for (const m of km) {
    const k = key(String(m.raw.yes_sub_title ?? m.title));
    (kBy.get(k) ?? kBy.set(k, []).get(k)!).push(m);
  }
  const series = await getSeries(String(km[0]?.raw.series_ticker ?? kT.split("-")[0]));
  let matched = 0;
  const lines: string[] = [];
  for (const c of ge.contracts) {
    if ((c.marketState ?? c.status) !== "open") continue;
    const ms = kBy.get(key(c.label));
    if (!ms || ms.length !== 1) continue;
    const m = ms[0];
    if (m.status !== "active" && m.status !== "open") continue;
    matched++;
    pairsSeen++;
    const gBid = Number(c.prices?.bestBid ?? NaN);
    const gAsk = Number(c.prices?.bestAsk ?? NaN);
    const kBid = Number(m.raw.yes_bid_dollars ?? NaN);
    const kAsk = Number(m.raw.yes_ask_dollars ?? NaN);
    const top = Math.max(gBid > 0 && kAsk > 0 ? gBid - kAsk : -1, kBid > 0 && gAsk > 0 ? kBid - gAsk : -1);
    const tag = `${c.instrumentSymbol} "${c.label}" ${gBid || "-"}/${gAsk || "-"}  vs  ${m.ticker} "${String(m.raw.yes_sub_title)}" ${kBid}/${kAsk}`;
    if (values.all) lines.push(`    ${tag}`);
    if (top <= 0) continue;
    crossed++;
    await pause(500);
    const t0 = Date.now();
    const [kb, gRaw] = await Promise.all([getBook(m.ticker), gem<{ bids: { price: string; amount: string }[]; asks: { price: string; amount: string }[] }>(`/v1/book/${c.instrumentSymbol}`)]);
    const gb: BinaryBook = {
      venue: "kalshi",
      marketId: c.instrumentSymbol,
      ts: Date.now(),
      yesBids: gRaw.bids.map((l) => ({ price: Number(l.price), size: Number(l.amount) })).sort((a, b) => b.price - a.price),
      yesAsks: gRaw.asks.map((l) => ({ price: Number(l.price), size: Number(l.amount) })).sort((a, b) => a.price - b.price),
    };
    const settles = Date.parse(String(c.expiryDate ?? ge.expiryDate ?? m.closeTime ?? "")) || (m.closeTime ?? Date.now() + 30 * 86400_000);
    const mk = (a: BinaryBook, b: BinaryBook, fa: FeeModel, fb: FeeModel, la: string, lb: string) => {
      const pair: ContractPair = { id: `${gT}-${c.label}`, topic: "other", a: { venue: "kalshi", marketId: a.marketId, label: la }, b: { venue: "kalshi", marketId: b.marketId, label: lb }, settlesAt: Math.max(settles, m.closeTime ?? 0), resolution: "equivalent_with_caveats", rationale: "screen", resolutionDifferences: [] } as ContractPair;
      return evaluateDirection("yesA_noB", pair, a, b, fa, fb, { now: t0 });
    };
    const f1 = mk(kb, gb, kalshiFeeModel(series), geminiFee, "Kalshi", "Gemini"); // Kalshi YES + Gemini NO
    const f2 = mk(gb, kb, geminiFee, kalshiFeeModel(series), "Gemini", "Kalshi"); // Gemini YES + Kalshi NO
    for (const [f, dir] of [[f1, "Kalshi YES + Gemini NO"], [f2, "Gemini YES + Kalshi NO"]] as const) {
      if (!f || f.netProfit < Number(values["min-net"])) continue;
      lines.push(`  ** ${dir}: ${f.contracts} contracts, paid $${f.cost.toFixed(2)} + fees $${f.fees.toFixed(2)}, net $${f.netProfit.toFixed(2)} (${(f.netReturn * 100).toFixed(2)}% in ${f.daysToSettlement.toFixed(1)} days, ${f.annualizedReturn === null ? "n/a" : (f.annualizedReturn * 100).toFixed(0) + "%/yr"}) | ${tag}`);
    }
    if (!f1 && !f2) lines.push(`     crossed at the top but nothing left after fees: ${tag}`);
  }
  console.log(`${gT} "${ge.title}" vs ${kT}: ${ge.contracts.length} Gemini contracts, ${km.length} Kalshi markets, ${matched} paired (Kalshi fee ${series.feeType} x${series.feeMultiplier})`);
  for (const l of lines) console.log(l);
}
console.log(`${new Date().toISOString()}: ${pairsSeen} pairs compared, ${crossed} crossed at the top of book`);
