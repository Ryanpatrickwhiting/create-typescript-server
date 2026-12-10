// Test K3 hedge prices: Yahoo's public chart data, hourly bars. Read-only, no key.
//   node scripts/kalshi-perps/fetch-hedge.mjs <out dir> <first day> <last day> <symbol> [symbol...]
// Writes <out dir>/hedge-<symbol>.json with the raw reply.
import { writeFileSync, mkdirSync } from "node:fs";
const [out, first, last, ...symbols] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const p1 = Date.parse(first + "T00:00:00Z") / 1000;
const p2 = Date.parse(last + "T23:59:59Z") / 1000;
for (const sym of symbols) {
  await sleep(1300);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1h&period1=${p1}&period2=${p2}&includePrePost=true`;
  const r = await fetch(url, { headers: { "User-Agent": "research-readonly/1.0", Accept: "application/json" } });
  const text = await r.text();
  if (!r.ok) { console.log(sym, "HTTP", r.status, text.slice(0, 160)); continue; }
  const j = JSON.parse(text);
  const res = j.chart?.result?.[0];
  const ts = res?.timestamp ?? [];
  writeFileSync(`${out}/hedge-${sym.replace(/[^A-Za-z0-9.]/g, "_")}.json`, JSON.stringify({ fetchedAt: new Date().toISOString(), url, reply: j }));
  const iso = (t) => new Date(t * 1000).toISOString().slice(0, 16);
  console.log(sym, "bars", ts.length, ts.length ? `${iso(ts[0])} to ${iso(ts.at(-1))}` : "", "| name:", res?.meta?.shortName ?? res?.meta?.symbol, "| exchange:", res?.meta?.exchangeName, "| gmtoffset:", res?.meta?.gmtoffset);
}
