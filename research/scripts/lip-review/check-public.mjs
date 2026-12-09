// Run once per review. All requests share one sequential, capped reader.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const dir = process.argv[2];
const read = (file) => JSON.parse(readFileSync(join(dir, file), "utf8"));
const programs = read("programs-paid.json");
const tickers = [
  "KXMLBNEXTTEAM-26MSCHERZER31-NONE", "KXGTA6UNITS-01JAN27-T48000000",
  "KXHORMUZWEEKLY-26NOV29-T15", "KXRAINSFOM-26DEC-4", "KXDPRESPRIMARY-28MO-AOC",
];
let requests = 0;
async function publicGet(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.ok(++requests <= 40);
    await sleep(1250);
    const res = await fetch(url, { headers: { "User-Agent": "research-readonly/1.0" },
      redirect: "error", signal: AbortSignal.timeout(20000) });
    const body = await res.text();
    if (res.status === 429) {
      await sleep(6000);
      continue;
    }
    assert.equal(res.status, 200, String(res.status));
    return body;
  }
  throw new Error("repeated HTTP 429");
}
for (const ticker of tickers) {
  try {
    const periods = programs.filter((p) => p.market_ticker === ticker);
    const url = new URL("https://api.elections.kalshi.com/trade-api/v2/markets/trades");
    const start = Math.min(...periods.map((p) => Date.parse(p.start_date)));
    const end = Math.max(...periods.map((p) => Date.parse(p.end_date)));
    url.search = new URLSearchParams({ ticker, limit: "1000", min_ts: Math.floor(start / 1000), max_ts: Math.ceil(end / 1000) });
    const byId = new Map();
    const cursors = new Set();
    let pages = 0;
    do {
      const { trades, cursor } = JSON.parse(await publicGet(url));
      pages++;
      assert.ok(Array.isArray(trades));
      for (const tr of trades) {
        assert.equal(tr.ticker, ticker);
        assert.ok(tr.trade_id && ["yes", "no"].includes(tr.taker_side));
        const row = [Date.parse(tr.created_time), +tr.yes_price_dollars, +tr.count_fp, Number(tr.taker_side === "yes")];
        assert.ok(row.every(Number.isFinite));
        if (byId.has(tr.trade_id)) assert.deepEqual(byId.get(tr.trade_id), row);
        byId.set(tr.trade_id, row);
      }
      if (!cursor) break;
      assert.ok(!cursors.has(cursor));
      cursors.add(cursor);
      url.searchParams.set("cursor", cursor);
    } while (true);
    const asMultiset = (rows) => rows.map((r) => JSON.stringify(r)).sort();
    const cache = read("tapes/" + ticker + ".json");
    const fresh = asMultiset([...byId.values()]);
    const cached = asMultiset(cache);
    console.log(ticker, { pages, fresh: fresh.length, cached: cached.length,
      equal: fresh.length === cached.length && fresh.every((r, i) => r === cached[i]) });
  } catch (err) {
    console.log(ticker, err.message, err.cause?.message ?? "");
    process.exitCode = 1;
  }
}
console.log("HTTP requests (includes failed attempts)", requests);
