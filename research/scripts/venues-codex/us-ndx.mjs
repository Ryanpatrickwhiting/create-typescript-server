import path from "node:path";
import { readFile } from "node:fs/promises";
import { root } from "./capture.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";

// OCC lists only three PM December 31 Nasdaq calls in its December 3 price report.
const raw = await readFile(path.join(root, "us", "occ-index-pr-20261203.txt"), "utf8");
const calls = raw.split(/\r?\n/).map(line => line.trim().split(/\s+/))
  .filter(row => row.slice(0,5).join(" ") === "4NDX C 12 31 2026")
  .map(row => ({ strike: Number(row[5]), mark: Number(row[6]) })).sort((a,b) => a.strike-b.strike);
const read = async file => JSON.parse(await readFile(path.join(root, "ndx", file + ".json"), "utf8"));
const { series } = await read("series-KXNDQDIRY");
const fee = kalshiFeeModel({ feeType: series.fee_type, feeMultiplier: series.fee_multiplier });
const { markets } = await read("candles"), { orderbooks } = await read("books");
const close = Date.parse("2026-12-03T21:00:00Z") / 1000;
const pairs = calls.slice(1).map((hi,i) => {
  const lo = calls[i], face = Math.round((hi.strike-lo.strike)*100), credit = (lo.mark-hi.mark)*100;
  return { low: lo.strike, high: hi.strike, face, credit, cashPerDollar: credit/face };
});
console.log("PM marks", calls, "spreads", pairs);
for (const m of markets) {
  const candle = m.candlesticks.find(c => c.end_period_ts === close);
  if (!candle) continue;
  const threshold = Number(m.market_ticker.split("-T").at(-1));
  const ask = Number(candle.yes_ask.close_dollars), bid = Number(candle.yes_bid.close_dollars);
  const live = orderbooks.find(b => b.ticker === m.market_ticker).orderbook_fp;
  const offered = (live.no_dollars ?? []).reduce((sum,[,qty]) => sum+Number(qty),0);
  for (const spread of pairs.filter(p => p.low >= threshold)) {
    console.log(m.market_ticker, {bid,ask, ...spread, kalshiFee: fee.fee(ask,spread.face,"taker"),
      markNetBeforeOptionFees:spread.credit - ask*spread.face - fee.fee(ask,spread.face,"taker"), nextDayAllOffered:offered});
  }
}
