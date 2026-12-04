import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  evalPredictItArb,
  forecastExOrderFee,
  geminiTitanOrderFee,
  kalshiOrderFee,
  walkCrossVenueArb,
} from "./fees.js";

describe("venues-gemini fee and cross-venue arb models", () => {
  it("computes Gemini Titan quadratic taker & maker fees rounded up to the cent", () => {
    // 100 contracts at 0.50: taker = 0.07 * 100 * 0.25 = $1.75; maker = 0.0175 * 100 * 0.25 = $0.4375 -> $0.44
    assert.equal(geminiTitanOrderFee([{ price: 0.5, size: 100 }], "taker"), 1.75);
    assert.equal(geminiTitanOrderFee([{ price: 0.5, size: 100 }], "maker"), 0.44);
    assert.equal(geminiTitanOrderFee([{ price: 0.99, size: 10 }], "taker"), 0.01);
  });

  it("computes Kalshi order fees with multiplier and maker flag", () => {
    assert.equal(kalshiOrderFee([{ price: 0.5, size: 100 }], 1, "taker"), 1.75);
    assert.equal(kalshiOrderFee([{ price: 0.5, size: 100 }], 0, "taker"), 0);
    assert.equal(kalshiOrderFee([{ price: 0.5, size: 100 }], 1, "maker", false), 0);
    assert.equal(kalshiOrderFee([{ price: 0.5, size: 100 }], 1, "maker", true), 0.44);
  });

  it("computes ForecastEx flat $0.01/contract exchange fee", () => {
    assert.equal(forecastExOrderFee(250), 2.5);
    assert.equal(forecastExOrderFee(100, 0.01), 2.0);
  });

  it("walks two cross-venue books and stops before unprofitable depth", () => {
    // Venue A YES asks: 0.40 x 500, 0.55 x 500
    // Venue B YES bids: 0.50 x 300 (NO ask 0.50), 0.42 x 500 (NO ask 0.58)
    // Level 1: 0.40 + 0.50 = 0.90 (10c gross edge) for 300 contracts -> profitable
    // Level 2: 0.40 + 0.58 = 0.98 (2c gross edge) vs fees (~1.68c + 1.71c = 3.39c) -> net negative, stops at 300!
    const res = walkCrossVenueArb({
      asksA: [{ price: 0.4, size: 500 }, { price: 0.55, size: 500 }],
      bidsA: [{ price: 0.38, size: 500 }],
      asksB: [{ price: 0.52, size: 500 }],
      bidsB: [{ price: 0.5, size: 300 }, { price: 0.42, size: 500 }],
      feeA: (f) => kalshiOrderFee(f, 1, "taker"),
      feeB: (f) => geminiTitanOrderFee(f, "taker"),
      daysToExpiry: 30,
    });
    assert.equal(res.best.direction, "buyA_yes_buyB_no");
    assert.equal(res.best.contracts, 300);
    // Gross = 300 * 0.10 = $30.00; feeA = ceil(0.07*300*0.24)=$5.04; feeB = ceil(0.07*300*0.25)=$5.25; net = $19.71
    assert.ok(Math.abs(res.best.grossProfit - 30) < 1e-6);
    assert.equal(res.best.feeA, 5.04);
    assert.equal(res.best.feeB, 5.25);
    assert.ok(Math.abs(res.best.netProfit - 19.71) < 1e-6);
  });

  it("computes PredictIt asymmetric 10% profit-only hedge exact state-invariant payoff", () => {
    // Buy PI YES at 0.80 (profit fee if PI wins = 0.10*0.20 = 0.02 -> payout h = 0.98)
    // Buy Kalshi NO at 0.14 (Kalshi fee = 0.07*0.14*0.86 = 0.008428 -> all-in 0.148428)
    const r = evalPredictItArb({
      direction: "buyPI_yes_buyOther_no",
      piPrice: 0.8,
      otherPrice: 0.14,
      otherFeeRate: 0.07,
      piCapDollars: 3500,
      daysToExpiry: 365,
    });
    assert.ok(Math.abs(r.optimalHedgeRatio - 0.98) < 1e-9);
    const costPerShare = 0.8 + 0.98 * (0.14 + 0.07 * 0.14 * 0.86);
    // State 1 (PI wins): 0.98 - costPerShare; State 2 (Other wins): 0.98 - costPerShare
    assert.ok(Math.abs(r.netProfitPerPiShareOptimal - (0.98 - costPerShare)) < 1e-9);
    assert.ok(r.netProfitPerPiShareOptimal > 0.03);
    assert.equal(r.maxPiSharesAtCap, 4375);
  });
});
