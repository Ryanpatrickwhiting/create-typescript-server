// Test K data. Read-only, public endpoints, no key.
//   node scripts/kalshi-perps/fetch.mjs <out dir>
// Writes kalshi-funding.json (every market's funding history: time, rate, mark) and
// bitnomial-<product id>.json (funding intervals for BTCUR 6687 and ETHUL 6682).
import { writeFileSync, mkdirSync } from "node:fs";
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const UA = { "User-Agent": "research-readonly/1.0", Accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let requests = 0;
async function get(url) {
  await sleep(1300);
  requests++;
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

// Kalshi: page with the cursor if one is returned.
const K = "https://external-api.kalshi.com/trade-api/v2/margin/funding_rates/historical";
const rows = [];
let cursor = "";
for (let page = 0; page < 60; page++) {
  const j = await get(`${K}?limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
  rows.push(...(j.funding_rates ?? []));
  cursor = j.cursor ?? "";
  console.log("kalshi page", page, "rows so far", rows.length, cursor ? "more" : "end");
  if (!cursor) break;
}
const seen = new Set();
const uniq = rows.filter((r) => { const k = r.market_ticker + "|" + r.funding_time; if (seen.has(k)) return false; seen.add(k); return true; });
writeFileSync(out + "/kalshi-funding.json", JSON.stringify({ fetchedAt: new Date().toISOString(), funding_rates: uniq }));
console.log("kalshi rows", uniq.length, "markets", new Set(uniq.map((r) => r.market_ticker)).size);

// Bitnomial: the whole history in one request, oldest first.
for (const [sym, id] of [["BTCUR", 6687], ["ETHUL", 6682]]) {
  const j = await get(`https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=${sym}&begin_time=2025-01-01T00:00:00Z&limit=1000&order=asc`);
  const s2 = new Set();
  const u = (j.data ?? []).filter((r) => r.product_id === id && !s2.has(r.interval_start) && s2.add(r.interval_start)).sort((a, b) => (a.interval_start < b.interval_start ? -1 : 1));
  writeFileSync(`${out}/bitnomial-${id}.json`, JSON.stringify({ fetchedAt: new Date().toISOString(), symbol: sym, data: u }));
  console.log("bitnomial", sym, id, u.length, "intervals", u[0]?.interval_start, "to", u.at(-1)?.interval_end, "| all product ids in reply:", [...new Set((j.data ?? []).map((r) => r.product_id))].join(","));
}
console.log("requests", requests);
