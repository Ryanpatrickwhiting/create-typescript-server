// Replay OCC's published clearing marks. No option bid/ask or quoted size is in these files.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { root } from "./capture.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";

const dir = join(root, "us");
const get = (name) => readFile(join(dir, name), "utf8");
const prices = await get("occ-index-pr-20261203.txt");
const oi = await get("occ-index-oi-20261203.txt");
const calls = [];
for (const line of prices.split(/\r?\n/)) {
  const fields = line.trim().split(/\s+/);
  if (fields.slice(0, 5).join(" ") === "4SPX C 12 31 2026") {
    calls.push({ strike: Number(fields[5]), mark: Number(fields[6]) });
  }
}
calls.sort((a,b) => a.strike - b.strike);
for (const line of oi.split(/\r?\n/)) {
  const fields = line.trim().split(/\s+/);
  if (fields.slice(0, 5).join(" ") !== "4SPX C 12 31 2026") continue;
  const row = calls.find(c => c.strike === Number(fields[5] + "." + fields[6]));
  if (!row || row.mark !== Number(fields[7])) throw new Error("OCC mark mismatch");
  row.openInterest = Number(fields[8].replaceAll(",", ""));
}
const volume = (await get("occ-vol-XSPBW-20261203.csv")).trim().split(/\r?\n/).slice(1);
const optionsBySide = { C: 0, P: 0 };
for (const line of volume) {
  const [qty, , symbol, , side] = line.split(",");
  if (symbol !== "XSPBW") throw new Error("Unexpected volume symbol");
  optionsBySide[side] += Number(qty) / 2; // OCC counts both clearing sides.
}
const rates = JSON.parse(await get("nyfed-effr.json")).refRates;
const r = rates.find(x => x.effectiveDate === "2026-12-02").percentRate / 100;
const valuation = Date.parse("2026-12-03T21:00:00Z");
const cashDate = Date.parse("2027-01-04T21:00:00Z"); // first business day after Dec 31 expiry
const days = (cashDate - valuation) / 86400000;
const df = 1 / (1 + r * days / 360); // flat EFFR proxy, for probability scale only
const candles = JSON.parse(await readFile(join(root, "us-k", "candles.json"), "utf8")).markets;
const meta = JSON.parse(await readFile(join(root, "discovery", "series-KXINXDIRY.json"), "utf8")).series;
const fee = kalshiFeeModel({ feeType: meta.fee_type, feeMultiplier: meta.fee_multiplier });
function vertical(legs) {
  if (legs.length !== 2) return null;
  const [low, high] = legs;
  const width = high.strike - low.strike;
  const cash = low.mark - high.mark;
  return { low, high, width, cash, pricePerDollar: cash / width, probability: cash / width / df };
}
const rows = candles.map(market => {
  const ticker = market.market_ticker;
  const k = Number(ticker.split("-T").at(-1));
  const below = calls.filter(c => c.strike <= k);
  const above = calls.filter(c => c.strike >= k);
  const nearby = [...market.candlesticks].sort((a,b) =>
    Math.abs(a.end_period_ts * 1000 - valuation) - Math.abs(b.end_period_ts * 1000 - valuation))[0];
  const close = nearby && Math.abs(nearby.end_period_ts * 1000 - valuation) <= 15 * 60000 ? {
    at: new Date(nearby.end_period_ts * 1000).toISOString(),
    bid: Number(nearby.yes_bid.close_dollars), ask: Number(nearby.yes_ask.close_dollars),
  } : null;
  const near = below.length && above.length && below.at(-1).strike !== above[0].strike
    ? vertical([below.at(-1), above[0]]) : null;
  return { ticker, threshold: k, close, sub: vertical(above.slice(0,2)),
    center: near, super: vertical(below.slice(-2)) };
}).sort((a,b) => a.threshold - b.threshold);
// At S <= 7400 the short call spread loses zero; above 7400, enough YES claims cover max spread loss.
const { sub, close } = rows.find(x => x.threshold === 7400);
if (!sub || !close) throw new Error("Missing hedge data");
const count = sub.width * 100;
const creditMark = sub.cash * 100;
const yesCost = count * close.ask;
const kalshiFee = fee.fee(close.ask, count, "taker");
// Base customer SPX premium >= 1 plus FLEX surcharge, before routing/broker/clearing charges.
const identifiedExchangeFees = 2 * (0.45 + 0.10);
const markSurplus = creditMark - yesCost - kalshiFee - identifiedExchangeFees;
const capital = count - creditMark + yesCost + kalshiFee + identifiedExchangeFees;
const hurdle = 0.15 * days / 365;
// Additional costs lower surplus and increase required collateral by the same dollar amount.
const maxAdditionalCost = Math.min(markSurplus - 20, (markSurplus - hurdle * capital) / (1 + hurdle));
const example = { count, creditMark, yesCost, kalshiFee, identifiedExchangeFees, markSurplus,
  capital, days, maxAdditionalCost, minCreditBeforeAdditionalCosts: creditMark - maxAdditionalCost };
const report = { markCount: calls.length, xspbwMatched: optionsBySide, xspbwFeeAtHalf: .012*.5*.5*100,
  discountFactor: df, rows, example };
await writeFile(join(dir, "flex-result.json"), JSON.stringify(report, null, 2));
console.table(rows.map(x => ({ k: x.threshold, at: x.close?.at, bid: x.close?.bid, ask: x.close?.ask,
  lowerMark: x.sub?.pricePerDollar, centered: x.center?.pricePerDollar, upperMark: x.super?.pricePerDollar })));
console.log(JSON.stringify({ markCount: calls.length, optionsBySide, df, example, legs: sub }, null, 2));
