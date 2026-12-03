/**
 * Live check of one ad-hoc Kalshi / Polymarket US pair (read-only): both books read together, market status on both
 * venues, and the engine's best fill in each direction.
 *
 *   npx tsx scripts/pair-books.ts <kalshiTicker> <polymarketUsSlug> [--inverted] [--max 1000] [--rules]
 *
 * --inverted: the Polymarket US YES pays when the Kalshi YES does not.
 * This says nothing about whether the two contracts resolve alike: read both rule texts (--rules prints them).
 */
import { fetchJson } from "../src/lib/http.js";
import * as kalshi from "../src/venues/kalshi.js";
import * as pmus from "../src/venues/polymarketUs.js";
import { kalshiFeeModel, polymarketUsFeeModel } from "../src/venues/fees.js";
import { polymarketUsScenario } from "../src/arb/scan.js";
import { findArb } from "../src/arb/engine.js";
import type { ContractPair, Level } from "../src/types.js";

const args = process.argv.slice(2);
const pos = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--max");
const [ticker, slug] = pos;
if (!ticker || !slug) throw new Error("usage: pair-books.ts <kalshiTicker> <polymarketUsSlug> [--inverted] [--max N] [--rules]");
const max = args.includes("--max") ? Number(args[args.indexOf("--max") + 1]) : 1000;

const km = await fetchJson<{ market: Record<string, any> }>(`${kalshi.KALSHI_BASE}/markets/${encodeURIComponent(ticker)}`, { retries: 1 });
const m = km.market;
console.log(`Kalshi ${ticker}: status ${m.status}, result '${m.result ?? ""}', close ${m.close_time}, expected expiration ${m.expected_expiration_time}`);
const series = String(m.event_ticker).split("-")[0];
const pm = await fetchJson<{ market?: Record<string, any> }>(`${pmus.POLYMARKET_US_BASE}/v1/markets/slug/${encodeURIComponent(slug)}`, { retries: 1 }).catch(() => ({ market: undefined }));
if (pm.market) console.log(`Polymarket US ${slug}: status ${pm.market.status}, active ${pm.market.active}, closed ${pm.market.closed}, end ${pm.market.endDate}`);
if (args.includes("--rules")) {
  console.log(`\nKalshi rules: ${m.rules_primary}\n${m.rules_secondary ?? ""}`);
  console.log(`\nPolymarket US rules: ${pm.market?.description ?? "(market endpoint unavailable)"}\n`);
}
const [a, b] = await Promise.all([kalshi.getBook(ticker), pmus.getBook(slug)]);
const lv = (l: Level[]) => l.slice(0, 4).map((x) => `${x.size}@${x.price}`).join(" ") || "-";
console.log(`Kalshi        bids ${lv(a.yesBids)} | asks ${lv(a.yesAsks)}`);
console.log(`Polymarket US bids ${lv(b.yesBids)} | asks ${lv(b.yesAsks)} | state ${b.state} | cached copy ${b.cacheAgeS ?? "?"} s old when read`);
const pair: ContractPair = {
  id: "adhoc", topic: "other", a: { venue: "kalshi", marketId: ticker, groupId: series, label: ticker },
  b: { venue: "polymarket_us", marketId: slug, label: slug, inverted: args.includes("--inverted") },
  settlesAt: Date.parse(m.expected_expiration_time ?? m.close_time), resolution: "equivalent_with_caveats", rationale: "ad hoc", resolutionDifferences: [],
};
const fills = findArb(pair, a, b, kalshiFeeModel(await kalshi.getSeries(series)), polymarketUsFeeModel(polymarketUsScenario()), { maxContracts: max, maxSkewMs: 35_000 });
if (!fills.length) console.log("no net-positive fill in either direction");
for (const f of fills)
  console.log(`${f.direction}: ${f.contracts.toFixed(2)} contracts, outlay $${(f.cost + f.fees).toFixed(2)} (fees $${f.fees.toFixed(2)}), net $${f.netProfit.toFixed(2)} = ${(f.netReturn * 100).toFixed(2)}%, legs Kalshi ${f.legA.side} @ ${f.vwapA.toFixed(4)}, Polymarket US ${f.legB.side} @ ${f.vwapB.toFixed(4)} (fee scenario ${polymarketUsScenario()})`);
