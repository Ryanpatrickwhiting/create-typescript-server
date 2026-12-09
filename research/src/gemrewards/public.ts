import { setTimeout as sleep } from "node:timers/promises";

export const minute = 60_000;
export const day = 86_400_000;
export const prefix = "/v1/prediction-markets/";
export const iso = (t: number) => new Date(t).toISOString();
export const enc = encodeURIComponent;
export class JobStop extends Error { }
export interface ResponseBody<T> { body: T; t0: number; t1: number; date: string | null }

/** One outstanding public GET, including retries. Never follow redirects to another endpoint. */
export class PublicReader {
  requests = 0;
  private last = -Infinity;
  private limited = 0;
  private busy = false;
  constructor(private check: () => void = () => { }) { }

  async get<T>(route: string): Promise<ResponseBody<T>> {
    if (this.busy) throw new Error("concurrent Gemini request");
    if (!/^\/v1\/(book\/|trades\/|symbols\/details\/|prediction-markets\/(events[/?]|maker-rebate\/rates$|liquidity-rewards\/(events[?]|config$)))/.test(route)) throw new Error("unsupported public resource");
    this.busy = true;
    try {
      for (; ;) {
        await sleep(Math.max(0, Math.ceil(this.last + 1201 - performance.now())));
        this.check();
        this.last = performance.now();
        const t0 = Date.now();
        this.requests++;
        const res = await fetch("https://api.gemini.com" + route, { headers: { "user-agent": "research-readonly/1.0" }, redirect: "error", signal: AbortSignal.timeout(15_000) });
        if (res.status === 429) {
          await res.body?.cancel();
          this.limited++;
          await sleep(10_000);
          if (this.limited >= 3) throw new JobStop("three consecutive HTTP 429s");
          continue;
        }
        this.limited = 0;
        if (!res.ok) { await res.body?.cancel(); throw new Error(`HTTP ${res.status} ${route}`); }
        const body = await res.json() as T;
        return { body, t0, t1: Date.now(), date: res.headers.get("date") };
      }
    } finally { this.busy = false; }
  }
}

export interface Config { enabled: boolean; max_spread_cents: number; min_size_threshold: string; min_spread_floor: string; spread_penalty_exponent: string; min_payout_threshold_usd: string }
export interface Rate { category?: string; effective_from: string; effective_to?: string; rebate_multiplier_bps: number }
export interface RewardEvent {
  event_ticker: string; category: string; daily_pool_usd: string; qualifying_maker_count: number; pool_event_count: number;
  pool_source: string; pool_id?: number; event_override_id?: number; pool_category_name?: string; ends_at?: string;
  series_ticker?: string; recurring_duration_unit?: string; recurring_duration_value?: number;
}
export const poolId = (e: RewardEvent) => e.event_override_id != null ? "override:" + e.event_override_id : e.pool_id != null ? "pool:" + e.pool_id : null;
export interface Contract {
  instrumentSymbol: string; status: string; marketState?: string; resolutionSide?: string; createdAt?: string;
  effectiveDate?: string; expiryDate?: string; resolvedAt?: string;
}
export interface Detail { ticker: string; category: string; series?: string; startTime?: string; expiryDate?: string; contracts: Contract[] }
export async function detail(api: PublicReader, event: string): Promise<Detail & { t: number }> {
  const { body: e, t1 } = await api.get<Detail>(prefix + "events/" + enc(event));
  if (e.ticker !== event || !Array.isArray(e.contracts) || e.contracts.some(c => !c.instrumentSymbol)) throw new Error("incomplete contract list " + event);
  const contracts = e.contracts.map(({ instrumentSymbol, status, marketState, resolutionSide, createdAt, effectiveDate, expiryDate, resolvedAt }) =>
    ({ instrumentSymbol, status, marketState, resolutionSide, createdAt, effectiveDate, expiryDate, resolvedAt }));
  return { t: t1, ticker: e.ticker, category: e.category, series: e.series, startTime: e.startTime, expiryDate: e.expiryDate, contracts };
}
export type Catalog = Record<string, Awaited<ReturnType<typeof detail>>>;
export interface Universe {
  k: "universe"; t: number; listTime: number; scoreDate: string | null; events: RewardEvent[]; catalog: Catalog; config: Config; rates: Rate[];
}
export type Level = [price: number, size: number];
export interface Book {
  bids: Level[]; asks: Level[]; nextBid: number | null; nextAsk: number | null;
}
export interface Mode { status: string; t: number }
export const canTrade = (m?: Mode | null) => m?.status === "open" || m?.status === "limit_only";
export interface Snap extends Book { k: "book"; symbol: string; event: string; sweep: number; t0: number; t1: number; levelTimestamp: string | null; httpDate: string | null; mode?: Mode | null }
export async function fetchBook(api: PublicReader, symbol: string) {
  type Entry = { price: string; amount: string; timestamp?: string };
  const r = await api.get<{ bids: Entry[]; asks: Entry[] }>(`/v1/book/${enc(symbol)}?limit_bids=16&limit_asks=16`);
  function side(rows: Entry[], direction: number): Level[] {
    if (!Array.isArray(rows)) throw new Error("missing book side");
    const levels = rows.map(({ price, amount }): Level => [Number(price), Number(amount)]);
    if (levels.some(([p, q]) => !(p >= 0 && p <= 1 && q > 0 && Number.isFinite(q)))) throw new Error("invalid book level");
    return levels.sort((a, b) => direction * (a[0] - b[0]));
  }
  const bids = side(r.body.bids, -1), asks = side(r.body.asks, 1);
  return {
    bids: bids.slice(0, 15), asks: asks.slice(0, 15), nextBid: bids[15]?.[0] ?? null, nextAsk: asks[15]?.[0] ?? null,
    t0: r.t0, t1: r.t1, levelTimestamp: (r.body.bids[0] ?? r.body.asks[0])?.timestamp ?? null, httpDate: r.date
  };
}
export async function listRewards(api: PublicReader) {
  const events = new Map<string, RewardEvent>();
  let scoreDate: string | null = null;
  let total: number | undefined;
  for (let offset = 0; ;) {
    const r = await api.get<{ events: RewardEvent[]; pagination: { total: number; offset: number }; last_score_date: string | null }>(
      prefix + "liquidity-rewards/events?limit=100&sort=daily_pool_desc&offset=" + offset);
    if (offset && scoreDate !== r.body.last_score_date) throw new Error("score date changed during pagination");
    scoreDate = r.body.last_score_date;
    if (r.body.pagination.offset !== offset || !Number.isInteger(r.body.pagination.total)) throw new Error("invalid rewards pagination");
    total ??= r.body.pagination.total;
    if (total !== r.body.pagination.total || offset + r.body.events.length > total) throw new Error("rewards list changed during pagination");
    for (const e of r.body.events) {
      if (!e.event_ticker || events.has(e.event_ticker)) throw new Error("inconsistent rewards pages");
      events.set(e.event_ticker, e);
    }
    offset += r.body.events.length;
    if (offset >= r.body.pagination.total) return { events: [...events.values()].filter(e => Number(e.daily_pool_usd) > 0), scoreDate, listTime: r.t1 };
    if (!r.body.events.length) throw new Error("incomplete rewards pagination");
  }
}
export function ranked(u: Universe) {
  return u.events.flatMap(e => (u.catalog[e.event_ticker]?.contracts ?? []).map(c => ({ symbol: c.instrumentSymbol, event: e.event_ticker, dollars: Number(e.daily_pool_usd), reward: e, contract: c })))
    .sort((a, b) => b.dollars - a.dollars || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
}
