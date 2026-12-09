import assert from "node:assert/strict";
import { test } from "node:test";
import { makerResult, multiplier, referencePrice, shareWith, sideScore, tStat, verdict } from "./rules.js";

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("reference price is the first level where a fifth of the target has accumulated", () => {
  assert.equal(referencePrice([{ cents: 69, size: 17 }, { cents: 68, size: 10992 }, { cents: 67, size: 8100 }], 1000), 68);
  assert.equal(referencePrice([{ cents: 30, size: 200 }, { cents: 29, size: 5000 }], 1000), 30);
  assert.equal(referencePrice([{ cents: 30, size: 199 }], 1000), null);
});

test("distance multiplier halves per tick below the reference price only", () => {
  assert.equal(multiplier(69, 68, 0.5), 1);
  assert.equal(multiplier(68, 68, 0.5), 1);
  assert.equal(multiplier(66, 68, 0.5), 0.25);
});

test("side score counts levels until the target is reached, the completing level in full", () => {
  const s = sideScore([{ cents: 69, size: 17 }, { cents: 68, size: 500 }, { cents: 67, size: 600 }, { cents: 60, size: 9000 }], 1000, 0.5);
  assert.equal(s.ref, 68);
  assert.equal(s.reaches, true);
  close(s.raw, 17 + 500 + 300); // the 60c level lies beyond the first 1,000 contracts
  const thin = sideScore([{ cents: 50, size: 300 }], 1000, 0.5);
  assert.equal(thin.reaches, false);
  assert.equal(thin.raw, 0);
  // fractional sizes that sum to exactly the target stop the walk there (0.01 + 965.31 + 34.68 = 1,000)
  const exact = [{ cents: 50, size: 0.01 }, { cents: 49, size: 965.31 }, { cents: 48, size: 34.68 }, { cents: 47, size: 500 }];
  assert.equal(sideScore(exact, 1000, 0.5).reaches, true);
  assert.equal(shareWith(exact.slice(0, 3), 47, 500, 1000, 0.5), 0);
});

test("a newcomer's share at the reference price, and one tick better", () => {
  const book = [{ cents: 29, size: 25000 }, { cents: 25, size: 400 }];
  close(shareWith(book, 29, 250, 1000, 0.5), 250 / 25250);
  // 250 at 30c becomes the reference; the 29c level then counts half
  close(shareWith(book, 30, 250, 1000, 0.5), 250 / (250 + 12500));
  // an order beyond the levels that count earns nothing
  assert.equal(shareWith(book, 20, 250, 1000, 0.5), 0);
  // a side that cannot reach the target earns nothing
  assert.equal(shareWith([{ cents: 40, size: 100 }], 40, 250, 1000, 0.5), 0);
  // a newcomer who completes the target alone takes the side
  close(shareWith([], 40, 1000, 1000, 0.5), 1);
});

test("maker result is the mirror of the taker's gross result", () => {
  close(makerResult({ yes: 0.1, count: 100, taker: "yes" }, 0), 10); // long shot bought and lost
  close(makerResult({ yes: 0.1, count: 100, taker: "yes" }, 1), -90);
  close(makerResult({ yes: 0.9, count: 10, taker: "no" }, 1), 1); // NO bought at 10c and lost
  close(makerResult({ yes: 0.9, count: 10, taker: "no" }, 0), -9);
  close(makerResult({ yes: 0.5, count: 100, taker: "yes" }, 0.5, 0.0175), -0.4375);
});

test("verdict needs enough events, retention and a t statistic", () => {
  const good = Array.from({ length: 120 }, (_, i) => ({ reward: 10, maker: -2 - (i % 5) }));
  const v = verdict(good);
  assert.equal(v.pass, true);
  close(v.retention, (1200 - 480) / 1200);
  assert.equal(verdict(good.slice(0, 50)).pass, false);
  const bad = Array.from({ length: 120 }, (_, i) => ({ reward: 10, maker: i % 10 === 0 ? -150 : -1 }));
  assert.equal(verdict(bad).pass, false);
  assert.equal(tStat([1]), 0);
});
