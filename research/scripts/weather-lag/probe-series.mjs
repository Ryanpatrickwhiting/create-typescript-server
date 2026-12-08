// Read-only: list Kalshi's daily high-temperature series and save each one's own rules text.
// Usage: node scripts/weather-lag/probe-series.mjs <out dir>
// Only metadata (series, events, market rules). No trade tape is requested here.
import fs from "node:fs";
import path from "node:path";

const out = process.argv[2];
if (!out) throw new Error("usage: probe-series.mjs <out dir>");
fs.mkdirSync(out, { recursive: true });
const API = "https://api.elections.kalshi.com/trade-api/v2";
const UA = { "user-agent": "research-readonly/1.0", accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function get(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = last + 700 - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const r = await fetch(url, { headers: UA });
    if (r.status === 429) { await sleep(6000); continue; }
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }
  throw new Error(`${url}: still rate-limited`);
}

const all = await get(`${API}/series?category=${encodeURIComponent("Climate and Weather")}`);
const series = (all.series ?? []).filter((s) => /^KXHIGH/.test(s.ticker) || /^HIGH/.test(s.ticker));
console.log("climate series", (all.series ?? []).length, "| high-temperature series", series.length);
const rows = [];
for (const s of series.sort((a, b) => a.ticker.localeCompare(b.ticker))) {
  const row = { ticker: s.ticker, title: s.title, frequency: s.frequency, sources: s.settlement_sources, contract_url: s.contract_url };
  try {
    const ev = await get(`${API}/events?series_ticker=${s.ticker}&status=open&with_nested_markets=true&limit=3`);
    const e = (ev.events ?? [])[0];
    if (e) {
      row.event = e.event_ticker;
      row.eventTitle = e.title;
      row.strikeDate = e.strike_date;
      row.markets = (e.markets ?? []).map((m) => ({
        ticker: m.ticker, strike_type: m.strike_type, floor: m.floor_strike, cap: m.cap_strike, sub: m.yes_sub_title ?? m.subtitle,
        open: m.open_time, close: m.close_time, expiration: m.expected_expiration_time ?? m.expiration_time,
      }));
      const m0 = (e.markets ?? [])[0];
      if (m0) { row.rules_primary = m0.rules_primary; row.rules_secondary = m0.rules_secondary; }
    } else row.event = null;
  } catch (err) { row.error = String(err.message ?? err); }
  rows.push(row);
  console.log(row.ticker, "|", row.title, "|", row.event ?? "no open event", "|", (row.rules_primary ?? "").slice(0, 200));
}
fs.writeFileSync(path.join(out, "series.json"), JSON.stringify(rows, null, 1));
