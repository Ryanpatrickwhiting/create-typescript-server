import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  wilsonBounds,
  summarizeCalibrationCell,
  checkFrechetBounds,
  checkImplicationBound,
  kalshiUnitTakerFee,
  kalshiOrderTakerFee,
  simpleAnnualized,
} from "./stats.js";

describe("ideas-gemini stats & bounds", () => {
  it("computes Wilson bounds cleanly including 0% and 100% win rates", () => {
    const allWin = wilsonBounds(50, 50);
    assert.ok(allWin.lower > 0.92 && allWin.lower < 0.94, `expected ~0.929, got ${allWin.lower}`);
    assert.equal(allWin.upper, 1);

    const allLose = wilsonBounds(0, 50);
    assert.equal(allLose.lower, 0);
    assert.ok(allLose.upper > 0.06 && allLose.upper < 0.08);

    const half = wilsonBounds(50, 100);
    assert.ok(Math.abs(half.lower - 0.4038) < 0.002);
    assert.ok(Math.abs(half.upper - 0.5962) < 0.002);
  });

  it("clusters calibration standard errors by event clusterId", () => {
    // 10 clusters, 2 identical markets per cluster: 9 win, 1 loses, price 0.80, fee 0.0112
    const fee = kalshiUnitTakerFee(0.8);
    const obs = [];
    for (let c = 0; c < 10; c++) {
      const won = c < 9;
      obs.push({ clusterId: `ev-${c}`, marketId: `m-${c}-1`, price: 0.8, fee, won });
      obs.push({ clusterId: `ev-${c}`, marketId: `m-${c}-2`, price: 0.8, fee, won });
    }
    const st = summarizeCalibrationCell(obs)!;
    assert.equal(st.n, 20);
    assert.equal(st.markets, 20);
    assert.equal(st.clusters, 10);
    assert.ok(Math.abs(st.winRate - 0.9) < 1e-9);
    // With 10 clusters and 9 wins (all obs in cluster identical), SE of proportion is sqrt(0.9*0.1/9) = 0.1
    assert.ok(Math.abs(st.clusterSe - 0.1) < 1e-6, `expected clusterSe=0.1, got ${st.clusterSe}`);
    // Wilson lower bound uses k=10 clusters, NOT n=20 obs!
    const expectedLb = wilsonBounds(9, 10).lower;
    assert.ok(Math.abs(st.wilsonLower - expectedLb) < 1e-9);
  });

  it("evaluates Fréchet upper and lower bounds for multi-leg parlays", () => {
    // Upper violation: comboBid=0.50 > leg2.ask=0.40 -> gross=+0.10
    const u = checkFrechetBounds(0.50, 0.52, [
      { ticker: "LEG1", bid: 0.70, ask: 0.72 },
      { ticker: "LEG2", bid: 0.38, ask: 0.40 },
    ]);
    assert.equal(u.cheapestLegTicker, "LEG2");
    assert.ok(Math.abs(u.upperGross - 0.10) < 1e-9);
    const expectedUpperFee = kalshiUnitTakerFee(0.50) + kalshiUnitTakerFee(0.40);
    assert.ok(Math.abs(u.upperNet - (0.10 - expectedUpperFee)) < 1e-9);

    // Lower violation: legs at bid 0.80 and 0.85 => lower bound 0.65; comboAsk = 0.55 -> gross = +0.10
    const l = checkFrechetBounds(0.53, 0.55, [
      { ticker: "LEG1", bid: 0.80, ask: 0.82 },
      { ticker: "LEG2", bid: 0.85, ask: 0.87 },
    ]);
    assert.ok(Math.abs(l.lowerGross - 0.10) < 1e-9);
    const expectedLowerFee = kalshiUnitTakerFee(0.55) + kalshiUnitTakerFee(0.20) + kalshiUnitTakerFee(0.15);
    assert.ok(Math.abs(l.lowerNet - (0.10 - expectedLowerFee)) < 1e-9);
  });

  it("evaluates implication bound A => B and order fee rounding", () => {
    const imp = checkImplicationBound(0.40, 0.30);
    assert.ok(Math.abs(imp.gross - 0.10) < 1e-9);
    const expectedFee = kalshiUnitTakerFee(0.60) + kalshiUnitTakerFee(0.30);
    assert.ok(Math.abs(imp.fee - expectedFee) < 1e-9);
    assert.ok(Math.abs(imp.net - (0.10 - expectedFee)) < 1e-9);

    assert.equal(kalshiOrderTakerFee(0.5, 100, 1), 1.75);
    assert.equal(kalshiOrderTakerFee(0.5, 100, 0.5), 0.88);
    assert.equal(kalshiOrderTakerFee(0.5, 100, 0), 0);
    assert.ok(Math.abs(simpleAnnualized(0.01, 0.99, 7) - (0.01 / 0.99) * (365 / 7)) < 1e-9);
  });
});
