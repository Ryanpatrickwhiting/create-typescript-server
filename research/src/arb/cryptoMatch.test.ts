import { test } from "node:test";
import assert from "node:assert/strict";
import { kalshiLeg, legKey, matchLegs, polymarketUsLeg, tickOf } from "./cryptoMatch.js";

const T = "2026-12-03T22:00:00Z";
const kRow = (over: Record<string, unknown>) => ({ status: "active", close_time: T, ticker: "K", yes_sub_title: "x", yes_bid_dollars: "0.3000", yes_ask_dollars: "0.3100", ...over });
const pRow = (terms: Record<string, unknown>) => ({
  slug: "p", title: "x", active: true, closed: false, status: "MARKET_STATUS_OPEN", bestBidQuote: { value: "0.29" }, bestAskQuote: { value: "0.31" },
  assetPriceTerms: { indexSymbol: "BRTI", windowEnd: T, asset: { symbol: "btc" }, ...terms },
});

test("tickOf reads the price step from the strike as published", () => {
  assert.equal(tickOf("56999.99"), 0.01);
  assert.equal(tickOf(56999.99), 0.01);
  assert.equal(tickOf("0.8399"), 0.0001);
  assert.equal(tickOf(57000), 1);
});

test("a Kalshi 'above 56999.99' market matches a Polymarket US 'at or above 57000' market", () => {
  const k = kalshiLeg(kRow({ strike_type: "greater", floor_strike: 56999.99 }), "btc", "above", "KXBTCD", "BTC")!;
  const p = polymarketUsLeg(pRow({ marketType: "ASSET_PRICE_MARKET_TYPE_ABOVE_BELOW", strike: { value: "57000" } }), "ev", "BTC")!;
  assert.equal(legKey(k), legKey(p));
  assert.equal(matchLegs([k], [p]).length, 1);
  assert.equal(k.bid, 0.3);
  assert.equal(p.ask, 0.31);
});

test("XRP: Kalshi 'above 0.8399' is 0.84, and must not match Polymarket US 0.85", () => {
  const k = kalshiLeg(kRow({ strike_type: "greater", floor_strike: 0.8399 }), "xrp", "above", "KXXRPD", "XRP")!;
  const mk = (strike: string) => {
    const row = pRow({ marketType: "ASSET_PRICE_MARKET_TYPE_ABOVE_BELOW", strike: { value: strike } });
    (row.assetPriceTerms as { asset: { symbol: string } }).asset = { symbol: "xrp" };
    return polymarketUsLeg(row, "ev", "XRP")!;
  };
  assert.equal(matchLegs([k], [mk("0.85000")]).length, 0);
  assert.equal(matchLegs([k], [mk("0.84000")]).length, 1);
});

test("different fixing time, symbol or kind never match", () => {
  const k = kalshiLeg(kRow({ strike_type: "greater", floor_strike: 56999.99 }), "btc", "above", "KXBTCD", "BTC")!;
  const later = pRow({ marketType: "ASSET_PRICE_MARKET_TYPE_ABOVE_BELOW", strike: { value: "57000" }, windowEnd: "2026-12-03T23:00:00Z" });
  assert.equal(matchLegs([k], [polymarketUsLeg(later, "ev", "BTC")!]).length, 0);
  const eth = pRow({ marketType: "ASSET_PRICE_MARKET_TYPE_ABOVE_BELOW", strike: { value: "57000" }, asset: { symbol: "eth" } });
  assert.equal(matchLegs([k], [polymarketUsLeg(eth, "ev", "ETH")!]).length, 0);
});

test("ranges match on both bounds; one-touch and inactive markets are ignored", () => {
  const k = kalshiLeg(kRow({ strike_type: "between", floor_strike: 53000, cap_strike: 53499.99 }), "btc", "range", "KXBTC", "BTC")!;
  const p = polymarketUsLeg(pRow({ marketType: "ASSET_PRICE_MARKET_TYPE_RANGE", rangeLower: { value: "53000" }, rangeUpper: { value: "53499.99" } }), "ev", "BTC")!;
  assert.equal(matchLegs([k], [p]).length, 1);
  const wider = polymarketUsLeg(pRow({ marketType: "ASSET_PRICE_MARKET_TYPE_RANGE", rangeLower: { value: "53000" }, rangeUpper: { value: "53999.99" } }), "ev", "BTC")!;
  assert.equal(matchLegs([k], [wider]).length, 0);
  assert.equal(polymarketUsLeg(pRow({ marketType: "ASSET_PRICE_MARKET_TYPE_ONE_TOUCH", strike: { value: "57000" } }), "ev", "BTC"), null);
  assert.equal(kalshiLeg(kRow({ status: "closed", strike_type: "greater", floor_strike: 56999.99 }), "btc", "above", "KXBTCD", "BTC"), null);
});
