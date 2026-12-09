// Test L scoring. Usage: node --import tsx scripts/lip/score.ts <data dir> [--exclude-events-of <dir>[,<dir>]]
import { existsSync } from "node:fs";
import { join } from "node:path";
import { MAKER_FEE, REWARD_UNIT, makerResult, tStat, verdict, type EventTotal } from "../../src/lip/rules.js";
import { quantile, readJson, writeJson, type Market, type Program } from "./lib.js";

const dir = process.argv[2];
if (!dir) throw new Error("usage: score.ts <data dir>");
const programs = readJson<Program[]>(join(dir, "programs-paid.json"));
const { tickers, distinctMarkets } = readJson<{ tickers: string[]; distinctMarkets: number }>(join(dir, "sample.json"));
const series = readJson<Record<string, { fee_type: string; category: string }>>(join(dir, "series.json"));
const { takenAt, markets: marketList } = readJson<{ takenAt: string; markets: Market[] }>(join(dir, "markets.json"));
const markets = new Map(marketList.map((m) => [m.ticker, m]));

const exArg = process.argv.indexOf("--exclude-events-of");
const excluded = new Set<string>(exArg > 0 ? process.argv[exArg + 1].split(",").flatMap((d) => readJson<{ rows: { event: string }[] }>(join(d, "score.json")).rows.map((r) => r.event)) : []);
const byMarket = new Map<string, Program[]>();
for (const p of programs) byMarket.set(p.market_ticker, [...(byMarket.get(p.market_ticker) ?? []), p]);

interface MarketRow {
  ticker: string;
  event: string;
  series: string;
  kinds: string[];
  reward: number;
  periods: number;
  days: number;
  trades: number;
  contracts: number;
  maker: number;
  settled: boolean;
  value: number;
}
const rows: MarketRow[] = [];
const skipped = { noTape: 0, noMarket: 0, noValue: 0, sharedEvent: 0 };
for (const t of tickers) {
  const file = join(dir, "tapes", `${t}.json`);
  const m = markets.get(t);
  if (!existsSync(file)) {
    skipped.noTape++;
    continue;
  }
  if (!m) {
    skipped.noMarket++;
    continue;
  }
  const ps = byMarket.get(t) ?? [];
  if (ps.length && excluded.has(ps[0].event_ticker)) {
    skipped.sharedEvent++;
    continue;
  }
  // Mark: settlement for a decided market (settlement_value_dollars when the result is scalar), otherwise the
  // midpoint of the quote at scoring time, otherwise the last price. A market with no mark is kept only if it
  // had no trade in its periods (its trading result is then zero whatever the mark).
  let value: number | null = null;
  const settledValue = (m as unknown as { settlement_value_dollars?: string }).settlement_value_dollars;
  const decided = ["finalized", "settled", "determined"].includes(m.status);
  const settled = m.result === "yes" || m.result === "no" || (decided && settledValue !== undefined && settledValue !== "");
  if (m.result === "yes" || m.result === "no") value = m.result === "yes" ? 1 : 0;
  else if (decided && settledValue !== undefined && settledValue !== "" && Number.isFinite(Number(settledValue))) value = Number(settledValue);
  else {
    const bid = Number(m.yes_bid_dollars);
    const ask = Number(m.yes_ask_dollars);
    const last = Number(m.last_price_dollars);
    if (bid > 0 && ask > 0 && ask < 1) value = (bid + ask) / 2;
    else if (last > 0) value = last;
  }
  // Union of the market's periods, so a trade under two overlapping programs counts once.
  const spans = ps.map((p) => [Date.parse(p.start_date), Date.parse(p.end_date)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const union: [number, number][] = [];
  for (const s of spans) {
    const lastSpan = union[union.length - 1];
    if (lastSpan && s[0] <= lastSpan[1]) lastSpan[1] = Math.max(lastSpan[1], s[1]);
    else union.push([s[0], s[1]]);
  }
  const inside = (ms: number) => union.some(([a, b]) => ms >= a && ms < b);
  const fee = (series[ps[0]?.series_ticker ?? ""]?.fee_type ?? "").includes("maker_fees") ? MAKER_FEE : 0;
  let maker = 0;
  let contracts = 0;
  let trades = 0;
  const inPeriod = readJson<[number, number, number, 0 | 1][]>(file).filter(([ms]) => inside(ms));
  if (value === null && inPeriod.length > 0) {
    skipped.noValue++;
    continue;
  }
  for (const [, yes, count, takerYes] of inPeriod) {
    maker += makerResult({ yes, count, taker: takerYes ? "yes" : "no" }, value ?? 0, fee);
    contracts += count;
    trades++;
  }
  rows.push({
    ticker: t,
    event: ps[0].event_ticker,
    series: ps[0].series_ticker,
    kinds: [...new Set(ps.map((p) => p.incentive_description))],
    reward: ps.reduce((s, p) => s + p.period_reward / REWARD_UNIT, 0),
    periods: ps.length,
    days: union.reduce((s, [a, b]) => s + (b - a) / 86_400_000, 0),
    trades,
    contracts,
    maker,
    settled,
    value: value ?? -1,
  });
}

const eventsOf = (rs: MarketRow[]): EventTotal[] => {
  const m = new Map<string, EventTotal>();
  for (const r of rs) {
    const e = m.get(r.event) ?? { reward: 0, maker: 0 };
    e.reward += r.reward;
    e.maker += r.maker;
    m.set(r.event, e);
  }
  return [...m.values()];
};
const line = (label: string, rs: MarketRow[]) => {
  const v = verdict(eventsOf(rs));
  const contracts = rs.reduce((s, r) => s + r.contracts, 0);
  return { label, markets: rs.length, ...v, contracts, makerCentsPerContract: contracts > 0 ? (100 * v.maker) / contracts : 0, rewardCentsPerContract: contracts > 0 ? (100 * v.reward) / contracts : 0 };
};
const show = (l: ReturnType<typeof line>) =>
  console.log(
    `${l.label.padEnd(34)} markets ${String(l.markets).padStart(5)} events ${String(l.events).padStart(4)} reward $${l.reward.toFixed(0).padStart(7)} maker $${l.maker.toFixed(0).padStart(8)} retention ${l.retention.toFixed(2).padStart(6)} t ${l.t.toFixed(2).padStart(6)} contracts ${l.contracts.toFixed(0).padStart(9)} maker c/ct ${l.makerCentsPerContract.toFixed(2)} ${l.pass ? "PASS" : "fail"}`,
  );

const primary = line("all sampled markets", rows);
console.log(`sample: ${programs.length} programs in window, ${distinctMarkets} distinct markets, ${tickers.length} sampled, ${rows.length} scored; skipped ${JSON.stringify(skipped)}; marks taken ${takenAt}`);
show(primary);

const cuts: ReturnType<typeof line>[] = [];
for (const k of ["series_lip", "new_event"]) cuts.push(line(`only ${k}`, rows.filter((r) => r.kinds.length === 1 && r.kinds[0] === k)));
const traded = rows.filter((r) => r.contracts > 0);
cuts.push(line("no trades in period", rows.filter((r) => r.contracts === 0)));
const q1 = quantile(traded.map((r) => r.contracts), 1 / 3);
const q2 = quantile(traded.map((r) => r.contracts), 2 / 3);
cuts.push(line(`traded, low tercile (<=${q1.toFixed(0)})`, traded.filter((r) => r.contracts <= q1)));
cuts.push(line(`traded, mid tercile (<=${q2.toFixed(0)})`, traded.filter((r) => r.contracts > q1 && r.contracts <= q2)));
cuts.push(line("traded, high tercile", traded.filter((r) => r.contracts > q2)));
cuts.push(line("settled when scored", rows.filter((r) => r.settled)));
cuts.push(line("still open when scored", rows.filter((r) => !r.settled)));
for (const c of cuts) show(c);

const bySeries = new Map<string, MarketRow[]>();
for (const r of rows) bySeries.set(r.series, [...(bySeries.get(r.series) ?? []), r]);
const seriesLines = [...bySeries].map(([s, rs]) => line(s, rs)).filter((l) => l.events >= 20).sort((a, b) => b.reward + b.maker - (a.reward + a.maker));
console.log(`series with at least 20 events: ${seriesLines.length}`);
for (const l of seriesLines) show(l);
const allSeries = [...bySeries].map(([s, rs]) => line(s, rs)).sort((a, b) => a.reward + a.maker - (b.reward + b.maker));
console.log("worst ten series by total (any event count):");
for (const l of allSeries.slice(0, 10)) show(l);

const ev = eventsOf(rows).map((e) => e.reward + e.maker);
console.log(`per-event total: p5 ${quantile(ev, 0.05).toFixed(0)} p25 ${quantile(ev, 0.25).toFixed(0)} median ${quantile(ev, 0.5).toFixed(0)} p75 ${quantile(ev, 0.75).toFixed(0)} p95 ${quantile(ev, 0.95).toFixed(0)} min ${Math.min(...ev).toFixed(0)} max ${Math.max(...ev).toFixed(0)}; share positive ${(ev.filter((x) => x > 0).length / ev.length).toFixed(2)}`);
console.log(`t of maker trading result alone by event: ${tStat(eventsOf(rows).map((e) => e.maker)).toFixed(2)}`);
writeJson(join(dir, exArg > 0 ? "score-disjoint.json" : "score.json"), { takenAt, skipped, primary, cuts, series: seriesLines, rows });
