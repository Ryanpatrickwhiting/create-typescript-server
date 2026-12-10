import { readFileSync } from "node:fs";
const rows = readFileSync("C:/Users/Ryanp/Projects/research-ideas-data/esports-fav/candles.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const B = "https://api.elections.kalshi.com/trade-api/v2";
const get = async (u) => { const r = await fetch(B + u, { headers: { "User-Agent": "research-readonly/1.0" } }); await new Promise((z) => setTimeout(z, 1200)); if (!r.ok) throw new Error(r.status + " " + u); return r.json(); };
for (const t of ["KXCS2MAP-26NOV061700RUSMEI-1-RUS", rows.filter((r) => r.series === "KXDOTA2MAP").sort((a, b) => a.ticker.localeCompare(b.ticker))[137].ticker]) {
  const r = rows.find((x) => x.ticker === t);
  const m = (await get(`/markets/${t}`)).market;
  const cs = (await get(`/series/${r.series}/markets/${t}/candlesticks?start_ts=${Math.floor(Date.parse(m.open_time) / 1000)}&end_ts=${Math.floor(Date.parse(m.close_time) / 1000) + 120}&period_interval=1`)).candlesticks;
  const by = new Map(cs.map((c) => [c.end_period_ts, c]));
  let same = 0, diff = 0, missing = 0;
  for (const c of r.candles) { const f = by.get(c[0]); if (!f) { missing++; continue; } if (Number(f.yes_bid.close_dollars) === c[1] && Number(f.yes_ask.close_dollars) === c[2] && Number(f.yes_ask.high_dollars) === c[3]) same++; else diff++; }
  console.log(t, "stored result", r.result, "fresh result", m.result, "| close stored", r.closeTime, "fresh", m.close_time, "| stored candles", r.candles.length, "fresh", cs.length, "same", same, "diff", diff, "missing in fresh", missing, "| rules:", m.rules_primary.slice(0, 150), "| start stored", new Date(r.scheduledStartUtc * 1000).toISOString());
}
