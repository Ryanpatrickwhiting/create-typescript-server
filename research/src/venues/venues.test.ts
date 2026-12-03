import { test } from "node:test";
import assert from "node:assert/strict";
import { candleToBar, normalizeKalshiBook, parseMarket as parseKalshiMarket } from "./kalshi.js";
import { normalizePolymarketBook, parseMarket as parsePolyMarket } from "./polymarket.js";
import { ceilCents, kalshiFeeModel, polymarketFeeModel, polymarketUsFeeModel } from "./fees.js";
import { cacheInfo, normalizePolymarketUsBook, quoteTs } from "./polymarketUs.js";

// Fixtures are shaped like real responses captured 2026-12-01 (trimmed); they test parsing logic only.

test("kalshi book: yes/no bids (ascending, best last) → yesBids desc, yesAsks asc from 1-noBid", () => {
  const r = {
    orderbook_fp: {
      no_dollars: [["0.0200", "509190.99"], ["0.0500", "205697.03"], ["0.0600", "349071.56"]] as [string, string][],
      yes_dollars: [["0.8900", "4798.00"], ["0.9200", "10699.93"], ["0.9300", "95446.21"]] as [string, string][],
    },
  };
  const b = normalizeKalshiBook("KXFEDDECISION-26DEC-H25", r, 123);
  assert.equal(b.venue, "kalshi");
  assert.equal(b.ts, 123);
  assert.deepEqual(b.yesBids.map((l) => l.price), [0.93, 0.92, 0.89]);
  assert.deepEqual(b.yesAsks.map((l) => l.price), [0.94, 0.95, 0.98]);
  assert.equal(b.yesAsks[0].size, 349071.56);
  assert.equal(b.yesBids[0].size, 95446.21);
});

test("kalshi book: missing/null side and zero sizes", () => {
  const b = normalizeKalshiBook("X", { orderbook_fp: { yes_dollars: null, no_dollars: [["0.4000", "0.00"], ["0.3000", "10.00"]] } }, 1);
  assert.deepEqual(b.yesBids, []);
  assert.deepEqual(b.yesAsks, [{ price: 0.7, size: 10 }]);
  assert.deepEqual(normalizeKalshiBook("X", {}, 1).yesAsks, []);
});

test("kalshi candle: trade close preferred; mid fallback; skip when no usable price; historical schema", () => {
  const traded = candleToBar({
    end_period_ts: 1796158800,
    price: { close_dollars: "0.9400", high_dollars: "0.9500", low_dollars: "0.9400", open_dollars: "0.9400", previous_dollars: "0.9400" },
    yes_ask: { close_dollars: "0.9400" },
    yes_bid: { close_dollars: "0.9300" },
    volume_fp: "225251.20",
  });
  assert.deepEqual(traded, { ts: 1796158800000, close: 0.94, open: 0.94, high: 0.95, low: 0.94, bidClose: 0.93, askClose: 0.94, volume: 225251.2 });

  const quoted = candleToBar({ end_period_ts: 10, price: { previous_dollars: "0.5000" }, yes_bid: { close_dollars: "0.4000" }, yes_ask: { close_dollars: "0.4300" }, volume_fp: "0.00" });
  assert.equal(quoted?.close, 0.415);
  assert.equal(quoted?.open, undefined);

  // Real shape: no trade, bid 0 / ask 0.01 → one-sided, no usable price.
  assert.equal(candleToBar({ end_period_ts: 10, price: { previous_dollars: "0.0100" }, yes_ask: { close_dollars: "0.0100" }, yes_bid: { close_dollars: "0.0000" } }), undefined);

  const hist = candleToBar({ end_period_ts: 1764547200, price: { close: "0.1200", open: "0.1200", high: "0.1400", low: "0.1200" }, yes_bid: { close: "0.1200" }, yes_ask: { close: "0.1300" }, volume: "10409.00" });
  assert.equal(hist?.close, 0.12);
  assert.equal(hist?.askClose, 0.13);
  assert.equal(hist?.volume, 10409);
});

test("kalshi market: string dollar fields parsed", () => {
  const m = parseKalshiMarket({ ticker: "T", event_ticker: "E", yes_bid_dollars: "0.9300", yes_ask_dollars: "0.9400", volume_fp: "1794462.62", close_time: "2026-12-09T18:59:00Z", price_ranges: [{ start: "0.0000", end: "1.0000", step: "0.0100" }] });
  assert.equal(m.yesBid, 0.93);
  assert.equal(m.yesAsk, 0.94);
  assert.equal(m.volume, 1794462.62);
  assert.equal(m.closeTime, Date.parse("2026-12-09T18:59:00Z"));
  assert.equal(m.tickSize, 0.01);
});

test("polymarket book: bids ascending / asks descending (best last) → normalized", () => {
  const r = {
    asset_id: "111",
    timestamp: "1796164098213",
    bids: [{ price: "0.001", size: "31523.94" }, { price: "0.936", size: "1189.09" }, { price: "0.937", size: "9800" }],
    asks: [{ price: "0.999", size: "714600" }, { price: "0.94", size: "5425.18" }, { price: "0.938", size: "69.95" }],
  };
  const b = normalizePolymarketBook(r, 5);
  assert.equal(b.venue, "polymarket");
  assert.equal(b.marketId, "111");
  assert.equal(b.ts, 5);
  assert.equal(b.venueTs, 1796164098213);
  assert.deepEqual(b.yesBids.map((l) => l.price), [0.937, 0.936, 0.001]);
  assert.deepEqual(b.yesAsks.map((l) => l.price), [0.938, 0.94, 0.999]);
});

test("polymarket market: JSON-string fields parsed, yes/no tokens", () => {
  const m = parsePolyMarket({
    id: "1",
    question: "Will the Fed increase interest rates by 25 bps after the December 2026 meeting?",
    clobTokenIds: '["111", "944"]',
    outcomes: '["Yes", "No"]',
    outcomePrices: '["0.9365", "0.0635"]',
    feesEnabled: true,
    feeSchedule: { exponent: 1, rate: 0.01, takerOnly: true, rebateRate: 0.25 },
    endDate: "2026-12-09T23:59:00Z",
    closedTime: "2025-10-29 21:15:21+00",
  });
  assert.equal(m.yesTokenId, "111");
  assert.equal(m.noTokenId, "944");
  assert.deepEqual(m.outcomePrices, [0.9365, 0.0635]);
  assert.equal(m.feeSchedule?.rate, 0.01);
  assert.equal(m.closedTime, Date.parse("2025-10-29T21:15:21Z"));
});

// --- Fees: worked examples from official docs / fee schedule ---

test("kalshi fees: 100 @ $0.50 → taker $1.75, maker $0.44 (fee schedule example)", () => {
  const fm = kalshiFeeModel({ feeType: "quadratic_with_maker_fees", feeMultiplier: 1 });
  assert.equal(fm.fee(0.5, 100, "taker"), 1.75);
  assert.equal(fm.fee(0.5, 100, "maker"), 0.44);
});

test("kalshi fees: rounding up to the cent", () => {
  const fm = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
  assert.equal(fm.fee(0.01, 1, "taker"), 0.01); // 0.000693 → $0.01
  assert.equal(fm.fee(0.3, 100, "taker"), 1.47); // 1.47 exactly; no float bump to 1.48
  assert.equal(fm.fee(0.5, 100, "maker"), 0); // quadratic: no maker fee
  assert.equal(ceilCents(1.7500000000000002), 1.75);
});

test("kalshi fees: multiplier 0.5 reproduces 0.035 index table (100 @ $0.30 → $0.74); multiplier 0 is free", () => {
  assert.equal(kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 0.5 }).fee(0.3, 100, "taker"), 0.74);
  assert.equal(kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 0 }).fee(0.5, 100, "taker"), 0);
});

test("polymarket fees: C × rate × p × (1−p); makers free; disabled markets free", () => {
  const fm = polymarketFeeModel({ feesEnabled: true, feeSchedule: { rate: 0.07, exponent: 1, takerOnly: true } });
  assert.equal(fm.fee(0.5, 100, "taker"), 1.75); // docs: crypto 0.07 table peak at 50¢ per 100 shares
  assert.equal(fm.fee(0.3, 100, "taker"), fm.fee(0.7, 100, "taker")); // symmetric
  assert.equal(fm.fee(0.5, 100, "maker"), 0);
  const econ = polymarketFeeModel({ feesEnabled: true, feeSchedule: { rate: 0.01, exponent: 1, takerOnly: true } });
  assert.equal(econ.fee(0.937, 100, "taker"), 0.05903);
  assert.equal(econ.fee(0.9999, 1, "taker"), 0); // < 0.000005 rounds to 0 at 5 decimals
  assert.equal(polymarketFeeModel({ feesEnabled: false, feeSchedule: undefined }).fee(0.5, 100, "taker"), 0);
});

test("polymarket US book: bids/offers quote the YES side; sorted, zero and out-of-range levels dropped", () => {
  // Trimmed from a real response for rdc-usfed-fomc-2026-12-09-hike25 recorded 2026-12-03 (two rows added to test filtering).
  const r = {
    marketData: {
      marketSlug: "rdc-usfed-fomc-2026-12-09-hike25",
      bids: [
        { px: { value: "0.9300", currency: "USD" }, qty: "16993.0100" },
        { px: { value: "0.9400", currency: "USD" }, qty: "53062.3300" },
        { px: { value: "0.9200", currency: "USD" }, qty: "0.0000" },
      ],
      offers: [
        { px: { value: "0.9600", currency: "USD" }, qty: "9046.0000" },
        { px: { value: "0.9500", currency: "USD" }, qty: "329.9100" },
        { px: { value: "1.0000", currency: "USD" }, qty: "5.0000" },
      ],
      state: "MARKET_STATE_OPEN",
    },
  };
  const b = normalizePolymarketUsBook("rdc-usfed-fomc-2026-12-09-hike25", r, 42);
  assert.equal(b.venue, "polymarket_us");
  assert.equal(b.marketId, "rdc-usfed-fomc-2026-12-09-hike25");
  assert.equal(b.ts, 42);
  assert.deepEqual(b.yesBids, [{ price: 0.94, size: 53062.33 }, { price: 0.93, size: 16993.01 }]);
  assert.deepEqual(b.yesAsks, [{ price: 0.95, size: 329.91 }, { price: 0.96, size: 9046 }]);
  assert.equal(b.state, "MARKET_STATE_OPEN");
  assert.throws(() => normalizePolymarketUsBook("x", {}, 1), /no marketData/);
});

test("polymarket US cache info: age is Date minus Last-Modified; Age header and cache status are fallbacks", () => {
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  // Header values observed 2026-12-03: the Age header ran ahead of the true age (5 s when the copy was 2 s old).
  assert.deepEqual(
    cacheInfo(h({ date: "Thu, 03 Dec 2026 18:38:54 GMT", "last-modified": "Thu, 03 Dec 2026 18:38:52 GMT", age: "5", "cf-cache-status": "HIT", "cache-control": "public, max-age=30" })),
    { ageS: 2, cacheStatus: "HIT", maxAgeS: 30, storedTs: Date.UTC(2026, 11, 3, 18, 38, 52) },
  );
  // First second after the copy was stored: no Age header at all.
  assert.equal(cacheInfo(h({ date: "Thu, 03 Dec 2026 18:38:52 GMT", "last-modified": "Thu, 03 Dec 2026 18:38:52 GMT", "cf-cache-status": "HIT" })).ageS, 0);
  assert.equal(cacheInfo(h({ age: "17", "cf-cache-status": "HIT" })).ageS, 17);
  assert.equal(cacheInfo(h({ "cf-cache-status": "EXPIRED" })).ageS, 0);
  assert.deepEqual(cacheInfo(h({ "cf-cache-status": "HIT" })), { ageS: null, cacheStatus: "HIT", maxAgeS: null, storedTs: null });
  assert.deepEqual(cacheInfo(h({})), { ageS: null, cacheStatus: null, maxAgeS: null, storedTs: null });
});

test("polymarket US quote time: the CDN's stored time when plausible, else receive time minus age, else receive time", () => {
  const recv = Date.UTC(2026, 11, 3, 18, 39, 5, 400);
  const stored = Date.UTC(2026, 11, 3, 18, 38, 52);
  assert.equal(quoteTs(recv, { ageS: 13, storedTs: stored }), stored);
  // Two reads of the same cached copy get the same quote time.
  assert.equal(quoteTs(recv + 9_000, { ageS: 22, storedTs: stored }), stored);
  // Server clock slightly ahead of ours: never later than the receive time.
  assert.equal(quoteTs(recv, { ageS: 0, storedTs: recv + 600 }), recv);
  // Implausible stamps (far future, or hours old) are ignored.
  assert.equal(quoteTs(recv, { ageS: 7, storedTs: recv + 60_000 }), recv - 7_000);
  assert.equal(quoteTs(recv, { ageS: null, storedTs: recv - 3_600_000 }), recv);
  assert.equal(quoteTs(recv, { ageS: 12, storedTs: null }), recv - 12_000);
  assert.equal(quoteTs(recv, { ageS: null, storedTs: null }), recv);
});

test("polymarket US fees: Θ × C × p × (1−p) per scenario; makers free", () => {
  const api = polymarketUsFeeModel();
  assert.ok(Math.abs(api.fee(0.5, 100, "taker") - 1.7375) < 1e-12); // published example: $1.74 max per 100 contracts
  assert.equal(api.fee(0.5, 100, "maker"), 0);
  assert.equal(api.fee(0.5, 0, "taker"), 0);
  assert.ok(Math.abs(polymarketUsFeeModel("api-rebate").fee(0.5, 100, "taker") - 0.52125) < 1e-12);
  assert.ok(Math.abs(polymarketUsFeeModel("app-tier1").fee(0.94, 1000, "taker") - 0.11 * 1000 * 0.94 * 0.06) < 1e-9);
});

// Regression tests for the findings of the 2026-12-03 independent review (reports/review-engine-fees.md).
test("ceilCents rounds up anything measurably above a whole cent, and still absorbs float noise", async () => {
  assert.equal(ceilCents(0.07 * 100 * 0.25), 1.75); // 1.7500000000000002 in floats
  assert.equal(ceilCents(0.0100004), 0.02);
  assert.equal(ceilCents(0.0000004), 0.01);
  assert.equal(ceilCents(0), 0);
});

test("fee models never return a negative fee for an out-of-range price", () => {
  const k = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
  const p = polymarketFeeModel({ feesEnabled: true, feeSchedule: { rate: 0.01, exponent: 1, takerOnly: true, rebateRate: 0 } });
  for (const price of [-0.05, 1.05]) {
    assert.equal(k.fee(price, 100, "taker"), 0);
    assert.equal(p.fee(price, 100, "taker"), 0);
    assert.equal(polymarketUsFeeModel().fee(price, 100, "taker"), 0);
  }
});

test("order fee: each fill at its own price; Kalshi rounds once per order", async () => {
  const { orderFee } = await import("./fees.js");
  const k = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1 });
  const fills = [{ price: 0.15, size: 100 }, { price: 0.488, size: 100 }];
  // 0.07 × 100 × (0.15 × 0.85 + 0.488 × 0.512) = 0.8925 + 1.748992 = 2.641492 → $2.65 (not $0.90 + $1.75).
  assert.equal(orderFee(k, fills), 2.65);
  assert.equal(k.fee(0.319, 200, "taker"), 3.05); // the same order charged at its average price
  const p = polymarketFeeModel({ feesEnabled: true, feeSchedule: { rate: 0.01, exponent: 1, takerOnly: true, rebateRate: 0 } });
  assert.ok(Math.abs(orderFee(p, fills) - (0.1275 + 0.24986)) < 1e-9);
  // A model without a per-fill rule falls back to the average price.
  assert.equal(orderFee({ venue: "kalshi", fee: (price, c) => price * c, notes: "" }, fills), 0.319 * 200);
});

test("polymarket historical taker rate: economics 0.05 before 2026-11-20 23:59 UTC, the live rate after", async () => {
  const { polymarketTakerRateAt, POLYMARKET_FEE_CHANGE_TS } = await import("./fees.js");
  const m = { feesEnabled: true, feeType: "economics_fees", feeSchedule: { rate: 0.01, exponent: 1, takerOnly: true, rebateRate: 0.25 } };
  assert.equal(polymarketTakerRateAt(m, POLYMARKET_FEE_CHANGE_TS - 1), 0.05);
  assert.equal(polymarketTakerRateAt(m, POLYMARKET_FEE_CHANGE_TS), 0.01);
  assert.equal(polymarketTakerRateAt({ ...m, feesEnabled: false }, 0), 0);
  assert.throws(() => polymarketTakerRateAt({ ...m, feeType: "something_new" }, 0), /no pre-2026-11-20/);
});
