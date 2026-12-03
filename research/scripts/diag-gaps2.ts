// When did the indicative H25 "edges" occur? Cluster into episodes and show the biggest.
import { loadBars } from "../src/lib/db.js";
import { alignAsOf } from "../src/stats/align.js";
import { POLYMARKET_FEE_CHANGE_TS } from "../src/venues/fees.js";
// Polymarket economics taker coefficient: 0.05 until 2026-11-20 23:59 UTC, 0.01 after (see fees.ts).
const pRate = (ts: number) => (ts < POLYMARKET_FEE_CHANGE_TS ? 0.05 : 0.01);
const K = "kalshi:KXFEDDECISION-26DEC-H25";
const P = process.argv[2];
const from = Date.now() - 60 * 86400e3;
const ks = loadBars(K, 60, from), ps = loadBars(P, 60, from);
const fr = alignAsOf({ bid: ks.filter((x) => x.bidClose !== undefined).map((x) => ({ ts: x.ts, value: x.bidClose! })), ask: ks.filter((x) => x.askClose !== undefined).map((x) => ({ ts: x.ts, value: x.askClose! })), poly: ps.map((x) => ({ ts: x.ts, value: x.close })) }, { step: 60e3 });
const eps: { start: number; end: number; max: number; side: string; kb: number; ka: number; pp: number; kAge: number }[] = [];
let cur: (typeof eps)[number] | null = null;
const byMonthDay = new Map<string, number>();
for (let i = 0; i < fr.ts.length; i++) {
  const kb = fr.cols.bid[i], ka = fr.cols.ask[i], pp = fr.cols.poly[i];
  if (!(kb > 0 && ka < 1 && pp > 0 && pp < 1)) continue;
  const e1 = kb - (pp + 0.001) - 0.07 * kb * (1 - kb) - pRate(fr.ts[i]) * pp * (1 - pp);
  const e2 = pp - 0.001 - ka - 0.07 * ka * (1 - ka) - pRate(fr.ts[i]) * pp * (1 - pp);
  const e = Math.max(e1, e2);
  if (e > 0) {
    const d = new Date(fr.ts[i]).toISOString().slice(0, 10);
    byMonthDay.set(d, (byMonthDay.get(d) ?? 0) + 1);
    if (cur && fr.ts[i] - cur.end <= 60e3) { cur.end = fr.ts[i]; if (e > cur.max) Object.assign(cur, { max: e, kb, ka, pp, kAge: fr.age.bid[i] }); }
    else { cur = { start: fr.ts[i], end: fr.ts[i], max: e, side: e1 > e2 ? "sellK/buyP" : "buyK/sellP", kb, ka, pp, kAge: fr.age.bid[i] }; eps.push(cur); }
  }
}
console.log(`episodes=${eps.length}; minutes by day (top 10):`, [...byMonthDay].sort((a, b) => b[1] - a[1]).slice(0, 10));
const durs = eps.map((e) => (e.end - e.start) / 60e3 + 1).sort((a, b) => a - b);
console.log(`episode duration min: median=${durs[Math.floor(durs.length / 2)]} p90=${durs[Math.floor(durs.length * 0.9)]} max=${durs.at(-1)}`);
for (const e of eps.sort((a, b) => b.max - a.max).slice(0, 8))
  console.log(new Date(e.start).toISOString().slice(0, 16), `${((e.end - e.start) / 60e3 + 1).toFixed(0)}min`, e.side, `edge=${(e.max * 100).toFixed(2)}¢ K ${e.kb}/${e.ka} P ${e.pp} kalshiQuoteAge=${(e.kAge / 60e3).toFixed(0)}min`);
