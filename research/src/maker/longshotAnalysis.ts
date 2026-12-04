/**
 * Score hypothetical resting orders that sell long shots, using the recorded books and Kalshi's public trade tape,
 * under the rule fixed in ./longshot.ts (read-only: public GET requests for trades and results, cached on disk).
 *
 *   node --import tsx src/maker/longshotAnalysis.ts [--dir data/longshot-books] [--cache data/longshot-books/tape]
 *        [--from 2026-12-04] [--to 2026-12-31] [--max-markets 0] [--gap 500]
 *
 * PASS RULE, FIXED ON 2026-12-04 BEFORE ANY DATA: the strategy is called a finding only if ALL of these hold on
 * orders in settled markets: (a) at least 30 events with a fill; (b) profit per filled contract is positive with a
 * cluster-robust t of 2 or more (clusters = events); (c) it is positive in both halves of the sample split at the
 * median posting time; (d) the average profit per calendar day recorded is $20 or more at ORDER_SIZE; (e) profit over
 * peak collateral, annualized, is 15% or more. Anything less is reported as "no finding".
 *
 * Run it only when the recorder's hour-end window is not active if the address is close to its request limit: it pages
 * the trade tape one request at a time, --gap ms apart.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { KALSHI_BASE } from "../venues/kalshi.js";
import { clusteredMean, collateral, eligible, queueFill, settle, ORDER_SIZE, type PostedOrder, type Trade } from "./longshot.js";

type Compact = { b: [number, number][]; a: [number, number][] };
interface MarketInfo {
  ticker: string;
  event: string;
  series: string;
  close: number;
  tops: { t: number; bid?: [number, number]; ask?: [number, number] }[];
}
export interface Scored {
  ticker: string;
  event: string;
  series: string;
  order: PostedOrder;
  filled: number;
  pnl: number;
  /** Profit had the whole order been filled at once: shows how much worse the fills are than the average order. */
  pnlIfAllFilled: number;
  collateral: number;
}

/** Orders posted under rule 3 from a market's top-of-book timeline (sorted by time). */
export function postOrders(tops: MarketInfo["tops"], close: number): PostedOrder[] {
  const out: PostedOrder[] = [];
  let free = 0;
  for (const s of tops) {
    if (s.t < free || (close && s.t >= close)) continue;
    const o = eligible(s.bid && { price: s.bid[0], size: s.bid[1] }, s.ask && { price: s.ask[0], size: s.ask[1] }, s.t);
    if (!o) continue;
    out.push(o);
    free = o.expiresAt;
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      dir: { type: "string", default: "data/longshot-books" },
      cache: { type: "string", default: "data/longshot-books/tape" },
      from: { type: "string", default: "0000" },
      to: { type: "string", default: "9999" },
      "max-markets": { type: "string", default: "0" },
      gap: { type: "string", default: "500" },
    },
  });
  const dir = path.resolve(values.dir);
  const cache = path.resolve(values.cache);
  mkdirSync(cache, { recursive: true });
  const gap = Number(values.gap);
  const files = readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f) && f.slice(0, 10) >= values.from && f.slice(0, 10) <= values.to).sort();
  const markets = new Map<string, MarketInfo>();
  const feeType = new Map<string, string>();
  for (const f of files) {
    for (const line of readFileSync(path.join(dir, f), "utf8").split("\n")) {
      if (!line) continue;
      const o = JSON.parse(line) as { k: string } & Record<string, unknown>;
      if (o.k === "series") feeType.set(String(o.series), String(o.fee_type));
      else if (o.k === "list") {
        for (const [ticker, event, close] of o.cands as [string, string, number][]) {
          if (!markets.has(ticker)) markets.set(ticker, { ticker, event, series: String(o.series), close, tops: [] });
        }
      } else if (o.k === "snap") {
        for (const [ticker, c] of Object.entries(o.books as Record<string, Compact>)) {
          markets.get(ticker)?.tops.push({ t: Number(o.t1), bid: c.b[0], ask: c.a[0] });
        }
      }
    }
  }
  const days = new Set(files.map((f) => f.slice(0, 10))).size;
  const usable = [...markets.values()].filter((m) => feeType.get(m.series) === "quadratic");
  console.log(`files ${files.length} (${days} days); markets recorded ${markets.size}; in series with no maker fee ${usable.length}`);

  let last = 0;
  async function get<T>(q: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const wait = last + gap - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      const res = await fetch(KALSHI_BASE + q, { headers: { "User-Agent": "research-readonly/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return (await res.json()) as T;
      if (res.status !== 429 || attempt >= 10) throw new Error(`HTTP ${res.status} ${q}`);
      await sleep(6000 + attempt * 2000);
    }
  }
  async function settledWithTape(m: MarketInfo, from: number, to: number): Promise<{ result: "yes" | "no"; trades: Trade[] } | null> {
    const file = path.join(cache, `${m.ticker}.json`);
    if (existsSync(file)) {
      const c = JSON.parse(readFileSync(file, "utf8")) as { result: "yes" | "no"; from: number; to: number; trades: Trade[] };
      if (c.from <= from && c.to >= to) return c;
    }
    const mk = (await get<{ market: { result?: string } }>(`/markets/${encodeURIComponent(m.ticker)}`)).market;
    if (mk.result !== "yes" && mk.result !== "no") return null; // not settled yet (or void): leave for a later run
    const trades: Trade[] = [];
    let cursor = "";
    do {
      const r = await get<{ trades: { created_time: string; yes_price_dollars: string; count_fp: string; taker_side: "yes" | "no" }[]; cursor?: string }>(
        `/markets/trades?ticker=${encodeURIComponent(m.ticker)}&limit=1000&min_ts=${Math.floor(from / 1000)}&max_ts=${Math.ceil(to / 1000) + 1}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      for (const t of r.trades ?? []) trades.push({ ts: Date.parse(t.created_time), yesPrice: Number(t.yes_price_dollars), count: Number(t.count_fp), takerSide: t.taker_side });
      cursor = r.trades?.length ? (r.cursor ?? "") : "";
    } while (cursor);
    const c = { result: mk.result as "yes" | "no", from, to, trades };
    writeFileSync(file, JSON.stringify(c));
    return c;
  }

  const now = Date.now();
  const scored: Scored[] = [];
  let unsettled = 0;
  let done = 0;
  const maxMarkets = Number(values["max-markets"]);
  for (const m of usable) {
    m.tops.sort((a, b) => a.t - b.t);
    const orders = postOrders(m.tops, m.close);
    if (!orders.length) continue;
    if (m.close > now) {
      unsettled++;
      continue;
    }
    if (maxMarkets && done >= maxMarkets) break;
    const tape = await settledWithTape(m, orders[0].postedAt, orders.at(-1)!.expiresAt);
    if (!tape) {
      unsettled++;
      continue;
    }
    done++;
    for (const order of orders) {
      const { filled } = queueFill(order, tape.trades);
      scored.push({ ticker: m.ticker, event: m.event, series: m.series, order, filled, pnl: settle(order, filled, tape.result), pnlIfAllFilled: settle(order, order.size, tape.result), collateral: collateral(order, filled) });
    }
  }

  const fmt = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "n/a");
  const report = (label: string, rows: Scored[]) => {
    const filledRows = rows.filter((r) => r.filled > 0);
    const cm = clusteredMean(filledRows.map((r) => ({ cluster: r.event, value: r.pnl, weight: r.filled })));
    const all = clusteredMean(rows.map((r) => ({ cluster: r.event, value: r.pnlIfAllFilled, weight: r.order.size })));
    const contracts = filledRows.reduce((s, r) => s + r.filled, 0);
    console.log(
      `${label.padEnd(22)} orders ${String(rows.length).padStart(6)}  with a fill ${String(filledRows.length).padStart(5)}  contracts filled ${String(Math.round(contracts)).padStart(7)} of ${rows.length * ORDER_SIZE}` +
        `  profit $${fmt(filledRows.reduce((s, r) => s + r.pnl, 0))}  per filled contract ${fmt(cm.mean * 100)}c (s.e. ${fmt(cm.se * 100)}c, t ${fmt(cm.mean / cm.se)}, ${cm.clusters} events)` +
        `  if every order had filled ${fmt(all.mean * 100)}c`,
    );
    return { cm, filledRows };
  };
  console.log(`settled markets scored ${done}; markets with orders not yet settled ${unsettled}`);
  const total = report("ALL", scored);
  for (const side of ["sellYes", "sellNo"] as const) report(side, scored.filter((r) => r.order.side === side));
  const band = (r: Scored) => {
    const c = Math.round((r.order.side === "sellYes" ? r.order.yesPrice : 1 - r.order.yesPrice) * 100);
    return c <= 1 ? "1c" : c <= 3 ? "2-3c" : c <= 6 ? "4-6c" : "7-10c";
  };
  for (const b of ["1c", "2-3c", "4-6c", "7-10c"]) report(`long shot at ${b}`, scored.filter((r) => band(r) === b));
  for (const s of [...new Set(scored.map((r) => r.series))].sort()) report(s, scored.filter((r) => r.series === s));

  // The pre-declared pass rule.
  const filled = total.filledRows.slice().sort((a, b) => a.order.postedAt - b.order.postedAt);
  const half = Math.floor(filled.length / 2);
  const sum = (rs: Scored[]) => rs.reduce((s, r) => s + r.pnl, 0);
  const profit = sum(filled);
  // Peak collateral: the most dollars at risk at any time, taking each fill as held from posting to the market's close.
  const closeOf = new Map(usable.map((m) => [m.ticker, m.close]));
  const events = filled.flatMap((r) => [
    { t: r.order.postedAt, d: r.collateral },
    { t: closeOf.get(r.ticker) ?? r.order.expiresAt, d: -r.collateral },
  ]).sort((a, b) => a.t - b.t || a.d - b.d);
  let held = 0;
  let peak = 0;
  for (const e of events) peak = Math.max(peak, (held += e.d));
  const annual = peak > 0 && days > 0 ? (profit / peak) * (365 / days) : NaN;
  const checks: [string, boolean][] = [
    [`(a) at least 30 events with a fill: ${total.cm.clusters}`, total.cm.clusters >= 30],
    [`(b) profit per filled contract positive with t >= 2: ${fmt(total.cm.mean * 100)}c, t ${fmt(total.cm.mean / total.cm.se)}`, total.cm.mean > 0 && total.cm.mean / total.cm.se >= 2],
    [`(c) positive in both halves by posting time: $${fmt(sum(filled.slice(0, half)))} and $${fmt(sum(filled.slice(half)))}`, half > 0 && sum(filled.slice(0, half)) > 0 && sum(filled.slice(half)) > 0],
    [`(d) $20 a day or more: $${fmt(days ? profit / days : NaN)} a day over ${days} days`, days > 0 && profit / days >= 20],
    [`(e) 15% a year or more on peak collateral $${fmt(peak)}: ${fmt(annual * 100, 0)}%`, annual >= 0.15],
  ];
  for (const [text, ok] of checks) console.log(`${ok ? "pass" : "FAIL"}  ${text}`);
  console.log(checks.every(([, ok]) => ok) ? "RESULT: all five conditions hold. Check the fills by hand before believing it." : "RESULT: no finding under the pre-declared rule.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
