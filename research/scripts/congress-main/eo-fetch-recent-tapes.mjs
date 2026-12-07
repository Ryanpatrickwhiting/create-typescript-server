// Read-only: list KXEOWEEK settled markets with volume, result, and trade tape summary.
import fs from "node:fs";
const BASE = "https://api.elections.kalshi.com/trade-api/v2";
const UA = { "User-Agent": "research-readonly/1.0" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.status === 429) { await sleep(6000); continue; }
    if (!r.ok) throw new Error(r.status + " " + url);
    await sleep(650);
    return r.json();
  }
  throw new Error("429 x5 " + url);
}
const out = process.argv[2];
const ev = await get(`${BASE}/events?series_ticker=KXEOWEEK&status=settled&with_nested_markets=true&limit=200`);
const rows = [];
for (const e of ev.events) {
  for (const m of e.markets ?? []) {
    rows.push({ event: e.event_ticker, title: e.title, ticker: m.ticker, floor: m.floor_strike, result: m.result,
      open: m.open_time, close: m.close_time, volume: m.volume ?? m.volume_fp ?? null, keys: undefined });
  }
}
if (ev.events[0]?.markets?.[0]) console.log("market keys:", Object.keys(ev.events[0].markets[0]).join(","));
for (const r of rows) {
  const trades = [];
  let cursor = "";
  do {
    const j = await get(`${BASE}/markets/trades?ticker=${r.ticker}&limit=1000${cursor ? "&cursor=" + cursor : ""}`);
    trades.push(...(j.trades ?? []));
    cursor = j.cursor ?? "";
  } while (cursor);
  r.trades = trades.map((t) => ({ ts: t.created_time, yes: Number(t.yes_price_dollars ?? t.yes_price / 100), n: Number(t.count_fp ?? t.count), side: t.taker_side }));
  r.trades.sort((a, b) => a.ts.localeCompare(b.ts));
  const n = r.trades.reduce((a, t) => a + t.n, 0);
  console.log(r.ticker, "result", r.result, "trades", r.trades.length, "contracts", n, "first", r.trades[0]?.ts, "last", r.trades.at(-1)?.ts);
}
fs.writeFileSync(out, JSON.stringify(rows));
