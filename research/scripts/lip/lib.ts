// Shared helpers for the liquidity-rewards test (Test L). Public Kalshi endpoints only, read-only, paced.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

export const BASE = "https://api.elections.kalshi.com/trade-api/v2";
const PACE_MS = 1000;
let last = 0;
export let requests = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function get<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const wait = last + PACE_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    requests++;
    try {
      const res = await fetch(`${BASE}${path}`, { headers: { "user-agent": "research-readonly/1.0" }, signal: AbortSignal.timeout(30_000) });
      if (res.status === 429) {
        await sleep(6000);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${path}`);
      return (await res.json()) as T;
    } catch (e) {
      if (attempt >= 3) throw e;
      await sleep(3000);
    }
  }
}

export interface Program {
  id: string;
  market_ticker: string;
  event_ticker: string;
  series_ticker: string;
  incentive_type: string;
  incentive_description: string;
  period_reward: number;
  start_date: string;
  end_date: string;
  paid_out: boolean;
  target_size_fp: string;
  discount_factor_bps: number;
}

/** Pages through /incentive_programs for one status; `stop` ends the walk early. */
export async function listPrograms(status: string, maxPages = 400, stop?: (page: Program[]) => boolean): Promise<Program[]> {
  const all: Program[] = [];
  let cursor = "";
  for (let page = 0; page < maxPages; page++) {
    const j = await get<{ incentive_programs?: Program[]; next_cursor?: string }>(`/incentive_programs?status=${status}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    const rows = j.incentive_programs ?? [];
    all.push(...rows);
    cursor = j.next_cursor ?? "";
    if (!cursor || rows.length === 0 || stop?.(rows)) break;
  }
  return all;
}

export interface Market {
  ticker: string;
  event_ticker: string;
  status: string;
  result: string;
  close_time: string;
  yes_bid_dollars: string;
  yes_ask_dollars: string;
  last_price_dollars: string;
  volume_fp: string;
  volume_24h_fp: string;
  open_interest_fp: string;
  price_level_structure: string;
  title: string;
}

/** Market details in batches (comma-separated tickers). */
export async function getMarkets(tickers: string[], batch = 80): Promise<Map<string, Market>> {
  const out = new Map<string, Market>();
  for (let i = 0; i < tickers.length; i += batch) {
    const part = tickers.slice(i, i + batch);
    const j = await get<{ markets?: Market[] }>(`/markets?limit=1000&tickers=${part.map(encodeURIComponent).join(",")}`);
    for (const m of j.markets ?? []) out.set(m.ticker, m);
  }
  return out;
}

export const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
export const writeJson = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value));
export const ensureDir = (dir: string) => {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
};
export const quantile = (xs: number[], q: number) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))];
};
