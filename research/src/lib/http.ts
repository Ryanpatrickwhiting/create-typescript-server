/** Polite JSON fetcher: per-host minimum spacing between requests, retries with backoff on 429/5xx/network errors. */

const lastRequestAt = new Map<string, number>();
const DEFAULT_MIN_INTERVAL_MS: Record<string, number> = {
  "api.elections.kalshi.com": 120,
  "gamma-api.polymarket.com": 100,
  "clob.polymarket.com": 100,
  "gateway.polymarket.us": 80,
  "query1.finance.yahoo.com": 300,
  "query2.finance.yahoo.com": 300,
  "api.exchange.coinbase.com": 150,
  "fred.stlouisfed.org": 500,
  "www.predictit.org": 1000,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Serialize requests per host so spacing holds even with concurrent callers. */
const hostQueues = new Map<string, Promise<unknown>>();

async function throttle(host: string): Promise<void> {
  const prev = hostQueues.get(host) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  hostQueues.set(host, prev.then(() => mine));
  await prev;
  const gap = DEFAULT_MIN_INTERVAL_MS[host] ?? 200;
  const wait = (lastRequestAt.get(host) ?? 0) + gap - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(host, Date.now());
  release();
}

export interface FetchOpts {
  retries?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export async function fetchText(url: string, opts: FetchOpts = {}): Promise<string> {
  return (await fetchWithHeaders(url, opts)).text;
}

/** Like fetchText, but also returns the response headers (cache age, expiry) of the successful attempt. */
export async function fetchWithHeaders(url: string, opts: FetchOpts = {}): Promise<{ text: string; headers: Headers }> {
  const { retries = 5, timeoutMs = 30_000 } = opts;
  const host = new URL(url).host;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    await throttle(host);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "research-client/0.1", Accept: "application/json, text/csv, */*", ...opts.headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return { text: await res.text(), headers: res.headers };
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get("retry-after"));
        lastErr = new Error(`HTTP ${res.status} ${url}`);
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt);
        continue;
      }
      throw new Error(`HTTP ${res.status} ${url}: ${(await res.text()).slice(0, 300)}`);
    } catch (e) {
      lastErr = e;
      if (e instanceof Error && /^HTTP 4\d\d/.test(e.message) && !e.message.startsWith("HTTP 429")) throw e;
      await sleep(500 * 2 ** attempt);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function fetchJson<T = unknown>(url: string, opts: FetchOpts = {}): Promise<T> {
  return JSON.parse(await fetchText(url, opts)) as T;
}
