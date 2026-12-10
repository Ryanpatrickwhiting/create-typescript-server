import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  kalshiTakerFee,
  novigTakerFee,
  novigFeeCoefficient,
  evaluatePairLock,
  evaluateConfirmation,
  parseNovigBook,
  parseKalshiBook,
  type BookReading,
  type NovigFeeObject,
  type TwoOutcomeBook,
} from "./lock.js";

const STD_FEE: NovigFeeObject = {
  preGame: { coefficient: "0.03" },
  live: { coefficient: "0.06" },
  coefficient: "0.06",
};

describe("fee functions", () => {
  it("rounds Kalshi taker fee up to the cent on the order without float artifacts", () => {
    // 0.07 * 0.5 * 0.5 * 1 = 0.0175 -> rounds up to $0.02
    assert.equal(kalshiTakerFee(0.5, 1), 0.02);
    // 0.07 * 0.5 * 0.5 * 4 = 0.0700 -> exact $0.07 (must NOT ceil to 0.08)
    assert.equal(kalshiTakerFee(0.5, 4), 0.07);
    // 0.07 * 0.5 * 0.5 * 100 = 1.75 -> exact $1.75
    assert.equal(kalshiTakerFee(0.5, 100), 1.75);
    // 0.07 * 0.5 * 0.5 * 10 = 0.175 -> rounds up to $0.18
    assert.equal(kalshiTakerFee(0.5, 10), 0.18);
    // 0.07 * 0.1 * 0.9 * 1 = 0.0063 -> rounds up to $0.01
    assert.equal(kalshiTakerFee(0.1, 1), 0.01);
    // 0.07 * 0.2 * 0.8 * 10 = 0.112 -> rounds up to $0.12
    assert.equal(kalshiTakerFee(0.2, 10), 0.12);
  });

  it("reads Novig coefficient from market fee object and status (exact, live vs pregame)", () => {
    assert.equal(novigFeeCoefficient(STD_FEE, "OPEN_PREGAME"), 0.03);
    assert.equal(novigFeeCoefficient(STD_FEE, "OPEN_INGAME"), 0.06);
    // Ambiguous/unknown status conservatively takes the higher live coefficient
    assert.equal(novigFeeCoefficient(STD_FEE, "UNKNOWN"), 0.06);
    assert.equal(novigFeeCoefficient(STD_FEE, null), 0.06);

    // Exact unrounded fee: 0.03 * 0.5 * 0.5 * 1 = 0.0075
    assert.ok(Math.abs(novigTakerFee(0.5, 1, 0.03) - 0.0075) < 1e-12);
    // Live fee: 0.06 * 0.5 * 0.5 * 100 = 1.50
    assert.ok(Math.abs(novigTakerFee(0.5, 100, 0.06) - 1.5) < 1e-12);
  });
});

describe("lock evaluation", () => {
  it("detects Direction A: buy Team 0 on Novig + buy Team 1 (NO) on Kalshi", () => {
    // Novig: Team 1 bid = 0.55 => Team 0 ask = 0.45 (qty 100)
    // Kalshi: Team 0 (YES) bid = 0.50 => Team 1 (NO) ask = 0.50 (qty 80)
    // Gross pair cost = 0.45 + 0.50 = 0.95 (5c gross edge)
    // Fees on 80 contracts pregame:
    //   Novig: 0.03 * 0.45 * 0.55 * 80 = 0.594
    //   Kalshi: ceil(0.07 * 0.50 * 0.50 * 80 * 100)/100 = ceil(140)/100 = 1.40
    //   Total cost = 80 * 0.95 + 0.594 + 1.40 = 76 + 1.994 = 77.994
    //   Net profit = 80 - 77.994 = 2.006
    const novig: TwoOutcomeBook = {
      team0Bids: [{ price: 0.44, qty: 100 }],
      team1Bids: [{ price: 0.55, qty: 100 }],
    };
    const kalshi: TwoOutcomeBook = {
      team0Bids: [{ price: 0.50, qty: 80 }],
      team1Bids: [{ price: 0.48, qty: 80 }],
    };

    const res = evaluatePairLock(novig, kalshi, STD_FEE, "OPEN_PREGAME");
    assert.equal(res.dirA.isLock, true);
    assert.equal(res.dirB.isLock, false);
    assert.equal(res.bestLock?.direction, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(res.dirA.size, 80);
    assert.ok(Math.abs(res.dirA.novigFee - 0.594) < 1e-9);
    assert.equal(res.dirA.kalshiFee, 1.4);
    assert.ok(Math.abs(res.dirA.netProfit - 2.006) < 1e-9);
  });

  it("detects Direction B: buy Team 0 (YES) on Kalshi + buy Team 1 on Novig", () => {
    // Kalshi: Team 1 (NO) bid = 0.60 => Team 0 (YES) ask = 0.40 (qty 50)
    // Novig: Team 0 bid = 0.45 => Team 1 ask = 0.55 (qty 60)
    // Gross pair cost = 0.40 + 0.55 = 0.95 (5c gross edge)
    // Fees on 50 contracts pregame:
    //   Novig: 0.03 * 0.55 * 0.45 * 50 = 0.37125
    //   Kalshi: ceil(0.07 * 0.40 * 0.60 * 50 * 100)/100 = ceil(84)/100 = 0.84
    //   Net profit = 50 - (47.5 + 0.37125 + 0.84) = 1.28875
    const novig: TwoOutcomeBook = {
      team0Bids: [{ price: 0.45, qty: 60 }],
      team1Bids: [{ price: 0.54, qty: 60 }],
    };
    const kalshi: TwoOutcomeBook = {
      team0Bids: [{ price: 0.39, qty: 50 }],
      team1Bids: [{ price: 0.60, qty: 50 }],
    };

    const res = evaluatePairLock(novig, kalshi, STD_FEE, "OPEN_PREGAME");
    assert.equal(res.dirA.isLock, false);
    assert.equal(res.dirB.isLock, true);
    assert.equal(res.bestLock?.direction, "BUY_KALSHI_T0_NOVIG_T1");
    assert.equal(res.dirB.size, 50);
    assert.ok(Math.abs(res.dirB.novigFee - 0.37125) < 1e-9);
    assert.equal(res.dirB.kalshiFee, 0.84);
    assert.ok(Math.abs(res.dirB.netProfit - 1.28875) < 1e-9);
  });

  it("turns a gross cross into no lock when fees exceed the gross edge", () => {
    // Gross pair cost = 0.49 + 0.49 = 0.98 (2.0c gross edge)
    // Pregame fees at 0.49: Novig ~0.75c + Kalshi ~1.75c = ~2.50c > 2.0c => NO LOCK
    const novig: TwoOutcomeBook = {
      team0Bids: [{ price: 0.48, qty: 200 }],
      team1Bids: [{ price: 0.51, qty: 200 }], // Team 0 ask = 0.49
    };
    const kalshi: TwoOutcomeBook = {
      team0Bids: [{ price: 0.51, qty: 200 }], // Team 1 ask = 0.49
      team1Bids: [{ price: 0.48, qty: 200 }],
    };

    const res = evaluatePairLock(novig, kalshi, STD_FEE, "OPEN_PREGAME");
    assert.equal(res.hasGrossCross, true);
    assert.equal(res.smallestGrossPairCost, 0.98);
    assert.equal(res.dirA.isLock, false);
    assert.equal(res.dirB.isLock, false);
    assert.equal(res.bestLock, null);
  });

  it("applies Kalshi cent rounding so tiny orders that fail after rounding are not locks", () => {
    // Gross edge = 2.6c at pN=0.474, pK=0.50 -> unrounded fees = 0.748c + 1.75c = 2.498c (+0.102c/ct)
    // For qty = 1: gross = 2.6c, Novig fee = 0.748c, Kalshi fee = ceil(1.75c) = 2.0c -> total fee 2.748c > 2.6c => NO LOCK
    // For qty = 4: gross = 10.4c, Novig fee = 2.992c, Kalshi fee = ceil(7.0c) = 7.0c -> net = +0.408c => LOCK
    const novigSmall: TwoOutcomeBook = {
      team0Bids: [],
      team1Bids: [{ price: 0.526, qty: 1 }], // Team 0 ask = 0.474
    };
    const kalshiSmall: TwoOutcomeBook = {
      team0Bids: [{ price: 0.50, qty: 1 }], // Team 1 ask = 0.50
      team1Bids: [],
    };
    const res1 = evaluatePairLock(novigSmall, kalshiSmall, STD_FEE, "OPEN_PREGAME");
    assert.equal(res1.dirA.isLock, false);

    const novigFour: TwoOutcomeBook = {
      team0Bids: [],
      team1Bids: [{ price: 0.526, qty: 4 }],
    };
    const kalshiFour: TwoOutcomeBook = {
      team0Bids: [{ price: 0.50, qty: 4 }],
      team1Bids: [],
    };
    const res4 = evaluatePairLock(novigFour, kalshiFour, STD_FEE, "OPEN_PREGAME");
    assert.equal(res4.dirA.isLock, true);
    assert.equal(res4.dirA.size, 4);
    assert.equal(res4.dirA.kalshiFee, 0.07);
  });

  it("uses the live coefficient (0.06) during OPEN_INGAME, killing a marginal pregame lock", () => {
    // Gross edge = 3.0c: pN = 0.47, pK = 0.50 (qty 100)
    // Pregame (0.03): Novig fee = 0.03*0.47*0.53*100 = 0.7473, Kalshi = 1.75 -> total 2.4973 < 3.00 => LOCK (+0.5027)
    // Live (0.06):    Novig fee = 0.06*0.47*0.53*100 = 1.4946, Kalshi = 1.75 -> total 3.2446 > 3.00 => NO LOCK
    const novig: TwoOutcomeBook = {
      team0Bids: [],
      team1Bids: [{ price: 0.53, qty: 100 }], // Team 0 ask = 0.47
    };
    const kalshi: TwoOutcomeBook = {
      team0Bids: [{ price: 0.50, qty: 100 }], // Team 1 ask = 0.50
      team1Bids: [],
    };

    const pre = evaluatePairLock(novig, kalshi, STD_FEE, "OPEN_PREGAME");
    assert.equal(pre.novigCoeff, 0.03);
    assert.equal(pre.dirA.isLock, true);
    assert.ok(Math.abs(pre.dirA.netProfit - 0.5027) < 1e-9);

    const live = evaluatePairLock(novig, kalshi, STD_FEE, "OPEN_INGAME");
    assert.equal(live.novigCoeff, 0.06);
    assert.equal(live.dirA.isLock, false);
    assert.equal(live.bestLock, null);
  });

  it("walks two levels of depth and stops before an unprofitable third level", () => {
    // Direction A:
    // Novig Team 0 asks: 0.40 (qty 30), 0.43 (qty 40), 0.48 (qty 100)
    //   -> Novig team1Bids: 0.60 (30), 0.57 (40), 0.52 (100)
    // Kalshi Team 1 asks: 0.50 (qty 50), 0.53 (qty 50)
    //   -> Kalshi team0Bids: 0.50 (50), 0.47 (50)
    // Segments:
    //   1) (pN=0.40, pK=0.50, qty=30): gross=0.90, mCost~0.9247 < 1.0 (KEEP)
    //   2) (pN=0.43, pK=0.50, qty=20): gross=0.93, mCost~0.95485 < 1.0 (KEEP)
    //   3) (pN=0.43, pK=0.53, qty=20): gross=0.96, mCost~0.9848 < 1.0 (KEEP)
    //   4) (pN=0.48, pK=0.53, qty=30): gross=1.01 > 1.0 (STOP!)
    // Total size = 30 + 20 + 20 = 70 contracts (50 at Kalshi 0.50, 20 at Kalshi 0.53).
    const novig: TwoOutcomeBook = {
      team0Bids: [],
      team1Bids: [
        { price: 0.60, qty: 30 },
        { price: 0.57, qty: 40 },
        { price: 0.52, qty: 100 },
      ],
    };
    const kalshi: TwoOutcomeBook = {
      team0Bids: [
        { price: 0.50, qty: 50 },
        { price: 0.47, qty: 50 },
      ],
      team1Bids: [],
    };

    const res = evaluatePairLock(novig, kalshi, STD_FEE, "OPEN_PREGAME");
    assert.equal(res.dirA.isLock, true);
    assert.equal(res.dirA.size, 70);
    assert.equal(res.dirA.fills.length, 3);
    assert.deepEqual(res.dirA.fills, [
      { pNovig: 0.4, pKalshi: 0.5, qty: 30 },
      { pNovig: 0.43, pKalshi: 0.5, qty: 20 },
      { pNovig: 0.43, pKalshi: 0.53, qty: 20 },
    ]);

    // Check exact arithmetic:
    const expectedNovigPrincipal = 30 * 0.4 + 40 * 0.43; // 12 + 17.2 = 29.2
    const expectedKalshiPrincipal = 50 * 0.5 + 20 * 0.53; // 25 + 10.6 = 35.6
    const expectedNovigFee =
      0.03 * 0.4 * 0.6 * 30 + 0.03 * 0.43 * 0.57 * 40;
    const expectedKalshiFee = kalshiTakerFee(0.5, 50) + kalshiTakerFee(0.53, 20);
    assert.ok(Math.abs(res.dirA.novigPrincipal - expectedNovigPrincipal) < 1e-9);
    assert.ok(Math.abs(res.dirA.kalshiPrincipal - expectedKalshiPrincipal) < 1e-9);
    assert.ok(Math.abs(res.dirA.novigFee - expectedNovigFee) < 1e-9);
    assert.ok(Math.abs(res.dirA.kalshiFee - expectedKalshiFee) < 1e-9);
    assert.ok(
      Math.abs(
        res.dirA.netProfit -
          (70 - expectedNovigPrincipal - expectedKalshiPrincipal - expectedNovigFee - expectedKalshiFee)
      ) < 1e-9
    );
  });

  it("parses raw Novig (qty/100) and Kalshi (orderbook_fp) payloads accurately", () => {
    const rawNovig = {
      seq: 42807,
      orders: {
        outA: [{ price: "0.635", qty: 5193006 }],
        outB: [
          { price: "0.360", qty: 300000 },
          { price: "0.360", qty: 247878 },
        ],
      },
    };
    const parsedN = parseNovigBook(rawNovig, "outA", "outB");
    assert.equal(parsedN.seq, 42807);
    assert.deepEqual(parsedN.book.team0Bids, [{ price: 0.635, qty: 51930.06 }]);
    assert.deepEqual(parsedN.book.team1Bids, [{ price: 0.36, qty: 5478.78 }]);

    const rawKalshi = {
      orderbook_fp: {
        yes_dollars: [
          ["0.6200", "100.00"],
          ["0.6300", "53833.60"],
        ],
        no_dollars: [["0.3600", "87164.20"]],
      },
    };
    const parsedK = parseKalshiBook(rawKalshi);
    assert.deepEqual(parsedK.team0Bids, [
      { price: 0.63, qty: 53833.6 },
      { price: 0.62, qty: 100 },
    ]);
    assert.deepEqual(parsedK.team1Bids, [{ price: 0.36, qty: 87164.2 }]);
  });
});

describe("confirmation rule", () => {
  const lockedNovig: TwoOutcomeBook = {
    team0Bids: [],
    team1Bids: [{ price: 0.60, qty: 500 }], // Team 0 ask = 0.40
  };
  const lockedKalshi: TwoOutcomeBook = {
    team0Bids: [{ price: 0.50, qty: 500 }], // Team 1 ask = 0.50
    team1Bids: [],
  };
  const smallerKalshi: TwoOutcomeBook = {
    team0Bids: [{ price: 0.50, qty: 100 }], // Shrunk from 500 to 100
    team1Bids: [],
  };
  const goneKalshi: TwoOutcomeBook = {
    team0Bids: [{ price: 0.40, qty: 500 }], // Team 1 ask = 0.60 -> gross = 1.00, no lock
    team1Bids: [],
  };

  const baseT = 1_700_000_000_000;

  it("confirms when seq advances 6-20s later and uses ONLY read2 prices and sizes", () => {
    const read1: BookReading = {
      receivedAtMs: baseT,
      novigSeq: 100,
      novigBook: lockedNovig,
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const read2: BookReading = {
      receivedAtMs: baseT + 10_000,
      novigSeq: 101,
      novigBook: lockedNovig,
      kalshiBook: smallerKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };

    const res = evaluateConfirmation(read1, read2, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(res.confirmed, true);
    assert.equal(res.freshness.reason, "seq_advanced");
    // Must use read2's 100 contracts, NOT read1's 500!
    assert.equal(res.confirmedSize, 100);
    // 100 - (40 + 50 + 0.03*0.4*0.6*100 + 1.75) = 10 - (0.72 + 1.75) = 7.53
    assert.ok(Math.abs(res.confirmedNetProfit - 7.53) < 1e-9);
  });

  it("rejects a lock that is gone at the second reading", () => {
    const read1: BookReading = {
      receivedAtMs: baseT,
      novigSeq: 100,
      novigBook: lockedNovig,
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const read2: BookReading = {
      receivedAtMs: baseT + 12_000,
      novigSeq: 105,
      novigBook: lockedNovig,
      kalshiBook: goneKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };

    const res = evaluateConfirmation(read1, read2, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(res.confirmed, false);
    assert.equal(res.reason, "lock_gone_at_read2");
    assert.equal(res.confirmedSize, 0);
    assert.equal(res.confirmedNetProfit, 0);
  });

  it("rejects a stale Novig book (unchanged seq within cache window, stale Age, STALE header, or seq regressed)", () => {
    const read1: BookReading = {
      receivedAtMs: baseT,
      novigSeq: 100,
      novigBook: lockedNovig,
      novigHeaders: { cacheControl: "public, max-age=5, stale-while-revalidate=5", dateMs: baseT },
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };

    // Case 1: seq unchanged at 8s (< 10s cache window) with no MISS/Age header
    const staleWithinWindow: BookReading = {
      receivedAtMs: baseT + 8_000,
      novigSeq: 100,
      novigBook: lockedNovig,
      novigHeaders: { cacheControl: "public, max-age=5, stale-while-revalidate=5", dateMs: baseT + 8_000 },
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const r1 = evaluateConfirmation(read1, staleWithinWindow, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(r1.confirmed, false);
    assert.equal(r1.freshness.fresh, false);
    assert.equal(r1.freshness.reason, "unchanged_within_cache_window");

    // Case 2: seq unchanged at 12s, but Age header says cached 15s ago (predates read1)
    const staleByAge: BookReading = {
      receivedAtMs: baseT + 12_000,
      novigSeq: 100,
      novigBook: lockedNovig,
      novigHeaders: { ageSeconds: 15 },
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const r2 = evaluateConfirmation(read1, staleByAge, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(r2.confirmed, false);
    assert.equal(r2.freshness.reason, "age_predates_read1");

    // Case 3: seq unchanged at 12s, Cache-Status STALE
    const staleHeader: BookReading = {
      receivedAtMs: baseT + 12_000,
      novigSeq: 100,
      novigBook: lockedNovig,
      novigHeaders: { cacheStatus: "STALE" },
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const r3 = evaluateConfirmation(read1, staleHeader, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(r3.confirmed, false);
    assert.equal(r3.freshness.reason, "cache_status_stale");

    // Case 4: seq regressed (hit an older edge cache node)
    const regressed: BookReading = {
      receivedAtMs: baseT + 12_000,
      novigSeq: 99,
      novigBook: lockedNovig,
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const r4 = evaluateConfirmation(read1, regressed, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(r4.confirmed, false);
    assert.equal(r4.freshness.reason, "seq_regressed");

    // Case 5: seq unchanged at 12s (> 10s cache window) with advanced Date header -> fresh unchanged read!
    const freshUnchanged: BookReading = {
      receivedAtMs: baseT + 12_000,
      novigSeq: 100,
      novigBook: lockedNovig,
      novigHeaders: { cacheControl: "public, max-age=5, stale-while-revalidate=5", dateMs: baseT + 12_000 },
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const r5 = evaluateConfirmation(read1, freshUnchanged, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(r5.confirmed, true);
    assert.equal(r5.freshness.reason, "unchanged_fresh_past_cache_window");

    // Case 6: CloudFront "Hit from cloudfront" without Age -> stale; "Miss from cloudfront" -> fresh!
    const cfHit: BookReading = {
      receivedAtMs: baseT + 12_000,
      novigSeq: 100,
      novigBook: lockedNovig,
      novigHeaders: { cacheStatus: "Hit from cloudfront", dateMs: baseT + 12_000 },
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const r6 = evaluateConfirmation(read1, cfHit, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(r6.confirmed, false);
    assert.equal(r6.freshness.reason, "cache_hit_without_age");

    const cfMiss: BookReading = {
      receivedAtMs: baseT + 8_000,
      novigSeq: 100,
      novigBook: lockedNovig,
      novigHeaders: { cacheStatus: "Miss from cloudfront", dateMs: baseT + 8_000 },
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const r7 = evaluateConfirmation(read1, cfMiss, "BUY_NOVIG_T0_KALSHI_T1");
    assert.equal(r7.confirmed, true);
    assert.equal(r7.freshness.reason, "unchanged_fresh_by_cache_miss");
  });

  it("rejects second readings outside the 6 to 20 second window", () => {
    const read1: BookReading = {
      receivedAtMs: baseT,
      novigSeq: 100,
      novigBook: lockedNovig,
      kalshiBook: lockedKalshi,
      novigFeeObj: STD_FEE,
      novigEventStatus: "OPEN_PREGAME",
    };
    const tooSoon: BookReading = { ...read1, receivedAtMs: baseT + 5_500, novigSeq: 101 };
    const tooLate: BookReading = { ...read1, receivedAtMs: baseT + 20_500, novigSeq: 101 };

    assert.equal(evaluateConfirmation(read1, tooSoon, "BUY_NOVIG_T0_KALSHI_T1").confirmed, false);
    assert.equal(evaluateConfirmation(read1, tooSoon, "BUY_NOVIG_T0_KALSHI_T1").reason, "delay_too_short");
    assert.equal(evaluateConfirmation(read1, tooLate, "BUY_NOVIG_T0_KALSHI_T1").confirmed, false);
    assert.equal(evaluateConfirmation(read1, tooLate, "BUY_NOVIG_T0_KALSHI_T1").reason, "delay_too_long");
  });
});
