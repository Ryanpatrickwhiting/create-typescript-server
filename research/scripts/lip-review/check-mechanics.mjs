// Offline cent-grid comparison. Use exact hundredths of a contract for threshold decisions.
import assert from "node:assert/strict";
import { referencePrice, shareWith, sideScore } from "../../src/lip/rules.ts";
import { simulate, payable } from "../../src/lip/forward.ts";

function byOrder(orders, target = 1000) {
  const levels = Map.groupBy(orders, (o) => o.cents);
  let qty = 0, ref = null;
  const qualifying = [];
  for (const price of [...levels.keys()].sort((a, b) => b - a)) {
    const group = levels.get(price);
    qualifying.push(...group);
    qty += group.reduce((sum, l) => sum + Math.round(l.size * 100), 0);
    if (ref === null && 5 * qty >= target * 100) ref = price;
    if (qty >= target * 100) break;
  }
  const reaches = qty >= target * 100;
  const scores = reaches ? qualifying.map((o) => ({ own: !!o.own, points: o.size * 0.5 ** Math.max(0, ref - o.cents) })) : [];
  const raw = scores.reduce((s, x) => s + x.points, 0);
  return { ref, reaches, raw, share: raw ? scores.reduce((s, x) => s + (x.own ? x.points : 0), 0) / raw : 0 };
}
const byPrice = (pairs) => pairs.map(([cents, size]) => ({ cents, size }));
const mismatches = new Map();
let runs = 0;
function check(levels, price, size) {
  runs++;
  const own = { cents: price, size, own: true };
  const ref = referencePrice(levels, 1000);
  const impl = sideScore(levels, 1000, 0.5);
  const book = byOrder(levels);
  const share = shareWith(levels, price, size, 1000, 0.5);
  const expectedShare = byOrder([...levels, own]).share;
  for (const [key, expected, actual] of [["ref",book.ref,ref],["reaches",book.reaches,impl.reaches],["raw",book.raw,impl.raw],["share",expectedShare,share]]) {
    const differs = typeof expected === "number" && typeof actual === "number" ? Math.abs(expected - actual) > 1e-10 : expected !== actual;
    if (differs) {
      const x = mismatches.get(key) ?? { count: 0, example: { levels, own, expected, actual } };
      x.count++;
      mismatches.set(key,x);
    }
  }
}
for (const first of [0, 199, 200, 245]) {
  for (const second of [0, 1, 250, 750, 800, 1000]) {
    for (const third of [0, 5, 550, 1510]) {
      // Split the second price between two orders. Deliberately scramble level order.
      const book = byPrice([[43,second/2],[41,third],[45,first],[43,second/2]]).filter(l => l.size > 0);
      for (const cents of [40,41,42,43,44,45,46]) check(book,cents,250);
    }
  }
}
check([], 50, 1000);
check(byPrice([[50,0.01],[49,147.76],[48,52.23],[47,800]]),50,250);
check(byPrice([[50,0.01],[49,965.31],[48,34.68]]),47,250);
check(byPrice([[50,0.01],[49,715.31],[48,34.68]]),49,250);
console.log("independent books and orders",runs,JSON.stringify(Object.fromEntries(mismatches)));

const snap = (t, yes=30, no=65) => ({t, yes: byPrice([[yes,1000]]), no: byPrice([[no,1000]]), depthYes:1000, depthNo:1000,
  pool:{ perDay:100, target:1000, discount:0.5 }});
const minute = 60000;
const snaps = Array.from({ length:4 },(_,i)=>snap(i*5*minute));
const prints = [0,1].flatMap(i=>[
  { t: i*5*minute+1000, taker:"no", cents:29, count:1 },
  { t: i*5*minute+2000, taker:"yes", cents:36, count:1 },
]);
const flat = simulate(snaps,prints);
console.log("offsetting fills", flat.fills.map(x=>[x.side,x.count]),"next resting collateral",flat.intervals.at(-1).resting,
  "first interval score despite fills in first two seconds",flat.intervals[0].score);
const partial = simulate(snaps, [{t:1,taker:"no",cents:30,count:1200}]);
console.log("successive resting collateral after a 200-contract partial fill",partial.intervals.map(i=>i.resting));
console.log("40 cents earned in a quarter-period",payable([{accrued:0.40,covered:0.25}]));
for (const [duration, expected] of [[10*minute, 1], [10*minute+1, 0]]) {
  const sim = simulate([snap(0),snap(duration)], [{t:1,taker:"no",cents:29,count:1}]);
  assert.equal(sim.intervals.length,expected);
  assert.equal(sim.fills.length,expected);
}
