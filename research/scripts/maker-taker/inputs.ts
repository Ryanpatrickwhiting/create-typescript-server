import type { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { days, iso, kFile, pmFile, read, slices } from "./io.js";
import type { Quote, Side } from "../../src/makertaker/rules.js";

export interface TapePrint {
  time: number;
  ceil: number;
  ns: number;
  rawTime: string;
  id: string;
  yesPrice: number;
  size: number;
  taker: Side | null;
}

function trade(rawTime: string, id: string, yesPrice: number, size: number, taker: Side | null): TapePrint {
  const time = Date.parse(rawTime);
  const ns = Number(((/\.(\d+)/.exec(rawTime)?.[1] ?? "").padEnd(9, "0")).slice(3, 9));
  return { rawTime, id, yesPrice, size, taker, time, ceil: time + Number(ns > 0), ns };
}
type RawBook = {
  ts: number;
  yes_bids: string;
  yes_asks: string;
};

function book(row: RawBook): Quote {
  const bids = JSON.parse(row.yes_bids) as [
    number,
    number
  ][], asks = JSON.parse(row.yes_asks) as [
    number,
    number
  ][];
  return { time: row.ts,
    YES: bids.map(([price, size]) => ({ price, size })).filter(l => l.size > 0).sort((a, b) => b.price - a.price),
    NO: asks.map(([ask, size]) => ({ price: Math.round((1 - ask) * 1e8) / 1e8, size })).filter(l => l.size > 0).sort((a, b) => b.price - a.price) };
}
const projection = "SELECT ts,yes_bids,yes_asks FROM book_snapshots WHERE venue=? AND market_id=?";

export function books(db: DatabaseSync, venue: string, id: string, first: number, last: number) {
  const rows = db.prepare(projection + " AND ts BETWEEN ? AND ? ORDER BY ts");
  return Array.from(rows.iterate(venue, id, first, last), row => book(row as RawBook));
}

export function nextBook(db: DatabaseSync, venue: string, id: string, first: number, asOf: number) {
  const row = db.prepare(projection + " AND ts BETWEEN ? AND ? ORDER BY ts LIMIT 1").get(venue, id, first, asOf);
  return row ? book(row as RawBook) : undefined;
}

export interface Missing {
  source: string;
  lo: number;
  hi: number;
  reason: string;
}
type KRaw = {
  trade_id: string;
  created_time: string;
  yes_price_dollars: string;
  count_fp: string;
  taker_side: "yes" | "no";
  is_block_trade?: boolean;
};
const byTime = (a: TapePrint, b: TapePrint) => a.time - b.time || a.ns - b.ns;

export function kTape(dir: string, ticker: string, first: number, last: number) {
  const trades: TapePrint[] = [], missing: Missing[] = [], ids = new Set<string>();
  let blocks = 0;
  for (const { lo, hi } of slices(first, last)) {
    const path = kFile(dir, ticker, lo, hi);
    if (!existsSync(path)) {
      missing.push({ source: path, lo, hi, reason: "uncached" });
      continue;
    }
    const raw = read<{
      trades: KRaw[];
    }>(path);
    for (const t of raw.trades) {
      if (ids.has(t.trade_id))
        continue;
      ids.add(t.trade_id);
      if (t.is_block_trade) {
        blocks++;
        continue;
      }
      const print = trade(t.created_time, t.trade_id, +t.yes_price_dollars, +t.count_fp, t.taker_side === "yes" ? "YES" : "NO");
      if (print.time >= first && print.ceil <= last)
        trades.push(print);
    }
  }
  return { trades: trades.sort(byTime), missing, blocks };
}

export function usTapes(dir: string, first: number, last: number, symbols: string[]) {
  const markets = new Map(symbols.map(s => [s, { trades: [] as TapePrint[], missing: [] as Missing[] }] as const));
  for (const d of days(first + 7200000, last + 7200000)) {
    const date = iso(d).slice(0, 10).replaceAll("-", "");
    const path = pmFile(dir, date), lo = Math.max(first, d - 7200000), hi = Math.min(last, d - 7200000 + 86400000 - 1);
    const raw = existsSync(path) ? read<{
      symbols: string[];
      rows: string[];
    }>(path) : null;
    for (const [symbol, m] of markets) {
      if (!raw?.symbols.includes(symbol))
        m.missing.push({ source: path, lo, hi, reason: "uncached" });
    }
    if (!raw)
      continue;
    // CSVs have neither exchange trade IDs nor aggressors. Preserve identical executions as published.
    for (const [index, line] of raw.rows.entries()) {
      const [time, symbol, price, quantity] = line.split(",");
      const p = trade(time, `${date}#${index + 1}`, +price, +quantity, null);
      if (p.time >= first && p.ceil <= last)
        markets.get(symbol)?.trades.push(p);
    }
  }
  for (const m of markets.values())
    m.trades.sort(byTime);
  return markets;
}
