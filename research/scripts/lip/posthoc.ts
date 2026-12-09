// POST HOC cuts of Test L (not pre-declared): can the profitable market-days be told apart in advance?
// Unit: market-day (UTC). Reward per day is each program's pool prorated by overlap; trades are those of that day
// inside a program period. Usage: node --import tsx scripts/lip/posthoc.ts <data dir>
import { existsSync } from "node:fs";
import { join } from "node:path";
import { MAKER_FEE, REWARD_UNIT, makerResult, tStat } from "../../src/lip/rules.js";
import { readJson, writeJson, type Market, type Program } from "./lib.js";

const dir = process.argv[2];
const programs = readJson<Program[]>(join(dir, "programs-paid.json"));
const { tickers } = readJson<{ tickers: string[] }>(join(dir, "sample.json"));
const series = readJson<Record<string, { fee_type: string }>>(join(dir, "series.json"));
const { markets: marketList } = readJson<{ markets: Market[] }>(join(dir, "markets.json"));
const markets = new Map(marketList.map((m) => [m.ticker, m]));
const DAY = 86_400_000;
const exArg = process.argv.indexOf("--exclude-events-of");
const excluded = new Set<string>(exArg > 0 ? process.argv[exArg + 1].split(",").flatMap((d) => readJson<{ rows: { event: string }[] }>(join(d, "score.json")).rows.map((r) => r.event)) : []);

const byMarket = new Map<string, Program[]>();
for (const p of programs) byMarket.set(p.market_ticker, [...(byMarket.get(p.market_ticker) ?? []), p]);

interface Row { ticker: string; event: string; day: number; reward: number; maker: number; contracts: number; prev: number | null; toClose: number; price: number | null; settled: boolean }
const rows: Row[] = [];
const unmarked = new Set<string>();
for (const t of tickers) {
  const m = markets.get(t);
  const file = join(dir, "tapes", `${t}.json`);
  if (!m || !existsSync(file)) continue;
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
  const ps = byMarket.get(t) ?? [];
  if (ps.length && excluded.has(ps[0].event_ticker)) continue;
  const fee = (series[ps[0]?.series_ticker ?? ""]?.fee_type ?? "").includes("maker_fees") ? MAKER_FEE : 0;
  const spans = ps.map((p) => ({ a: Date.parse(p.start_date), b: Date.parse(p.end_date), r: p.period_reward / REWARD_UNIT }));
  const days = new Map<number, Row>();
  for (const s of spans) {
    for (let d = Math.floor(s.a / DAY); d * DAY < s.b; d++) {
      const overlap = Math.min(s.b, (d + 1) * DAY) - Math.max(s.a, d * DAY);
      if (overlap <= 0) continue;
      const row = days.get(d) ?? { ticker: t, event: ps[0].event_ticker, day: d, reward: 0, maker: 0, contracts: 0, prev: null, toClose: (Date.parse((m as unknown as { expected_expiration_time: string }).expected_expiration_time) - d * DAY) / DAY, price: null, settled };
      row.reward += (s.r * overlap) / (s.b - s.a);
      days.set(d, row);
    }
  }
  const all = readJson<[number, number, number, 0 | 1][]>(file);
  const perDay = new Map<number, number>();
  const firstPrice = new Map<number, number>();
  for (const [ms, yes, count, takerYes] of [...all].sort((x, y) => x[0] - y[0])) {
    const d = Math.floor(ms / DAY);
    perDay.set(d, (perDay.get(d) ?? 0) + count);
    if (!firstPrice.has(d)) firstPrice.set(d, yes);
    const row = days.get(d);
    if (!row || !spans.some((s) => ms >= s.a && ms < s.b)) continue;
    if (value === null) {
      unmarked.add(t);
      continue;
    }
    row.maker += makerResult({ yes, count, taker: takerYes ? "yes" : "no" }, value, fee);
    row.contracts += count;
  }
  if (unmarked.has(t)) continue; // traded but no mark: left out, as in score.ts
  // The previous day's volume is known only when the tape covers that whole UTC day, and the tape runs from the
  // first period's start to the last period's end: require the day before to lie inside that span in full.
  const tapeFrom = Math.min(...spans.map((x) => x.a));
  const tapeTo = Math.max(...spans.map((x) => x.b));
  for (const [d, row] of days) {
    if (tapeFrom <= (d - 1) * DAY && tapeTo >= d * DAY) row.prev = perDay.get(d - 1) ?? 0;
    rows.push(row);
  }
}

const cut = (label: string, rs: Row[]) => {
  const ev = new Map<string, number>();
  let reward = 0;
  let maker = 0;
  let contracts = 0;
  for (const r of rs) {
    ev.set(r.event, (ev.get(r.event) ?? 0) + r.reward + r.maker);
    reward += r.reward;
    maker += r.maker;
    contracts += r.contracts;
  }
  console.log(`${label.padEnd(40)} market-days ${String(rs.length).padStart(6)} events ${String(ev.size).padStart(4)} reward $${reward.toFixed(0).padStart(7)} maker $${maker.toFixed(0).padStart(8)} retention ${(reward > 0 ? (reward + maker) / reward : 0).toFixed(2).padStart(6)} t ${tStat([...ev.values()]).toFixed(2).padStart(6)} contracts ${contracts.toFixed(0).padStart(9)}`);
};
cut("all market-days", rows);
console.log("-- by the previous day's contracts traded (known in advance)");
const withPrev = rows.filter((r) => r.prev !== null);
cut("previous day known", withPrev);
cut("prev = 0", withPrev.filter((r) => r.prev === 0));
cut("prev 1-100", withPrev.filter((r) => (r.prev as number) > 0 && (r.prev as number) <= 100));
cut("prev 100-1000", withPrev.filter((r) => (r.prev as number) > 100 && (r.prev as number) <= 1000));
cut("prev 1000-10000", withPrev.filter((r) => (r.prev as number) > 1000 && (r.prev as number) <= 10000));
cut("prev > 10000", withPrev.filter((r) => (r.prev as number) > 10000));
console.log("-- Rule R4: previous day had no trades and more than 30 days to the expected expiration time");
cut("quiet and more than 30 days", withPrev.filter((r) => r.prev === 0 && r.toClose > 30));
cut("quiet and 30 days or less", withPrev.filter((r) => r.prev === 0 && r.toClose <= 30));
console.log("-- by days from the start of the day to the expected expiration time (close_time is rewritten when a market closes early, so it cannot be used)");
cut("expires within 1 day", rows.filter((r) => r.toClose <= 1));
cut("1-3 days", rows.filter((r) => r.toClose > 1 && r.toClose <= 3));
cut("3-7 days", rows.filter((r) => r.toClose > 3 && r.toClose <= 7));
cut("7-30 days", rows.filter((r) => r.toClose > 7 && r.toClose <= 30));
cut("more than 30 days", rows.filter((r) => r.toClose > 30));
console.log("-- both: previous day <= 1000 contracts and more than 7 days to expected expiration");
cut("quiet and far", withPrev.filter((r) => (r.prev as number) <= 1000 && r.toClose > 7));
cut("quiet and far, first half of days", withPrev.filter((r) => (r.prev as number) <= 1000 && r.toClose > 7 && r.day * DAY < Date.parse("2026-12-01T00:00:00Z")));
cut("quiet and far, second half", withPrev.filter((r) => (r.prev as number) <= 1000 && r.toClose > 7 && r.day * DAY >= Date.parse("2026-12-01T00:00:00Z")));
cut("the rest (prev known)", withPrev.filter((r) => !((r.prev as number) <= 1000 && r.toClose > 7)));
const worst = [...withPrev.filter((r) => (r.prev as number) <= 1000 && r.toClose > 7)].sort((a, b) => a.maker - b.maker).slice(0, 8);
console.log("worst quiet-and-far market-days:");
for (const r of worst) console.log(`  ${r.ticker.padEnd(38)} ${new Date(r.day * DAY).toISOString().slice(0, 10)} reward $${r.reward.toFixed(0)} maker $${r.maker.toFixed(0)} contracts ${r.contracts.toFixed(0)} prev ${r.prev}`);
writeJson(join(dir, excluded.size ? "days-disjoint.json" : "days.json"), rows);
