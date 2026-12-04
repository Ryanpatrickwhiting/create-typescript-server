import { setTimeout as sleep } from "node:timers/promises";

export const api = "https://api.elections.kalshi.com/trade-api/v2";

// Caller awaits each page before starting the next. Also wait after a cache miss or 429.
export async function publicGet(endpoint) {
  for (let attempt = 0; ; attempt++) {
    await sleep(650);
    const res = await fetch(api + endpoint, {
      headers: { "user-agent": "research-readonly/1.0" },
      signal: AbortSignal.timeout(30000),
    });
    if (res.status === 429) {
      await sleep(Math.max(5000 * (attempt + 1), Number(res.headers.get("retry-after") || 0) * 1000));
      if (attempt < 5) continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${endpoint}`);
    return Buffer.from(await res.arrayBuffer());
  }
}
