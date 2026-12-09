import { appendFileSync, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
export const ROOT = "C:/Users/Ryanp/Projects/research-ideas-data/sports-maker";
export const K = "https://api.elections.kalshi.com/trade-api/v2";
export const U = "https://gateway.polymarket.us";
export const EX = "https://www.polymarketexchange.com";
export const iso = (ms: number) => new Date(ms).toISOString();

export function bytes(dir: string): number {
  if (!existsSync(dir))
    return 0;
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, e) => {
    const p = path.join(dir, e.name);
    return sum + (e.isDirectory() ? bytes(p) : statSync(p).size);
  }, 0);
}

export class Stop extends Error {
}

export class HttpFailure extends Error {
  constructor(readonly status: number, url: string) { super(`HTTP ${status} ${url}`); }
}
/** All commands sharing a ledger run sequentially. Count attempts before sending, including failed requests. */

export class PublicData {
  private last = new Map<string, number>();
  private strikes = new Map<string, number>();
  private readonly queues = new Map<string, Promise<void>>();
  private stopped = false;
  private pausedUntil = 0;
  private consecutive429 = 0;
  private count: number;
  constructor(readonly ledger: string) {
    const rows = existsSync(ledger) ? readFileSync(ledger, "utf8").trim().split("\n").filter(Boolean) : [];
    this.count = rows.length;
    for (const row of rows) {
      const [t, venue] = row.split(" ");
      this.last.set(venue, +t);
    }
  }
  get remaining() { return Math.max(0, 2500 - this.count); }
  stop() { this.stopped = true; }
  async get<T>(url: string, read: (r: Response) => Promise<T>) {
    const dest = new URL(url);
    const allowed = [K, U, EX, "https://assets.kalshi.com/contract_terms", "https://docs.polymarket.us"];
    if (!allowed.some(base => url.startsWith(base + "/")) || dest.username || dest.password)
      throw Error("Unknown public source");
    const venue = [new URL(K).hostname, "assets.kalshi.com"].includes(dest.hostname) ? "kalshi" : "pmus";
    const prior = this.queues.get(venue);
    let release!: () => void;
    this.queues.set(venue, new Promise<void>(resolve => { release = resolve; }));
    await prior;
    try {
      for (;;) {
        if (this.count >= 2500 || this.stopped)
          throw new Stop("Public request budget or 429 limit reached");
        for (;;) {
          const wait = Math.max(this.pausedUntil, (this.last.get(venue) ?? 0) + 1000) - Date.now();
          if (wait <= 0)
            break;
          await sleep(wait);
        }
        if (this.count >= 2500 || this.stopped)
          throw new Stop("Public request budget or 429 limit reached");
        this.count++;
        appendFileSync(this.ledger, `${Date.now()} ${venue}\n`);
        const t0 = Date.now();
        this.last.set(venue, t0);
        const abort = new AbortController();
        const r = await fetch(url, { method: "GET", redirect: "manual", headers: { "User-Agent": "research-readonly/1.0" },
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(120000)]) });
        if (r.status === 429) {
          await r.body?.cancel();
          this.strikes.set(venue, (this.strikes.get(venue) ?? 0) + 1);
          this.pausedUntil = Date.now() + 6000;
          if (++this.consecutive429 >= 3 || this.strikes.get(venue)! >= 3)
            this.stopped = true;
          await sleep(6000);
          continue;
        }
        this.strikes.set(venue, 0);
        this.consecutive429 = 0;
        if (!r.ok) {
          await r.body?.cancel();
          throw new HttpFailure(r.status, url);
        }
        let body: T;
        try {
          body = await read(r);
        }
        catch (e) {
          abort.abort();
          throw e;
        }
        return { body, headers: r.headers, t0, t1: Date.now() };
      }
    }
    finally {
      release();
    }
  }
  json<T>(url: string) { return this.get<T>(url, async (r) => await r.json() as T); }
}
