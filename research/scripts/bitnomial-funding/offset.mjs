// Diagnostic only: at what offset from the interval end does Bitnomial's index line up best with the coin?
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
const [dir, bn, prod] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(bn, 'utf8')).data.map((r) => ({ e: Date.parse(r.interval_end) / 1000, idx: +r.price_index }));
const cache = new Map();
const day = (n) => { if (!cache.has(n)) { const m = new Map(); const f = join(dir, prod, n + '.jsonl.gz'); if (existsSync(f)) for (const l of gunzipSync(readFileSync(f)).toString().split('\n')) if (l) { const r = JSON.parse(l); m.set(r[0], r[4]); } cache.set(n, m); } return cache.get(n); };
const px = (T) => { for (let t = T - 60; t >= T - 600; t -= 60) { const c = day(new Date(t * 1000).toISOString().slice(0, 10)).get(t); if (c != null) return c; } return null; };
const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const out = [];
for (let off = -600; off <= 120; off += 5) {
  const lr = rows.map((r) => { const p = px(r.e + off * 60); return p ? Math.log(r.idx / p) : null; }).filter((x) => x != null);
  out.push([off, sd(lr) * 1e4, lr.length]);
}
out.sort((a, b) => a[1] - b[1]);
console.log(prod, 'best offsets (minutes from interval end, sd of log ratio in bp):', out.slice(0, 4).map((o) => `${o[0]}m ${o[1].toFixed(1)}bp`).join(' | '), '| at 0m', out.find((o) => o[0] === 0)[1].toFixed(1));
const best = out[0][0];
const pts = rows.map((r) => ({ e: r.e, r: r.idx / px(r.e + best * 60) })).filter((p) => Number.isFinite(p.r));
const dev = pts.map((p) => (p.r / pts[0].r - 1) * 1e4);
console.log('  at the best offset: deviation from first, bp: min', Math.min(...dev).toFixed(1), 'max', Math.max(...dev).toFixed(1), 'last', dev.at(-1).toFixed(1), '; within 25 bp', (dev.filter((d) => Math.abs(d) <= 25).length / dev.length * 100).toFixed(1) + '%');
// by month, mean deviation
const bm = new Map(); pts.forEach((p, i) => { const m = new Date(p.e * 1000).toISOString().slice(0, 7); const e = bm.get(m) ?? [0, 0]; e[0] += dev[i]; e[1]++; bm.set(m, e); });
console.log('  mean deviation by month, bp:', [...bm].map(([m, e]) => `${m} ${(e[0] / e[1]).toFixed(1)}`).join(' | '));
