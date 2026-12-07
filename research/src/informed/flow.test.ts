import { test } from "node:test";
import assert from "node:assert/strict";
import { bursts, entryPrice, profitPerContract, signals, MIN_COST, type Trade } from "./flow.js";

const t = (ts: number, yesPrice: number, count: number, takerSide: "yes" | "no"): Trade => ({ ts, yesPrice, count, takerSide });

test("bursts: same-side trades within a minute merge; a side change or a long gap starts a new one", () => {
  const b = bursts([t(0, 0.1, 1000, "yes"), t(30_000, 0.12, 2000, "yes"), t(40_000, 0.12, 10, "no"), t(200_000, 0.12, 5, "yes")]);
  assert.equal(b.length, 3);
  assert.equal(b[0].contracts, 3000);
  assert.ok(Math.abs(b[0].cost - (100 + 240)) < 1e-9);
  assert.ok(Math.abs(b[0].avgPrice - 340 / 3000) < 1e-9);
  assert.equal(b[0].maxPrice, 0.12);
  assert.ok(Math.abs(b[1].avgPrice - 0.88) < 1e-9); // a NO taker at yes 0.12 paid 0.88
});

test("signals: price cap applies to the side bought, and only the first per side per day counts", () => {
  const all = bursts([t(0, 0.1, 6000, "yes"), t(3_600_000, 0.2, 5000, "yes"), t(90_000_000, 0.2, 5000, "yes"), t(90_100_000, 0.3, 5000, "no")]);
  const s = signals(all, (b) => b.cost >= MIN_COST);
  assert.deepEqual(s.map((x) => x.start), [0, 90_000_000]); // the NO burst paid 0.70, above the cap
});

test("entry is the worst print in the next five minutes, else the burst's top price plus a cent", () => {
  const tape = [t(0, 0.1, 6000, "yes"), t(120_000, 0.15, 10, "no"), t(200_000, 0.6, 10, "yes"), t(400_000, 0.9, 10, "yes")];
  const [b] = bursts(tape.slice(0, 1));
  assert.equal(entryPrice(b, tape), 0.6);
  assert.ok(Math.abs(entryPrice(b, tape.slice(0, 1)) - 0.11) < 1e-9);
});

test("profit per contract nets the taker fee", () => {
  assert.ok(Math.abs(profitPerContract(0.2, "yes", "yes") - (0.8 - 0.07 * 0.2 * 0.8)) < 1e-12);
  assert.ok(Math.abs(profitPerContract(0.2, "no", "yes") - (-0.2 - 0.07 * 0.2 * 0.8)) < 1e-12);
});
