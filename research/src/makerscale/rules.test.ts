import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assignPriceBand,
  classifyPeriod,
  classifyTradeSize,
  computeClusteredStats,
  evaluateTestSVerdict,
  eventTickerHash,
  isEligibleSeries,
  isSelectedInDiscovery,
  makerResultPerContract,
  parseTrade,
  selectEventsByHash,
  type EventAggregateInput,
  type SelectedCellConfirmation,
} from "./rules.js";
import { summarizeCalibrationCell, type CalibrationObs } from "../ideas-gemini/stats.js";

describe("makerscale rules: universe & periods", () => {
  it("filters series to quadratic non-Crypto only", () => {
    assert.equal(isEligibleSeries({ fee_type: "quadratic", category: "Sports" }), true);
    assert.equal(isEligibleSeries({ fee_type: "quadratic", category: "Commodities" }), true);
    assert.equal(isEligibleSeries({ fee_type: "quadratic", category: "Crypto" }), false);
    assert.equal(isEligibleSeries({ fee_type: "quadratic", category: "crypto" }), false);
    assert.equal(isEligibleSeries({ fee_type: "quadratic_with_maker_fees", category: "Sports" }), false);
    assert.equal(isEligibleSeries({ fee_type: "quadratic_with_combo_maker_fees", category: "Exotics" }), false);
  });

  it("classifies discovery and confirmation boundaries accurately", () => {
    assert.equal(classifyPeriod(Date.parse("2026-08-31T23:59:59Z")), null);
    assert.equal(classifyPeriod(Date.parse("2026-09-01T00:00:00Z")), "discovery");
    assert.equal(classifyPeriod(Date.parse("2026-10-31T23:59:59Z")), "discovery");
    assert.equal(classifyPeriod(Date.parse("2026-11-01T00:00:00Z")), "confirmation");
    assert.equal(classifyPeriod(Date.parse("2026-12-05T23:59:59Z")), "confirmation");
    assert.equal(classifyPeriod(Date.parse("2026-12-06T00:00:00Z")), null);
  });

  it("selects events by lowest SHA-1 hex digest deterministically", () => {
    const events = [
      { eventTicker: "KXTEST-A" },
      { eventTicker: "KXTEST-B" },
      { eventTicker: "KXTEST-C" },
      { eventTicker: "KXTEST-D" },
    ];
    const picked = selectEventsByHash(events, 2);
    assert.equal(picked.length, 2);
    assert.ok(picked[0].sha1 <= picked[1].sha1);
    const allHashes = events.map((e) => eventTickerHash(e.eventTicker)).sort();
    assert.equal(picked[0].sha1, allHashes[0]);
    assert.equal(picked[1].sha1, allHashes[1]);
  });
});

describe("makerscale rules: bands, sizes, maker P&L", () => {
  it("maps every integer cent 1..99 and sub-cent ticks symmetrically", () => {
    assert.equal(assignPriceBand(0), null);
    assert.equal(assignPriceBand(1), null);
    assert.equal(assignPriceBand(-0.01), null);
    assert.equal(assignPriceBand(0.001), "1-5");
    assert.equal(assignPriceBand(0.01), "1-5");
    assert.equal(assignPriceBand(0.05), "1-5");
    assert.equal(assignPriceBand(0.054), "1-5");
    assert.equal(assignPriceBand(0.056), "6-15");
    assert.equal(assignPriceBand(0.06), "6-15");
    assert.equal(assignPriceBand(0.15), "6-15");
    assert.equal(assignPriceBand(0.16), "16-35");
    assert.equal(assignPriceBand(0.35), "16-35");
    assert.equal(assignPriceBand(0.36), "36-64");
    assert.equal(assignPriceBand(0.50), "36-64");
    assert.equal(assignPriceBand(0.64), "36-64");
    assert.equal(assignPriceBand(0.65), "65-84");
    assert.equal(assignPriceBand(0.84), "65-84");
    assert.equal(assignPriceBand(0.85), "85-94");
    assert.equal(assignPriceBand(0.94), "85-94");
    assert.equal(assignPriceBand(0.95), "95-99");
    assert.equal(assignPriceBand(0.99), "95-99");
    assert.equal(assignPriceBand(0.999), "95-99");
  });

  it("computes maker result per contract with correct sign for YES and NO takers", () => {
    // Taker buys YES at $0.05, YES loses => maker wins +$0.05
    assert.ok(Math.abs(makerResultPerContract(0.05, "yes", "no") - 0.05) < 1e-12);
    // Taker buys YES at $0.05, YES wins => maker loses -$0.95
    assert.ok(Math.abs(makerResultPerContract(0.05, "yes", "yes") - -0.95) < 1e-12);
    // Taker buys NO at $0.10, NO loses (market YES) => maker wins +$0.10
    assert.ok(Math.abs(makerResultPerContract(0.10, "no", "yes") - 0.10) < 1e-12);
    // Taker buys NO at $0.10, NO wins (market NO) => maker loses -$0.90
    assert.ok(Math.abs(makerResultPerContract(0.10, "no", "no") - -0.90) < 1e-12);
  });

  it("parses raw Kalshi trades and classifies 500+ vs smaller trades", () => {
    const t = parseTrade({
      taker_side: "no",
      yes_price_dollars: "0.9200",
      no_price_dollars: "0.0800",
      count_fp: "500.00",
    });
    assert.deepEqual(t, { takerSide: "no", takerPrice: 0.08, contracts: 500 });
    assert.equal(classifyTradeSize(499.99), "small");
    assert.equal(classifyTradeSize(500), "large");
    assert.equal(parseTrade({ taker_side: "yes", yes_price_dollars: "0.00", count_fp: "10" }), null);
  });
});

describe("makerscale rules: event-clustered stats & verdict", () => {
  it("matches summarizeCalibrationCell event-clustered SE and t-stat exactly", () => {
    // Construct observations across 4 events with unequal weights (1, 2, 3, 4 contracts)
    // Remember: summarizeCalibrationCell computes taker net = won - price - fee,
    // while maker result = price - won = -taker net (at fee = 0).
    const obs: CalibrationObs[] = [
      { clusterId: "EV1", marketId: "M1", price: 0.10, fee: 0, won: false },
      { clusterId: "EV2", marketId: "M2", price: 0.10, fee: 0, won: false },
      { clusterId: "EV2", marketId: "M2", price: 0.10, fee: 0, won: false },
      { clusterId: "EV3", marketId: "M3", price: 0.12, fee: 0, won: false },
      { clusterId: "EV3", marketId: "M3", price: 0.12, fee: 0, won: false },
      { clusterId: "EV3", marketId: "M3", price: 0.12, fee: 0, won: false },
      { clusterId: "EV4", marketId: "M4", price: 0.15, fee: 0, won: true },
      { clusterId: "EV4", marketId: "M4", price: 0.15, fee: 0, won: false },
      { clusterId: "EV4", marketId: "M4", price: 0.15, fee: 0, won: false },
      { clusterId: "EV4", marketId: "M4", price: 0.15, fee: 0, won: false },
    ];
    const ref = summarizeCalibrationCell(obs)!;

    // Feed same data split across two inputs for EV4 to verify event deduplication/pooling!
    const inputs: EventAggregateInput[] = [
      { eventTicker: "EV1", trades: 1, contracts: 1, makerPnlUsd: 0.10, takerNotionalUsd: 0.10, takerWinContracts: 0 },
      { eventTicker: "EV2", trades: 2, contracts: 2, makerPnlUsd: 0.20, takerNotionalUsd: 0.20, takerWinContracts: 0 },
      { eventTicker: "EV3", trades: 3, contracts: 3, makerPnlUsd: 0.36, takerNotionalUsd: 0.36, takerWinContracts: 0 },
      { eventTicker: "EV4", trades: 1, contracts: 1, makerPnlUsd: -0.85, takerNotionalUsd: 0.15, takerWinContracts: 1 },
      { eventTicker: "EV4", trades: 3, contracts: 3, makerPnlUsd: 0.45, takerNotionalUsd: 0.45, takerWinContracts: 0 },
    ];
    const got = computeClusteredStats(inputs);

    assert.equal(got.events, ref.clusters);
    assert.equal(got.contracts, ref.n);
    assert.ok(Math.abs(got.meanDollars - -ref.meanNet) < 1e-12);
    assert.ok(Math.abs(got.clusterSeDollars - ref.clusterSe) < 1e-12);
    assert.ok(Math.abs(got.tStat - -ref.tStat) < 1e-12);
    assert.ok(Math.abs(got.avgTakerPriceCents - ref.avgPrice * 100) < 1e-12);
    assert.ok(Math.abs(got.takerWinRate - ref.winRate) < 1e-12);
  });

  it("applies discovery selection thresholds strictly", () => {
    const makeEvents = (nEvents: number, ctPerEv: number, pnlPerCt: number, jitter = 0.002): EventAggregateInput[] =>
      Array.from({ length: nEvents }, (_, i) => ({
        eventTicker: `EV-${i}`,
        trades: 10,
        contracts: ctPerEv,
        makerPnlUsd: ctPerEv * (pnlPerCt + (i % 2 === 0 ? jitter : -jitter)),
      }));

    // Meets all: 20 events, 5000 contracts, mean 1.5c, high t
    const good = computeClusteredStats(makeEvents(20, 250, 0.015, 0.002));
    assert.equal(isSelectedInDiscovery(good), true);

    // Fails event count (19 < 20)
    const tooFewEvents = computeClusteredStats(makeEvents(19, 300, 0.02, 0.002));
    assert.equal(isSelectedInDiscovery(tooFewEvents), false);

    // Fails contract count (4990 < 5000)
    const tooFewContracts = computeClusteredStats(makeEvents(20, 249, 0.02, 0.002));
    assert.equal(isSelectedInDiscovery(tooFewContracts), false);

    // Fails mean (0.9c < 1.0c)
    const lowMean = computeClusteredStats(makeEvents(25, 300, 0.009, 0.001));
    assert.equal(isSelectedInDiscovery(lowMean), false);

    // Fails t-stat (high variance => t < 2.0)
    const lowT = computeClusteredStats(makeEvents(20, 300, 0.012, 0.05));
    assert.ok(lowT.tStat < 2.0);
    assert.equal(isSelectedInDiscovery(lowT), false);
  });

  it("evaluates confirmation PASS/FAIL verdict correctly", () => {
    const empty = computeClusteredStats([]);
    const vEmpty = evaluateTestSVerdict([], empty);
    assert.equal(vEmpty.passed, false);
    assert.equal(vEmpty.verdict, "FAIL");

    const posStats = computeClusteredStats(
      Array.from({ length: 20 }, (_, i) => ({
        eventTicker: `C-${i}`,
        trades: 5,
        contracts: 300,
        makerPnlUsd: 300 * (0.02 + (i % 2 === 0 ? 0.003 : -0.003)),
      })),
    );
    const negStats = computeClusteredStats(
      Array.from({ length: 20 }, (_, i) => ({
        eventTicker: `N-${i}`,
        trades: 5,
        contracts: 100,
        makerPnlUsd: 100 * (-0.005 + (i % 2 === 0 ? 0.001 : -0.001)),
      })),
    );

    const cellsPass: SelectedCellConfirmation[] = [
      { series: "S1", band: "1-5", discovery: posStats, confirmation: posStats },
      { series: "S2", band: "6-15", discovery: posStats, confirmation: negStats },
    ];
    // 1 of 2 positive = 50% (meets >= half), pooled positive with high t
    const vPass = evaluateTestSVerdict(cellsPass, posStats);
    assert.equal(vPass.passed, true);
    assert.equal(vPass.verdict, "PASS");

    // 1 of 3 positive = 33% (fails >= half even if pooled is strong!)
    const cellsFailHalf: SelectedCellConfirmation[] = [
      { series: "S1", band: "1-5", discovery: posStats, confirmation: posStats },
      { series: "S2", band: "6-15", discovery: posStats, confirmation: negStats },
      { series: "S3", band: "1-5", discovery: posStats, confirmation: negStats },
    ];
    const vFailHalf = evaluateTestSVerdict(cellsFailHalf, posStats);
    assert.equal(vFailHalf.passed, false);
    assert.equal(vFailHalf.meetsHalfPositive, false);
  });
});
