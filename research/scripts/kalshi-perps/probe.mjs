// Feasibility probe for Kalshi's perpetual futures ("margin") public API. Read-only, unauthenticated.
// Prints which markets exist and the SHAPE and time coverage of the funding history. It deliberately does
// not print or summarize funding rates or prices: the test's rules are written before those are looked at.
//   node scripts/kalshi-perps/probe.mjs <out dir>
import { writeFileSync, mkdirSync } from "node:fs";
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const BASE = "https://external-api.kalshi.com/trade-api/v2/margin";
const UA = { "User-Agent": "research-readonly/1.0", Accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
async function get(path) {
  await sleep(1300);
  n++;
  const r = await fetch(BASE + path, { headers: UA });
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text); } catch {}
  return { status: r.status, j, text };
}
const m = await get("/markets");
console.log("GET /markets ->", m.status);
if (!m.j) { console.log(m.text.slice(0, 300)); process.exit(0); }
writeFileSync(out + "/markets.json", JSON.stringify(m.j, null, 1));
const markets = m.j.markets ?? m.j.margin_markets ?? [];
console.log("top-level keys:", Object.keys(m.j).join(","), "| markets:", markets.length);
if (markets[0]) console.log("market keys:", Object.keys(markets[0]).join(","));
for (const k of markets) console.log(" ", k.ticker, "|", k.title ?? k.name ?? "", "|", k.status ?? "", "| OI", k.open_interest ?? k.open_interest_fp ?? "?", "| vol24h", k.volume_24h ?? k.volume_24h_fp ?? "?");
const rp = await get("/risk_parameters");
console.log("GET /risk_parameters ->", rp.status);
if (rp.j) writeFileSync(out + "/risk-parameters.json", JSON.stringify(rp.j, null, 1));
const f = await get("/funding_rates/historical?limit=1000");
console.log("GET /funding_rates/historical ->", f.status);
if (f.j) {
  const rows = f.j.funding_rates ?? f.j.historical_funding_rates ?? Object.values(f.j).find(Array.isArray) ?? [];
  console.log("top-level keys:", Object.keys(f.j).join(","), "| rows:", rows.length);
  if (rows[0]) {
    console.log("row keys:", Object.keys(rows[0]).join(","));
    const tsKey = Object.keys(rows[0]).find((k) => /time|ts/i.test(k));
    const by = new Map();
    for (const r of rows) {
      const t = Date.parse(r[tsKey]) || Number(r[tsKey]) * 1000;
      const a = by.get(r.ticker ?? r.market_ticker) ?? { n: 0, lo: Infinity, hi: -Infinity };
      a.n++; a.lo = Math.min(a.lo, t); a.hi = Math.max(a.hi, t);
      by.set(r.ticker ?? r.market_ticker, a);
    }
    for (const [k, a] of by) console.log("  ", k, a.n, "rows", new Date(a.lo).toISOString(), "to", new Date(a.hi).toISOString());
  }
} else console.log(f.text.slice(0, 300));
const s = await get("/funding/schedule");
console.log("GET /funding/schedule ->", s.status, s.text.slice(0, 200));
console.log("requests:", n);
