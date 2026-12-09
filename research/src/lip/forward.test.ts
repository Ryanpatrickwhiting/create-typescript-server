import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPrint, clusteredT, fillResult, payable, resting, simulate, type Order, type Print, type Snap } from "./forward.js";

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const pool = { target: 1000, discount: 0.5 };
const snap = (t: number, yes: [number, number][], no: [number, number][], p: typeof pool | null = pool): Snap => ({
  t,
  yes: yes.map(([cents, size]) => ({ cents, size })),
  no: no.map(([cents, size]) => ({ cents, size })),
  depthYes: yes.reduce((s, [, z]) => s + z, 0),
  depthNo: no.reduce((s, [, z]) => s + z, 0),
  pool: p,
});
const order = (cents: number, ahead: number, remaining: number): Order => ({ cents, tranches: [{ ahead, remaining }] });
const MIN5 = 300_000;

test("a print fills only the side it hits, behind the queue, and completely when it trades through", () => {
  const o = order(30, 100, 250);
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 30, count: 50, taker: "yes" }), { filled: 0, through: false });
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 30, count: 60, taker: "no" }), { filled: 0, through: false });
  assert.equal(o.tranches[0].ahead, 40);
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 30, count: 100, taker: "no" }), { filled: 60, through: false });
  assert.equal(resting(o), 190);
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 29, count: 4, taker: "no" }), { filled: 190, through: true });
  assert.deepEqual(applyPrint(order(30, 100, 250), "yes", { t: 1, cents: 29, count: 4, taker: "no" }, true), { filled: 4, through: true });
  // a NO bid at 68 is a YES offer at 32: a taker buying YES at 32 hits it, at 33 trades through it
  const n = order(68, 0, 250);
  assert.deepEqual(applyPrint(n, "no", { t: 1, cents: 32, count: 10, taker: "yes" }), { filled: 10, through: false });
  assert.deepEqual(applyPrint(n, "no", { t: 1, cents: 33, count: 1, taker: "yes" }), { filled: 240, through: true });
  assert.deepEqual(applyPrint(order(68, 0, 250), "no", { t: 1, cents: 31, count: 10, taker: "yes" }), { filled: 0, through: false });
});

test("two tranches share one queue: the later one only gets what the earlier one leaves", () => {
  const o: Order = { cents: 30, tranches: [{ ahead: 0, remaining: 100 }, { ahead: 500, remaining: 150 }] };
  assert.deepEqual(applyPrint(o, "yes", { t: 1, cents: 30, count: 550, taker: "no" }), { filled: 100, through: false });
  assert.deepEqual(o.tranches, [{ ahead: 0, remaining: 0 }, { ahead: 0, remaining: 150 }]);
  const q: Order = { cents: 30, tranches: [{ ahead: 0, remaining: 100 }, { ahead: 500, remaining: 150 }] };
  assert.deepEqual(applyPrint(q, "yes", { t: 1, cents: 30, count: 700, taker: "no" }), { filled: 200, through: false });
});

test("rewards follow the share of what is still resting, and stop across a gap or without a pool", () => {
  const book: [[number, number][], [number, number][]] = [[[30, 750]], [[68, 750]]];
  const snaps = [snap(0, ...book), snap(MIN5, ...book), snap(MIN5 + 11 * 60_000, ...book), snap(2 * MIN5 + 11 * 60_000, ...book, null), snap(3 * MIN5 + 11 * 60_000, ...book)];
  const sim = simulate(snaps, []);
  assert.equal(sim.intervals.length, 2); // the 11-minute gap and the interval without a pool are dropped
  close(sim.intervals[0].score, 0.25); // 250 of 1,000 on each side
  close(sim.intervals[0].resting, (250 * 30 + 250 * 68) / 100);
  assert.equal(sim.intervals[1].from, MIN5 + 11 * 60_000);
  // an order filled during the interval earns nothing for it
  const hit = simulate([snap(0, ...book), snap(MIN5, ...book)], [{ t: 2000, cents: 29, count: 1, taker: "no" }]);
  close(hit.intervals[0].score, 0); // YES side now 750 < target, so the snapshot is excluded
});

test("a side short of the target earns nothing, and quoting stops on net inventory, not gross", () => {
  const thin = simulate([snap(0, [[30, 300]], [[68, 900]]), snap(MIN5, [[30, 300]], [[68, 900]])], []);
  assert.equal(thin.intervals[0].score, 0); // YES side: 300 + 250 < 1,000
  const book: [[number, number][], [number, number][]] = [[[30, 1000]], [[68, 1000]]];
  const snaps = [0, 1, 2, 3].map((i) => snap(i * MIN5, ...book));
  const sells: Print[] = [0, 1, 2].map((i) => ({ t: i * MIN5 + 1000, cents: 29, count: 5, taker: "no" as const }));
  const sim = simulate(snaps, sells);
  assert.deepEqual(sim.fills.map((f) => [f.side, f.cents, f.count, f.through]), [["yes", 30, 250, true], ["yes", 30, 250, true]]);
  close(sim.intervals[2].resting, (250 * 68) / 100); // +500 net: only the NO side is quoted
  assert.equal(simulate(snaps, sells, true).fills.reduce((s, f) => s + f.count, 0), 15);
  // filled on both sides the position nets out, so both sides keep being quoted
  const both: Print[] = [
    { t: 1000, cents: 29, count: 5, taker: "no" },
    { t: 2000, cents: 33, count: 5, taker: "yes" },
    { t: MIN5 + 1000, cents: 29, count: 5, taker: "no" },
    { t: MIN5 + 2000, cents: 33, count: 5, taker: "yes" },
  ];
  const flat = simulate(snaps, both);
  assert.equal(flat.fills.length, 4);
  close(flat.intervals[2].resting, (250 * 30 + 250 * 68) / 100);
});

test("an order keeps its queue place while its price is unchanged, and a top-up goes to the back", () => {
  const snaps = [snap(0, [[30, 1000]], [[68, 1000]]), snap(MIN5, [[30, 1000]], [[68, 1000]]), snap(2 * MIN5, [[30, 1000]], [[68, 1000]]), snap(3 * MIN5, [[31, 400], [30, 1000]], [[68, 1000]]), snap(4 * MIN5, [[31, 400], [30, 1000]], [[68, 1000]])];
  const prints: Print[] = [
    { t: 1000, cents: 30, count: 900, taker: "no" }, // queue 1,000 -> 100 ahead
    { t: MIN5 + 1000, cents: 30, count: 150, taker: "no" }, // 100 ahead, then 50 of ours
    { t: 2 * MIN5 + 1000, cents: 30, count: 300, taker: "no" }, // the remaining 200; the 50 top-up sits behind 1,000
    { t: 3 * MIN5 + 1000, cents: 31, count: 300, taker: "no" }, // moved to 31 behind 400: nothing
  ];
  const sim = simulate(snaps, prints);
  assert.deepEqual(sim.fills.map((f) => [f.cents, f.count]), [[30, 50], [30, 200]]);
});

test("fill results, the one-dollar minimum and the clustered t", () => {
  close(fillResult({ t: 0, side: "yes", cents: 30, count: 100, through: false }, 0), -30);
  close(fillResult({ t: 0, side: "yes", cents: 30, count: 100, through: false }, 1), 70);
  close(fillResult({ t: 0, side: "no", cents: 68, count: 100, through: false }, 1), -68);
  close(fillResult({ t: 0, side: "no", cents: 68, count: 100, through: false }, 0.3), 2);
  close(fillResult({ t: 0, side: "yes", cents: 50, count: 100, through: false }, 0.5, 0.0175), -0.4375);
  assert.equal(payable(0.999), 0);
  assert.equal(payable(1.239), 1.23);
  assert.equal(payable(1), 1);
  // one observation per cluster reduces to the ordinary t statistic
  const xs = [1, 2, 3, 4, 6];
  const mean = 3.2;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / 4);
  close(clusteredT(xs.map((x, i) => ({ cluster: `c${i}`, x }))).t, mean / (sd / Math.sqrt(5)));
  // perfectly repeated observations inside clusters add no information: the t statistic does not grow
  const doubled = clusteredT([...xs, ...xs].map((x, i) => ({ cluster: `c${i % 5}`, x })));
  close(doubled.t, mean / (sd / Math.sqrt(5)));
  assert.equal(clusteredT([{ cluster: "a", x: 1 }]).t, 0);
});
