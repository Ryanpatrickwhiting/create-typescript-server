// Test B: Bitnomial perpetual (settled to its index every 8 hours, fixed funding) short, coin long.
//   node testb-score.mjs <candle dir> <effr json> <label> <bitnomial funding json> <spot product>
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const [candleDir, effrFile, label, bnFile, spotProduct] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(bnFile, 'utf8')).data
  .map((r) => ({ s: Date.parse(r.interval_start) / 1000, e: Date.parse(r.interval_end) / 1000, idx: +r.price_index, mark: +r.mark_price, fr: +r.funding_rate }))
  .sort((a, b) => a.s - b.s);
const effrRaw = JSON.parse(readFileSync(effrFile, 'utf8')).refRates.map((r) => [r.effectiveDate, r.percentRate]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
const effr = (t) => { const day = new Date(t * 1000).toISOString().slice(0, 10); let r = null; for (const [d, p] of effrRaw) { if (d < day) r = p; else break; } return r / 100; };

const cache = new Map();
function day(name) {
  if (!cache.has(name)) {
    const f = join(candleDir, spotProduct, `${name}.jsonl.gz`);
    const m = new Map();
    if (existsSync(f)) for (const l of gunzipSync(readFileSync(f)).toString().split('\n')) if (l) { const r = JSON.parse(l); m.set(r[0], r[4]); }
    cache.set(name, m);
  }
  return cache.get(name);
}
const OFF = Number(process.env.OFFSET_MIN ?? 0) * 60; // diagnostic only: shift the moment the coin is read
function spotBefore(T0) { const T = T0 + OFF; // close of the last minute before T, looking back at most ten minutes
  for (let t = T - 60; t >= T - 600; t -= 60) {
    const c = day(new Date(t * 1000).toISOString().slice(0, 10)).get(t);
    if (c != null) return c;
  }
  return null;
}
const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };

console.log(`\n===== ${label}: ${rows.length} intervals ${new Date(rows[0].s * 1000).toISOString()} to ${new Date(rows.at(-1).e * 1000).toISOString()}`);
const fr = new Map(); for (const r of rows) fr.set(r.fr, (fr.get(r.fr) ?? 0) + 1);
console.log('funding rates seen:', [...fr].map(([k, v]) => `${k} x${v}`).join(', '));
// contiguity
let gaps = 0; for (let i = 1; i < rows.length; i++) if (rows[i].s !== rows[i - 1].e) gaps++;
console.log('intervals not contiguous with the previous one:', gaps);

const align = {};
for (const which of ['s', 'e']) {
  const pts = rows.map((r) => ({ T: r[which], idx: r.idx, spot: spotBefore(r[which]) })).filter((p) => p.spot != null && p.idx > 0);
  align[which] = { pts, sd: sd(pts.map((p) => Math.log(p.idx / p.spot))) };
  console.log(`index against coin at interval ${which === 's' ? 'start' : 'end'}: ${pts.length} points, sd of log ratio ${(align[which].sd * 1e4).toFixed(1)} bp`);
}
const which = align.s.sd <= align.e.sd ? 's' : 'e';
const pts = align[which].pts;
console.log(`using the index as of the interval ${which === 's' ? 'start' : 'end'}`);
const ratio0 = pts[0].idx / pts[0].spot;
const dev = pts.map((p) => (p.idx / p.spot / ratio0 - 1) * 1e4);
console.log(`ratio index/coin: first ${ratio0.toFixed(6)}, last ${(pts.at(-1).idx / pts.at(-1).spot).toFixed(6)}; deviation from first, bp: min ${Math.min(...dev).toFixed(1)} max ${Math.max(...dev).toFixed(1)} last ${dev.at(-1).toFixed(1)}; share of boundaries within 25 bp ${(dev.filter((d) => Math.abs(d) <= 25).length / dev.length * 100).toFixed(1)}%`);

// position from the first boundary to the last
const N = 10000, entry = pts[0], exit = pts.at(-1);
const q = N / entry.idx, coins = N / entry.spot;
const byT = new Map(rows.map((r) => [r[which], r]));
// funding for an interval is paid at its end; with start-aligned indexes the payment at boundary T belongs to the row that ends at T
const rowEndingAt = new Map(rows.map((r) => [r.e, r]));
let funding = 0; const events = [];
for (let i = 1; i < pts.length; i++) {
  const T = pts[i].T;
  const r = rowEndingAt.get(T) ?? (which === 'e' ? byT.get(T) : null);
  const f = r ? r.fr * q * pts[i].idx : 0;
  funding += f;
  events.push({ T, fund: f, value: coins * pts[i].spot - q * pts[i].idx });
}
const price = coins * (exit.spot - entry.spot) - q * (exit.idx - entry.idx);
const days = (exit.T - entry.T) / 86400;
console.log(`held ${days.toFixed(1)} days; funding $${funding.toFixed(2)} (${(funding / N * 100).toFixed(3)}% of the position, ${(funding / N / days * 365 * 100).toFixed(2)}% a year); coin less perpetual $${price.toFixed(2)}`);
for (const [name, costBp, capX] of [['primary', 54, 1.5], ['no costs', 0, 1.5], ['cash 1.25x', 54, 1.25], ['cash 1.75x', 54, 1.75]]) {
  const cap = N * capX, cost = costBp / 1e4 * N;
  let charge = 0; for (let i = 1; i < pts.length; i++) charge += cap * effr(pts[i].T - 1) * (pts[i].T - pts[i - 1].T) / (365 * 86400);
  const net = funding + price - cost - charge;
  console.log(`  ${name}: net of costs $${(funding + price - cost).toFixed(2)}; funds-rate charge $${charge.toFixed(2)}; excess $${net.toFixed(2)} = ${(net / cap / days * 365 * 100).toFixed(2)}% a year on $${cap}`);
  if (name === 'primary') {
    const weeks = Math.floor(days / 7); let pos = 0; const wk = [];
    for (let w = 0; w < weeks; w++) {
      const a = entry.T + w * 604800, b = a + 604800;
      let x = 0, prevVal = w === 0 ? 0 : null;
      const inWeek = events.filter((e) => e.T > a && e.T <= b);
      const before = events.filter((e) => e.T <= a).at(-1);
      const v0 = before ? before.value : 0, v1 = inWeek.length ? inWeek.at(-1).value : v0;
      x += inWeek.reduce((s, e) => s + e.fund, 0) + (v1 - v0) - cap * effr(a) * 7 / 365;
      if (w === 0) x -= cost / 2; if (w === weeks - 1) x -= cost / 2;
      wk.push(x); if (x > 0) pos++;
    }
    console.log(`  weeks: ${weeks}, positive ${pos}; weekly excess $: ${wk.map((x) => x.toFixed(0)).join(' ')}`);
    const within = dev.every((d) => Math.abs(d) <= 25);
    const yearly = net / cap / days * 365 * 100;
    console.log(`  RULE: ratio within 25 bp throughout ${within}; yearly excess ${yearly.toFixed(2)}% (needs 4.0); positive weeks ${pos} of ${weeks} (needs 10 of 13) -> ${within && yearly >= 4 && pos >= 10 ? 'PASS on published numbers' : 'FAIL'}`);
  }
}
// what the reserve has to cover
let r8 = 0, r7 = 0;
for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length && pts[j].T - pts[i].T <= 604800; j++) {
  const up = pts[j].idx / pts[i].idx - 1; if (j === i + 1) r8 = Math.max(r8, up); r7 = Math.max(r7, up);
}
console.log(`largest rise of the index: over one interval ${(r8 * 100).toFixed(2)}%, over any 7 days ${(r7 * 100).toFixed(2)}%`);
console.log(`mark equal to index in ${rows.filter((r) => r.mark === r.idx).length} of ${rows.length} rows`);
