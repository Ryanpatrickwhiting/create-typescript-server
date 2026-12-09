import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPrint, fillResult, payable, simulate, type Print, type Snap } from "./forward.js";

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const pool = { perDay: 100, target: 1000, discount: 0.5 };
const snap = (t: number, yes: [number, number][], no: [number, number][], p: typeof pool | null = pool): Snap => ({
  t,
  yes: yes.map(([cents, size]) => ({ cents, size })),
  no: no.map(([cents, size]) => ({ cents, size })),
  depthYes: yes.reduce((s, [, z]) => s + z, 0),
  depthNo: no.reduce((s, [, z]) => s + z, 0),
  pool: p,
});
const MIN5 = 300_000;

test("a print fills only the side it hits, behind the queue, and completely when it trades through", () => {
  const o = { cents: 30, ahead: 100, remaining: 250 };
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 30, count: 50, taker: "yes" }), { filled: 0, through: false });
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 30, count: 60, taker: "no" }), { filled: 0, through: false });
  assert.equal(o.ahead, 40);
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 30, count: 100, taker: "no" }), { filled: 60, through: false });
  assert.equal(o.remaining, 190);
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 29, count: 4, taker: "no" }), { filled: 190, through: true });
  const capped = { cents: 30, ahead: 100, remaining: 250 };
  assert.deepEqual(applyPrint(capped, "yes", { t: 1, cents: 29, count: 4, taker: "no" }, true), { filled: 4, through: true });
  // a NO bid at 68 is a YES offer at 32: a taker buying YES at 32 hits it, at 33 trades through it
  const n = { cents: 68, ahead: 0, remaining: 250 };
  assert.deepEqual(applyPrint(n, "no", { t: 1, cents: 32, count: 10, taker: "yes" }), { filled: 10, through: false });
  assert.deepEqual(applyPrint(n, "no", { t: 1, cents: 33, count: 1, taker: "yes" }), { filled: 240, through: true });
  assert.deepEqual(applyPrint({ cents: 68, ahead: 0, remaining: 250 }, "no", { t: 1, cents: 31, count: 10, taker: "yes" }), { filled: 0, through: false });
});

test("rewards accrue by share and time, and stop across a gap or without a pool", () => {
  const book: [[number, number][], [number, number][]] = [[[30, 750]], [[68, 750]]];
  const snaps = [snap(0, ...book), snap(MIN5, ...book), snap(MIN5 + 11 * 60_000, ...book), snap(2 * MIN5 + 11 * 60_000, ...book, null), snap(3 * MIN5 + 11 * 60_000, ...book)];
  const sim = simulate(snaps, []);
  // interval 1: 250 of 1,000 on each side -> a quarter of $100 a day for 5 minutes
  assert.equal(sim.intervals.length, 2);
  close(sim.intervals[0].score, 0.25);
  close(sim.intervals[0].reward, (100 * 0.25 * MIN5) / 86_400_000);
  close(sim.intervals[0].resting, (250 * 30 + 250 * 68) / 100);
  // interval 2 is a gap (11 minutes): nothing. interval 3 counts. interval 4 has no pool.
  assert.equal(sim.intervals[1].from, MIN5 + 11 * 60_000);
});

test("a side short of the target earns nothing even with the newcomer, and a filled side stops at the cap", () => {
  const thin = simulate([snap(0, [[30, 300]], [[68, 900]]), snap(MIN5, [[30, 300]], [[68, 900]])], []);
  assert.equal(thin.intervals[0].score, 0); // YES side: 300 + 250 < 1,000
  const book: [[number, number][], [number, number][]] = [[[30, 1000]], [[68, 1000]]];
  const snaps = [0, 1, 2, 3].map((i) => snap(i * MIN5, ...book));
  const prints: Print[] = [
    { t: 1000, cents: 29, count: 5, taker: "no" },
    { t: MIN5 + 1000, cents: 29, count: 5, taker: "no" },
    { t: 2 * MIN5 + 1000, cents: 29, count: 5, taker: "no" },
  ];
  const sim = simulate(snaps, prints);
  assert.deepEqual(sim.fills.map((f) => [f.side, f.cents, f.count, f.through]), [["yes", 30, 250, true], ["yes", 30, 250, true]]);
  // third interval: 500 held on the YES side, so only the NO side is quoted
  close(sim.intervals[2].resting, (250 * 68) / 100);
  assert.equal(simulate(snaps, prints, true).fills.reduce((s, f) => s + f.count, 0), 15);
});

test("an order keeps its queue place only while its price is unchanged", () => {
  const snaps = [snap(0, [[30, 1000]], [[68, 1000]]), snap(MIN5, [[30, 1000]], [[68, 1000]]), snap(2 * MIN5, [[31, 400], [30, 1000]], [[68, 1000]]), snap(3 * MIN5, [[31, 400], [30, 1000]], [[68, 1000]])];
  const prints: Print[] = [
    { t: 1000, cents: 30, count: 900, taker: "no" }, // queue 1,000 -> 100 ahead
    { t: MIN5 + 1000, cents: 30, count: 150, taker: "no" }, // 100 ahead, then 50 of ours
    { t: 2 * MIN5 + 1000, cents: 31, count: 300, taker: "no" }, // moved to 31 behind 400: nothing
  ];
  const sim = simulate(snaps, prints);
  assert.deepEqual(sim.fills.map((f) => [f.cents, f.count]), [[30, 50]]);
});

test("fill results and the one-dollar minimum", () => {
  close(fillResult({ t: 0, side: "yes", cents: 30, count: 100, through: false }, 0), -30);
  close(fillResult({ t: 0, side: "yes", cents: 30, count: 100, through: false }, 1), 70);
  close(fillResult({ t: 0, side: "no", cents: 68, count: 100, through: false }, 1), -68);
  close(fillResult({ t: 0, side: "no", cents: 68, count: 100, through: false }, 0.3), 2);
  close(fillResult({ t: 0, side: "yes", cents: 50, count: 100, through: false }, 0.5, 0.0175), -0.4375);
  close(payable([{ accrued: 0.99, covered: 1 }, { accrued: 1.5, covered: 1 }, { accrued: 0.4, covered: 0.25 }, { accrued: 0.2, covered: 0.25 }]), 1.9);
});
