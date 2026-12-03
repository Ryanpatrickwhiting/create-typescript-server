// Download every open event with its markets from the three venues' PUBLIC, unauthenticated list endpoints.
// Read-only: GET requests only, no keys, no orders.
//
//   node scripts/universe.mjs [--out data/universe] [--venues kalshi,pmus,pm]
//
// Output (not committed; data/ is ignored): <out>/kalshi.jsonl, <out>/pmus.jsonl, <out>/pm.jsonl, one event per line,
// plus <out>/meta.json with fetch times and counts. Top-of-book fields are the venue's own snapshot at fetch time;
// anything found from them must be re-checked against live order books before it is believed.
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const out = arg("out", "data/universe");
const venues = arg("venues", "kalshi,pmus,pm").split(",");
mkdirSync(out, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tries = 5) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "research-readonly/1.0" }, signal: AbortSignal.timeout(60_000) });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status} ${url}`), { fatal: true });
      return await r.json();
    } catch (e) {
      if (e.fatal || i >= tries) throw e;
      await sleep(1500 * (i + 1));
    }
  }
}

const meta = { startedAt: new Date().toISOString() };

async function kalshi() {
  const w = createWriteStream(join(out, "kalshi.jsonl"));
  let cursor = "", events = 0, markets = 0;
  const KEEP = ["ticker", "title", "yes_sub_title", "no_sub_title", "status", "market_type", "close_time", "expected_expiration_time", "latest_expiration_time",
    "can_close_early", "yes_bid_dollars", "yes_ask_dollars", "no_bid_dollars", "no_ask_dollars", "yes_bid_size_fp", "yes_ask_size_fp", "last_price_dollars",
    "volume_fp", "volume_24h_fp", "open_interest_fp", "strike_type", "floor_strike", "cap_strike", "custom_strike", "functional_strike", "rules_primary",
    "rules_secondary", "result", "fractional_trading_enabled", "price_level_structure", "mve_collection_ticker"];
  do {
    const r = await get(`https://api.elections.kalshi.com/trade-api/v2/events?status=open&with_nested_markets=true&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    for (const e of r.events ?? []) {
      const ms = (e.markets ?? []).map((m) => Object.fromEntries(KEEP.filter((k) => m[k] !== undefined && m[k] !== "").map((k) => [k, m[k]])));
      w.write(JSON.stringify({ fetchedAt: Date.now(), event_ticker: e.event_ticker, series_ticker: e.series_ticker, title: e.title, sub_title: e.sub_title,
        category: e.category, mutually_exclusive: e.mutually_exclusive, strike_date: e.strike_date, strike_period: e.strike_period, markets: ms }) + "\n");
      events++; markets += ms.length;
    }
    cursor = r.cursor ?? "";
    if (events % 2000 < 200) process.stderr.write(`kalshi ${events} events ${markets} markets\n`);
    await sleep(120);
  } while (cursor);
  await new Promise((r) => w.end(r));
  meta.kalshi = { events, markets, finishedAt: new Date().toISOString() };
}

async function pmus() {
  const w = createWriteStream(join(out, "pmus.jsonl"));
  let offset = 0, events = 0, markets = 0;
  const seen = new Set();
  for (;;) {
    const r = await get(`https://gateway.polymarket.us/v1/events?limit=100&offset=${offset}&active=true&closed=false`);
    const page = r.events ?? [];
    let fresh = 0;
    for (const e of page) {
      if (seen.has(e.id)) continue;
      seen.add(e.id); fresh++;
      delete e.chatChannel; delete e.image;
      for (const m of e.markets ?? []) { delete m.image; delete m.icon; }
      w.write(JSON.stringify({ fetchedAt: Date.now(), ...e }) + "\n");
      events++; markets += (e.markets ?? []).length;
    }
    process.stderr.write(`pmus offset ${offset}: ${page.length} events (${fresh} new)\n`);
    if (page.length < 100 || fresh === 0) break;
    offset += 100;
    await sleep(150);
  }
  await new Promise((r) => w.end(r));
  meta.pmus = { events, markets, finishedAt: new Date().toISOString() };
}

async function pm() {
  const w = createWriteStream(join(out, "pm.jsonl"));
  let offset = 0, events = 0, markets = 0;
  const KEEP = ["id", "question", "slug", "conditionId", "groupItemTitle", "groupItemThreshold", "endDate", "active", "closed", "acceptingOrders", "enableOrderBook",
    "bestBid", "bestAsk", "lastTradePrice", "spread", "outcomes", "outcomePrices", "clobTokenIds", "negRisk", "negRiskMarketID", "negRiskOther", "volumeNum",
    "volume24hr", "liquidityNum", "feesEnabled", "feeType", "feeSchedule", "description", "umaResolutionStatus", "orderMinSize", "orderPriceMinTickSize"];
  let cursor = "";
  for (;;) {
    // /events refuses offsets past about 2000; /events/keyset pages by cursor.
    const r = await get(`https://gamma-api.polymarket.com/events/keyset?closed=false&limit=500${cursor ? `&after_cursor=${encodeURIComponent(cursor)}` : ""}`);
    const page = r.events ?? [];
    for (const e of page) {
      const ms = (e.markets ?? []).map((m) => Object.fromEntries(KEEP.filter((k) => m[k] !== undefined && m[k] !== null).map((k) => [k, m[k]])));
      w.write(JSON.stringify({ fetchedAt: Date.now(), id: e.id, slug: e.slug, title: e.title, endDate: e.endDate, negRisk: e.negRisk, negRiskAugmented: e.negRiskAugmented,
        enableNegRisk: e.enableNegRisk, volume: e.volume, liquidity: e.liquidity, tags: (e.tags ?? []).map((t) => t.slug), markets: ms }) + "\n");
      events++; markets += ms.length;
    }
    offset += page.length;
    process.stderr.write(`pm ${offset} events\n`);
    if (!page.length || !r.next_cursor || r.next_cursor === cursor) break;
    cursor = r.next_cursor;
    await sleep(150);
  }
  await new Promise((r) => w.end(r));
  meta.pm = { events, markets, finishedAt: new Date().toISOString() };
}

const jobs = { kalshi, pmus, pm };
const results = await Promise.allSettled(venues.map((v) => jobs[v]()));
results.forEach((r, i) => {
  if (r.status === "rejected") {
    meta[venues[i]] = { ...(meta[venues[i]] ?? {}), error: String(r.reason?.message ?? r.reason) };
    process.stderr.write(`${venues[i]} FAILED: ${r.reason?.message}\n`);
  }
});
writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 2));
console.log(JSON.stringify(meta, null, 2));
