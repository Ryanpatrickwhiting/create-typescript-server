// Read-only: settled events and markets (strikes, results, settled values) for the sample's series and dates.
// Usage: node scripts/weather-lag/fetch-events.mjs <data dir> <first date> <last date>
// Reads <data dir>/series.json (written by probe-series.mjs) and writes <data dir>/events.json.
import fs from "node:fs";
import path from "node:path";

const [dir, first, last] = process.argv.slice(2);
if (!dir || !first || !last) throw new Error("usage: fetch-events.mjs <data dir> <first date> <last date>");
const API = "https://api.elections.kalshi.com/trade-api/v2";
const UA = { "user-agent": "research-readonly/1.0", accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastReq = 0, requests = 0, limited = 0;
async function get(url) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = lastReq + 700 - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    requests++;
    const r = await fetch(url, { headers: UA });
    if (r.status === 429) { limited++; await sleep(6000); continue; }
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }
  throw new Error(`${url}: still rate-limited`);
}
const MONTHS = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12" };
function dateOf(eventTicker) {
  const m = eventTicker.match(/-(\d{2})([A-Z]{3})(\d{2})$/);
  return m && MONTHS[m[2]] ? `20${m[1]}-${MONTHS[m[2]]}-${m[3]}` : null;
}

const series = JSON.parse(fs.readFileSync(path.join(dir, "series.json"), "utf8")).filter((s) => s.event && /\(CLI[A-Z]{3}\)/.test(s.rules_primary ?? ""));
console.log("series in the sample:", series.length, series.map((s) => s.ticker).join(" "));
const minClose = Math.floor(Date.parse(`${first}T00:00:00Z`) / 1000) - 86_400;
const out = [];
const failures = [];
for (const s of series) {
  try {
    let cursor = "", pages = 0, kept = 0;
    do {
      const j = await get(`${API}/events?series_ticker=${s.ticker}&status=settled&with_nested_markets=true&limit=200&min_close_ts=${minClose}${cursor ? `&cursor=${cursor}` : ""}`);
      pages++;
      for (const e of j.events ?? []) {
        const date = dateOf(e.event_ticker);
        if (!date || date < first || date > last) continue;
        kept++;
        out.push({
          series: s.ticker, event: e.event_ticker, date, title: e.title,
          markets: (e.markets ?? []).map((m) => ({
            ticker: m.ticker, strikeType: m.strike_type, floor: m.floor_strike, cap: m.cap_strike, sub: m.yes_sub_title ?? m.subtitle,
            result: m.result, value: m.expiration_value, status: m.status, open: m.open_time, close: m.close_time,
            volume: m.volume_fp ?? m.volume, rules: m.rules_primary,
          })),
        });
      }
      cursor = j.cursor ?? "";
      if (pages > 30) throw new Error("too many pages");
    } while (cursor);
    console.log(s.ticker, "pages", pages, "events kept", kept);
  } catch (err) {
    failures.push({ series: s.ticker, error: String(err.message ?? err) });
    console.log(s.ticker, "FAILED", String(err.message ?? err));
  }
}
out.sort((a, b) => (a.date + a.series).localeCompare(b.date + b.series));
fs.writeFileSync(path.join(dir, "events.json"), JSON.stringify({ fetched: new Date().toISOString(), first, last, failures, events: out }));
console.log("events", out.length, "markets", out.reduce((n, e) => n + e.markets.length, 0), "requests", requests, "rate-limited", limited, "failures", failures.length);
