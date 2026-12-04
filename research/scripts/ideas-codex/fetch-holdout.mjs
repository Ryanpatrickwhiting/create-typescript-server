// One fixed later-day tape every three hours for BTC, six hours for ETH. Cache only complete markets.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { api, publicGet } from "./public-kalshi.mjs";

const dir = join(process.env.IDEAS_DATA ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex", "holdout");
const tapes = join(dir, "tapes");
mkdirSync(tapes, { recursive: true });
const day = Date.parse("2026-12-03T00:00:00Z") / 1000;
const inventory = process.argv.includes("--inventory");
const sources = {};
function save(file, body) {
  writeFileSync(file + ".part", body);
  renameSync(file + ".part", file);
}

async function collect(market) {
  const file = join(tapes, market.ticker + ".json");
  if (!existsSync(file)) {
    if (inventory) throw new Error("Missing " + file);
    const trades = [], seen = new Set(), cursors = new Set(), pages = [];
    let cursor = "";
    do {
      assert(!cursors.has(cursor));
      cursors.add(cursor);
      const endpoint = `/markets/trades?ticker=${market.ticker}&limit=1000` +
        (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
      const body = await publicGet(endpoint);
      pages.push({ url: api + endpoint, bytes: body.length });
      const page = JSON.parse(body);
      for (const t of page.trades) {
        assert.equal(t.ticker, market.ticker);
        assert(t.trade_id && !seen.has(t.trade_id), "Repeated trade ID");
        seen.add(t.trade_id);
        const parts = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?Z$/.exec(t.created_time);
        assert(parts);
        const time = Date.parse(parts[1] + "Z") + Number("0." + (parts[2] ?? "0")) * 1000;
        assert(["yes", "no"].includes(t.taker_side));
        trades.push([time, Number(t.yes_price_dollars), Number(t.count_fp), Number(t.taker_side === "yes")]);
      }
      cursor = page.cursor;
    } while (cursor);
    trades.sort((a, b) => a[0] - b[0]);
    const volume = trades.reduce((sum, t) => sum + Math.round(t[2] * 100), 0);
    assert.equal(volume, Math.round(Number(market.volume_fp) * 100), market.ticker + " volume");
    save(file, JSON.stringify({ market, trades, pages }));
  }
  const { trades, pages } = JSON.parse(readFileSync(file));
  if (inventory) for (const p of pages) console.log(p.url, p.bytes);
  console.log(market.ticker, trades.length, "prints", pages.length, "pages", pages.reduce((n, p) => n + p.bytes, 0), "bytes");
}

for (const series of ["KXBTC15M", "KXETH15M"]) {
  const endpoint = `/markets?series_ticker=${series}&status=settled&min_close_ts=${day - 4 * 3600}&max_close_ts=${day + 22 * 3600}&limit=1000`;
  const file = join(dir, "markets-" + series + ".json");
  if (!existsSync(file)) {
    if (inventory) throw new Error("Missing " + file);
    save(file, await publicGet(endpoint));
  }
  const raw = readFileSync(file);
  sources[api + endpoint] = raw.length;
  console.log(api + endpoint, raw.length);
  const data = JSON.parse(raw);
  assert(!data.cursor);
  const interval = series === "KXBTC15M" ? 3 : 6;
  for (let hour = 0; hour < 24; hour += interval) {
    const open = day + hour * 3600;
    const market = data.markets.find(m => Date.parse(m.open_time) === open * 1000);
    if (!market) {
      const route = `/markets?series_ticker=${series}&min_close_ts=${open + 899}&max_close_ts=${open + 901}&limit=1000`;
      const missing = join(dir, `unavailable-${series}-${String(hour).padStart(2,"0")}.json`);
      if (!existsSync(missing)) {
        if (inventory) throw new Error("Missing " + missing);
        save(missing, await publicGet(route));
      }
      const evidence = readFileSync(missing);
      sources[api + route] = evidence.length;
      const info = JSON.parse(evidence);
      assert(!info.cursor && !info.markets.some(m => m.status === "finalized"), "Inconsistent listings");
      console.log("Unavailable scheduled window", hour, api + route, evidence.length, info.markets.map(m => m.status));
      continue;
    }
    await collect(market);
  }
}
save(join(dir, "metadata-sources.json"), JSON.stringify(sources, null, 2));
