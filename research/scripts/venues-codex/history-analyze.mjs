// Compare one-minute Kalshi closing quotes with the most recent Deribit touch
// received by Tardis at that instant. Default package is 1 BTC. --top-size
// uses the smaller of the two displayed Deribit sizes in 0.01 BTC units.
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { root } from "./capture.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";

const dir = path.join(root, "history");
const json = (dir, name) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
const feeSeries = json(path.join(root, "discovery"), "series-KXBTCD.json").series;
const kalshiFee = kalshiFeeModel({ feeType: feeSeries.fee_type, feeMultiplier: feeSeries.fee_multiplier });
const markets = json(dir, "events-KXBTCD-26DEC0103.json").markets;
const candleData = json(dir, "candles.json").markets;
const delivery = json(dir, "delivery.json").result.data.find(d => d.date === "2026-12-01").delivery_price;
const manifest = json(dir, "tardis-manifest.json");
const rows = new Map();
for (const { file } of manifest.filter(f => f.file)) {
  const [header, ...lines] = gunzipSync(readFileSync(path.join(dir, file))).toString().trim().split("\n");
  const columns = header.split(",");
  const records = lines.map(line => {
    const cells = line.split(",");
    const record = Object.fromEntries(columns.slice(2).map((c, i) => [c, cells[i + 2] === "" ? null : Number(cells[i + 2])]));
    return record;
  });
  if (records.some((r, i) => i > 0 && r.local_timestamp < records[i - 1].local_timestamp)) {
    throw new Error(`Out-of-order capture timestamps: ${file}`);
  }
  rows.set(file.replace(".csv.gz", ""), records);
}

const strikes = new Map(candleData.map(({ market_ticker, candlesticks }) => {
  const m = markets.find(m => m.ticker === market_ticker);
  const strike = Math.round(m.floor_strike + 0.01);
  return [strike, { market: m, candles: new Map(candlesticks.map(c => [c.end_period_ts, c])) }];
}));
const spotFix = Number(strikes.get(60600).market.expiration_value);
const expiry = Date.parse("2026-12-01T08:00:00Z") / 1000;
const useTopSize = process.argv.includes("--top-size");
const minBtc = useTopSize ? 0.01 : 1;
const width = 500;
const maxAge = 30; // Require an update to each BBO within 30 s of its Kalshi minute end.
// Subtract one microsecond to stay on the closing side of the minute boundary.
function asOf(symbol, end) {
  const records = rows.get(symbol) ?? [];
  const cutoff = end * 1e6 - 1;
  let low = 0;
  let high = records.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (records[mid].local_timestamp <= cutoff) low = mid + 1;
    else high = mid;
  }
  const r = records[low - 1];
  if (!r || r.timestamp > cutoff || cutoff - r.local_timestamp > maxAge * 1e6) return null;
  return r;
}
const takerFee = (premium, index) => Math.min(0.0003 * index, 0.125 * premium);
function label(end) { return new Date(end * 1000).toISOString().slice(11, 19); }
function sideOf(q, side) {
  if (!q || !(q[side + "_price"] > 0 && q[side + "_amount"] >= minBtc)) return null;
  return { px: q[side + "_price"], size: q[side + "_amount"], local: q.local_timestamp };
}
function evaluate(end, lower, instrument, long, kStrikes) {
  const upper = lower + width;
  const call = instrument === "C";
  const lowSide = (call === long) ? "ask" : "bid";
  const hiSide = (call === long) ? "bid" : "ask";
  const quoted = (k, side) => sideOf(asOf(`BTC_USDC-1DEC26-${k}-${instrument}`, end), side);
  const low = quoted(lower, lowSide);
  const hi = quoted(upper, hiSide);
  const index = asOf("BTC_USDC-1DEC26", end)?.index_price;
  if (!low || !hi || !index) return null;
  const buyYes = call !== long;
  const btc = useTopSize ? Math.floor(Math.min(low.size, hi.size) * 100 + 1e-8) / 100 : 1;
  const face = btc * width;
  const countPer = Math.round(face / kStrikes.length);
  let kCost = 0, kFee = 0, kPay = 0;
  const kPrices = [];
  for (const k of kStrikes) {
    const entry = strikes.get(k);
    const candle = entry?.candles.get(end);
    const p = buyYes ? Number(candle?.yes_ask?.close_dollars) : 1 - Number(candle?.yes_bid?.close_dollars);
    if (!(p > 0 && p < 1)) return null;
    kCost += p * countPer;
    kFee += kalshiFee.fee(p, countPer, "taker");
    kPay += ((entry.market.result === "yes") === buyYes) ? countPer : 0;
    kPrices.push(p);
  }
  const avgPay = s => (call ? Math.max(0, Math.min(width, s - lower)) : Math.max(0, Math.min(width, upper - s))) * (long ? btc : -btc);
  const deribitCost = (low.px - hi.px) * (call ? 1 : -1) * (long ? btc : -btc);
  const optFee = (takerFee(low.px, index) + takerFee(hi.px, index)) * btc;
  const cost = deribitCost + optFee + kCost + kFee;
  const sameFixFloor = long ? face : 0;
  return { time: label(end), lower, upper, instrument, long, buyYes, low, hi, index, btc, face,
    kStrikes, kPrices, kCost, kFee, deribitCost, optFee, cost, sameFixFloor,
    conditionalNet: sameFixFloor - cost, realizedNet: kPay + avgPay(delivery) - cost,
    settlement: kPay + avgPay(delivery), hypotheticAtKalshi: kPay + avgPay(spotFix), kPay };
}

const single = [], basket = [], examples = [];
// Adjacent 500-USDC strikes. For each, match a single bracket endpoint on
// Kalshi and the five-strike digital staircase which bounds the spread payoff.
for (let end = expiry - 59 * 60; end < expiry; end += 60) {
  for (let lower = 59000; lower < 62500; lower += width) {
    const upper = lower + width;
    for (const instrument of ["C", "P"]) {
      for (const long of [true, false]) {
        const buyYes = (instrument === "C") !== long;
        const ks = [0, 1, 2, 3, 4].map(i => lower + (i + (buyYes ? 0 : 1)) * 100);
        const portfolio = evaluate(end, lower, instrument, long, ks);
        if (portfolio) basket.push(portfolio);
        // For a single digital the upper strike is bounded by a call spread
        // below it; the lower strike bounds a call spread above it.
        const endpoint = evaluate(end, lower, instrument, long, [buyYes ? lower : upper]);
        if (endpoint) single.push(endpoint);
        // Also check the most-active non-option-grid strike, using the nearest
        // vertical wholly below or above its threshold as required.
        if ((buyYes && lower === 61000) || (!buyYes && upper === 60500)) {
          const mostActive = evaluate(end, lower, instrument, long, [60600]);
          if (mostActive) examples.push(mostActive);
        }
      }
    }
  }
}
function summarize(set) {
  const ordered = [...set].sort((a, b) => b.conditionalNet - a.conditionalNet);
  return { eligible: set.length, positive: set.filter(x => x.conditionalNet > 0).length,
    over20: set.filter(x => x.conditionalNet >= 20).length, best: ordered[0] };
}
const falseFloor = basket.filter(x => x.settlement < x.sameFixFloor - 0.01)
  .sort((a, b) => b.conditionalNet - a.conditionalNet)[0];
const cents = x => Math.round(x * 100) / 100;
console.log(JSON.stringify({
  marketsWithCandles: strikes.size, durationMinutes: 59, spreadWidth: width, maxAge,
  compressedFiles: manifest.filter(x => x.file).length, compressedBytes: manifest.reduce((n,x) => n + (x.bytes ?? 0), 0),
  observedFixings: { deribit: delivery, kalshi: spotFix, diff: cents(spotFix - delivery) },
  mostTraded: markets.toSorted((a,b) => Number(b.volume_fp)-Number(a.volume_fp)).slice(0,2).map(m => [m.ticker, m.volume_fp, m.result]),
  single: summarize(single), mostActive: summarize(examples), basket: summarize(basket), falseFloor,
  fixingExample: { lower: 60500, upper: 61000, deribitCallPayout: cents(delivery - 60500), lowerKalshiDigitalPay: [60600,60700,60800,60900,61000].filter(k=>strikes.get(k).market.result === "yes").length * 100 },
}, null, 2));
