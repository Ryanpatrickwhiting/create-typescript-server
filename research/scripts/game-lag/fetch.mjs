// Read-only: public data for the game-lag test (rules in src/gamelag/rules.ts).
// Usage: node scripts/game-lag/fetch.mjs <data dir> [--first 2026-09-01]
// Writes <data dir>/games.json (every settled KXNFLGAME event with its markets' close times and results, from the
// live and the historical listings), <data dir>/playoff-markets.json and one whole trade tape per playoff market
// under <data dir>/tapes/ (both /markets/trades and /historical/trades, duplicates removed by trade_id).
// Requests are at least 800 ms apart with a 6 s pause on HTTP 429. Files are reused on a re-run.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const dir = args[0];
if (!dir) throw new Error("usage: fetch.mjs <data dir> [--first yyyy-mm-dd]");
const first = args.includes("--first") ? args[args.indexOf("--first") + 1] : "2026-09-01";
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

// 1. games
const gamesFile = path.join(dir, "games.json");
if (!fs.existsSync(gamesFile)) {
  const markets = new Map();
  const keep = (m) => markets.set(m.ticker, {
    ticker: m.ticker, event: m.event_ticker, team: m.yes_sub_title ?? null, result: m.result ?? "", status: m.status ?? "",
    open: m.open_time, close: m.close_time, expiry: m.expected_expiration_time ?? m.expiration_time ?? null, volume: m.volume_fp ?? m.volume ?? null,
  });
  let cursor = "", liveEvents = 0;
  for (let page = 0; page < 60; page++) {
    const j = await get(`${API}/events?series_ticker=KXNFLGAME&status=settled&with_nested_markets=true&limit=200${cursor ? `&cursor=${cursor}` : ""}`);
    for (const e of j.events ?? []) { liveEvents++; for (const m of e.markets ?? []) keep({ ...m, event_ticker: e.event_ticker }); }
    cursor = j.cursor ?? "";
    if (!cursor || !(j.events ?? []).length) break;
  }
  let historical = 0;
  try {
    cursor = "";
    for (let page = 0; page < 60; page++) {
      const j = await get(`${API}/historical/markets?series_ticker=KXNFLGAME&limit=1000${cursor ? `&cursor=${cursor}` : ""}`);
      for (const m of j.markets ?? []) { if (!markets.has(m.ticker)) { historical++; keep(m); } }
      cursor = j.cursor ?? "";
      if (!cursor || !(j.markets ?? []).length) break;
    }
  } catch (e) { failures.push(`historical game listing: ${String(e.message ?? e)}`); }
  const all = [...markets.values()].filter((m) => m.close && m.close.slice(0, 10) >= first);
  fs.writeFileSync(gamesFile, JSON.stringify({ fetched: new Date().toISOString(), first, liveEvents, fromHistorical: historical, failures, markets: all }));
  console.log("game markets kept", all.length, "| live events", liveEvents, "| added from historical listing", historical);
} else console.log("games.json cached");

// 2. playoff markets
const pmFile = path.join(dir, "playoff-markets.json");
if (!fs.existsSync(pmFile)) {
  const j = await get(`${API}/events/KXNFLPLAYOFF-27?with_nested_markets=true`);
  const ms = (j.event?.markets ?? j.markets ?? []).map((m) => ({ ticker: m.ticker, team: m.yes_sub_title, status: m.status, result: m.result ?? "", open: m.open_time, close: m.close_time, bid: m.yes_bid_dollars, ask: m.yes_ask_dollars, volume: m.volume_fp ?? m.volume, rules: m.rules_primary }));
  fs.writeFileSync(pmFile, JSON.stringify({ fetched: new Date().toISOString(), markets: ms }));
  console.log("playoff markets", ms.length);
} else console.log("playoff-markets.json cached");
const playoff = JSON.parse(fs.readFileSync(pmFile, "utf8")).markets;

// 3. tapes
const minTs = Math.floor(Date.parse(`${first}T00:00:00Z`) / 1000) - 7 * 86400;
async function tape(endpoint, ticker) {
  const out = [];
  let cursor = "";
  for (let page = 0; page < 400; page++) {
    const j = await get(`${API}/${endpoint}?ticker=${ticker}&limit=1000&min_ts=${minTs}${cursor ? `&cursor=${cursor}` : ""}`);
    for (const t of j.trades ?? []) out.push({ id: t.trade_id, ts: Date.parse(t.created_time), yes: Number(t.yes_price_dollars), count: Number(t.count_fp), taker: t.taker_side });
    cursor = j.cursor ?? "";
    if (!cursor || !(j.trades ?? []).length) break;
  }
  return out;
}
let fetched = 0;
for (const m of args.includes("--no-tapes") ? [] : playoff) {
  const file = path.join(dir, "tapes", `${m.ticker}.json`);
  if (fs.existsSync(file)) continue;
  try {
    const live = await tape("markets/trades", m.ticker);
    const hist = await tape("historical/trades", m.ticker);
    const seen = new Set();
    const trades = [...live, ...hist].filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true))).sort((a, b) => a.ts - b.ts);
    fs.writeFileSync(file, JSON.stringify({ ticker: m.ticker, minTs, live: live.length, historical: hist.length, trades }));
    fetched++;
    console.log(new Date().toISOString().slice(11, 19), m.ticker, "trades", trades.length, "(live", live.length, "historical", hist.length + ")", "requests", requests, "rate-limited", limited);
  } catch (e) { failures.push(`${m.ticker}: ${String(e.message ?? e)}`); console.log(m.ticker, "FAILED", String(e.message ?? e)); }
}
console.log(JSON.stringify({ tapesFetched: fetched, requests, limited, failures }));
