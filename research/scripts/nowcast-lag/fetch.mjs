// Read-only: public data for the nowcast tests (rules in src/nowcast/rules.ts).
// Usage: node scripts/nowcast-lag/fetch.mjs <data dir> [--no-tapes]
// Writes <data dir>/nowcast_month.json (the Cleveland Fed's chart file, if not already there), <data dir>/markets.json
// (every market of Kalshi's CPI series from the live and the historical listings) and one whole trade tape per
// settled "greater" strike under <data dir>/tapes/ (duplicates removed by trade_id). A market that closed before the
// historical cutoff is asked of /historical/trades only; later ones of both endpoints.
// Kalshi requests are at least 800 ms apart with a 6 s pause on HTTP 429. Files are reused on a re-run.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const dir = args[0];
if (!dir) throw new Error("usage: fetch.mjs <data dir> [--no-tapes]");
const API = "https://api.elections.kalshi.com/trade-api/v2";
const UA = { "user-agent": "research-readonly/1.0", accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastReq = 0, requests = 0, limited = 0;
async function get(url) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const wait = lastReq + 800 - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    requests++;
    let r;
    try { r = await fetch(url, { headers: UA }); } catch { await sleep(5000); continue; }
    if (r.status === 429) { limited++; await sleep(6000); continue; }
    if (r.status >= 500) { await sleep(5000); continue; }
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }
  throw new Error(`${url}: gave up`);
}
fs.mkdirSync(path.join(dir, "tapes"), { recursive: true });
const failures = [];

const nowcastFile = path.join(dir, "nowcast_month.json");
if (!fs.existsSync(nowcastFile)) {
  const r = await fetch("https://www.clevelandfed.org/-/media/files/webcharts/inflationnowcasting/nowcast_month.json", { headers: { "user-agent": "research-readonly/1.0" } });
  if (!r.ok) throw new Error(`nowcast file: HTTP ${r.status}`);
  fs.writeFileSync(nowcastFile, Buffer.from(await r.arrayBuffer()));
  console.log("nowcast file downloaded");
}

const marketsFile = path.join(dir, "markets.json");
if (!fs.existsSync(marketsFile)) {
  const markets = new Map();
  const keep = (m, source) => markets.set(m.ticker, {
    ticker: m.ticker, event: m.event_ticker, strikeType: m.strike_type ?? null, floor: m.floor_strike ?? null, cap: m.cap_strike ?? null,
    sub: m.yes_sub_title ?? null, status: m.status ?? "", result: m.result ?? "", value: m.expiration_value ?? null,
    open: m.open_time, close: m.close_time, volume: m.volume_fp ?? m.volume ?? null, rules: m.rules_primary ?? null, source,
  });
  for (const series of ["KXCPI", "CPI"]) {
    let cursor = "";
    for (let page = 0; page < 40; page++) {
      const j = await get(`${API}/events?series_ticker=${series}&with_nested_markets=true&limit=200${cursor ? `&cursor=${cursor}` : ""}`);
      for (const e of j.events ?? []) for (const m of e.markets ?? []) keep({ ...m, event_ticker: e.event_ticker }, "live");
      cursor = j.cursor ?? "";
      if (!cursor || !(j.events ?? []).length) break;
    }
    try {
      cursor = "";
      for (let page = 0; page < 40; page++) {
        const j = await get(`${API}/historical/markets?series_ticker=${series}&limit=1000${cursor ? `&cursor=${cursor}` : ""}`);
        for (const m of j.markets ?? []) if (!markets.has(m.ticker)) keep(m, "historical");
        cursor = j.cursor ?? "";
        if (!cursor || !(j.markets ?? []).length) break;
      }
    } catch (e) { failures.push(`historical listing ${series}: ${String(e.message ?? e)}`); }
  }
  const cutoff = await get(`${API}/historical/cutoff`);
  fs.writeFileSync(marketsFile, JSON.stringify({ fetched: new Date().toISOString(), cutoff, failures, markets: [...markets.values()] }));
  console.log("markets", markets.size);
} else console.log("markets.json cached");
const listing = JSON.parse(fs.readFileSync(marketsFile, "utf8"));
const cutoffMs = Date.parse(listing.cutoff?.trades_created_ts ?? "2026-10-08T00:00:00Z");

async function tape(endpoint, ticker) {
  const out = [];
  let cursor = "";
  for (let page = 0; page < 400; page++) {
    const j = await get(`${API}/${endpoint}?ticker=${ticker}&limit=1000${cursor ? `&cursor=${cursor}` : ""}`);
    for (const t of j.trades ?? []) {
      const yes = t.yes_price_dollars !== undefined ? Number(t.yes_price_dollars) : Number(t.yes_price) / 100;
      const count = t.count_fp !== undefined ? Number(t.count_fp) : Number(t.count);
      out.push({ id: t.trade_id, ts: Date.parse(t.created_time), yes, count, taker: t.taker_side });
    }
    cursor = j.cursor ?? "";
    if (!cursor || !(j.trades ?? []).length) break;
  }
  return out;
}
// Older markets carry no strike fields; their sub-title ("Above 1.3%") names the same kind of strike.
const wanted = listing.markets.filter((m) => (m.strikeType === "greater" || (m.strikeType === null && /^Above -?\d+(\.\d+)?%$/.test(m.sub ?? ""))) && (m.result === "yes" || m.result === "no"));
console.log("settled greater-than strikes", wanted.length, "| historical cutoff", new Date(cutoffMs).toISOString());
let fetched = 0, done = 0;
for (const m of args.includes("--no-tapes") ? [] : wanted) {
  done++;
  const file = path.join(dir, "tapes", `${m.ticker}.json`);
  if (fs.existsSync(file)) continue;
  try {
    const old = Date.parse(m.close) < cutoffMs;
    const live = old ? [] : await tape("markets/trades", m.ticker);
    const hist = await tape("historical/trades", m.ticker);
    const seen = new Set();
    const trades = [...live, ...hist].filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true))).sort((a, b) => a.ts - b.ts);
    fs.writeFileSync(file, JSON.stringify({ ticker: m.ticker, live: old ? null : live.length, historical: hist.length, trades }));
    fetched++;
  } catch (e) { failures.push(`${m.ticker}: ${String(e.message ?? e)}`); console.log(m.ticker, "FAILED", String(e.message ?? e)); }
  if (done % 50 === 0) console.log(new Date().toISOString().slice(11, 19), `tapes ${done}/${wanted.length}, requests ${requests}, rate-limited ${limited}, failed ${failures.length}`);
}
console.log(JSON.stringify({ tapesFetched: fetched, requests, limited, failures }));
