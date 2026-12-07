// Usage: node tracker.mjs <same fund-data directory as funds.mjs> [saved public Quiver chart HTML]
// Run funds.mjs first for the issuer NAV and distribution XLSXs. Requires unzip on PATH.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

assert(process.argv[2], 'Supply the data directory used by funds.mjs');
const dir = resolve(process.argv[2]);
const tickers = 'XLB XLC XLE XLF XLI XLK XLP XLRE XLU XLV XLY'.split(' ');
const all = [...tickers, 'SPY'];
const page = 'https://www.quiverquant.com/strategies/s/Congress%20Buys/';
async function chartHtml() {
  if (process.argv[3]) return readFileSync(process.argv[3], 'utf8');
  const response = await fetch(page, { headers: { 'user-agent': 'research-readonly/1.0' } });
  if (!response.ok) throw Error(`Public chart returned ${response.status}`);
  return response.text();
}
const html = await chartHtml();
const chart = html.match(/graphDataStrategy\s*=\s*\[([\s\S]*?)\];/)[1];
const tracker = new Map(Array.from(chart.matchAll(/"date"\s*:\s*"([\d-]+)",\s*"close"\s*:\s*([\d.]+)/g), m => [m[1], Number(m[2])]));
function workbook(name) {
  const read = member => execFileSync('unzip', ['-p', resolve(dir, name), 'xl/' + member + '.xml'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const strings = Array.from(read('sharedStrings').matchAll(/<si>([\s\S]*?)<\/si>/g), m => m[1].replace(/<[^>]+>/g, ''));
  return Array.from(read('worksheets/sheet1').matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g), row => {
    const values = [];
    for (const [, col, attrs, value] of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?<!\/)><v>([^<]*)<\/v><\/c>/g)) {
      values[col.charCodeAt(0) - 65] = /\bt="s"/.test(attrs) ? strings[Number(value)] : value;
    }
    return values;
  });
}
const iso = timestamp => new Date(timestamp).toISOString().slice(0, 10);
const date = label => iso(Date.parse(label + ' 12:00 GMT'));
const shift = (day, offset) => iso(Date.parse(day) + 86400000 * offset);
const dividends = Object.fromEntries(all.map(t => [t, new Map()]));
for (const [, t, , ex, , , inc, st, lt] of workbook('divs.raw')) {
  if (!all.includes(t)) continue;
  const day = date(ex);
  dividends[t].set(day, (dividends[t].get(day) || 0) + Number(inc || 0) + Number(st || 0) + Number(lt || 0));
}
const nav = {};
for (const t of all) {
  const levels = new Map();
  let shares = 1;
  for (const [label, rawPrice] of workbook('nav-' + t.toLowerCase() + '.xlsx').reverse()) {
    if (!/^\d{2}-[A-Z][a-z]{2}-202[23456]$/.test(label)) continue;
    const d = date(label), price = Number(rawPrice);
    if (d === '2025-12-05' && ['XLB', 'XLE', 'XLK', 'XLU', 'XLY'].includes(t)) shares *= 2;
    shares *= 1 + (dividends[t].get(d) || 0) / price;
    levels.set(d, shares * price);
  }
  nav[t] = levels;
}
function lastAvailable(levels, day) {
  for (let k = 0; k < 5; k++) {
    const d = shift(day, -k);
    if (levels.has(d)) return levels.get(d);
  }
  throw Error('Missing week near ' + day);
}
function dot(a, b) { return a.reduce((sum, v, i) => sum + v * b[i], 0); }
function sum(a) { return a.reduce((s, v) => s + v, 0); }
function compound(returns) { return 100 * (returns.reduce((v, r) => v * (1 + r), 1) - 1); }
function fit(x, y) {
  // Least squares without intercept, projected onto the unit simplex.
  const lipschitz = x.reduce((s, row) => s + dot(row, row), 0);
  let w = tickers.map(() => 1 / tickers.length);
  for (let it = 0; it < 50000; it++) {
    const grad = w.map(() => 0);
    x.forEach((r, i) => {
      const error = dot(w, r) - y[i];
      r.forEach((v, k) => { grad[k] += error * v; });
    });
    const step = w.map((v, k) => v - grad[k] / lipschitz);
    const sorted = [...step].sort((a, b) => b - a);
    let total = 0, threshold = 0;
    for (let k = 0; k < sorted.length; k++) {
      total += sorted[k];
      const level = (total - 1) / (k + 1);
      if (sorted[k] > level) threshold = level;
    }
    const next = step.map(v => Math.max(0, v - threshold));
    if (Math.max(...next.map((v, k) => Math.abs(v - w[k]))) < 1e-12) return next;
    w = next;
  }
  throw Error('Sector fit did not converge');
}
function rSquared(x, y, w) {
  const mean = sum(y) / y.length;
  return 1 - sum(y.map((v, i) => (v - dot(x[i], w)) ** 2)) / sum(y.map(v => (v - mean) ** 2));
}
const end = '2026-12-04', train = 156, holdout = 52;
const fridays = Array.from({ length: train + holdout + 1 }, (_, i) => shift(end, (i - train - holdout) * 7));
const weekly = levels => levels.slice(1).map((v, i) => v / levels[i] - 1);
const sectorReturns = Object.fromEntries(all.map(t => [t, weekly(fridays.map(f => lastAvailable(nav[t], f)))]));
const x = sectorReturns.SPY.map((_, i) => tickers.map(t => sectorReturns[t][i]));
const report = [];
for (const [timing, daysAfterFriday] of [['Friday', 0], ['Sunday', 2]]) {
  const y = weekly(fridays.map(f => lastAvailable(tracker, shift(f, daysAfterFriday))));
  const w = fit(x.slice(0, train), y.slice(0, train));
  assert(Math.abs(sum(w) - 1) < 1e-10 && w.every(v => v >= 0));
  const matched = x.slice(train).map(r => dot(w, r));
  report.push({ timing, trainingStart: fridays[0], split: fridays[train], end, train, holdout,
    weights: Object.fromEntries(tickers.map((t, i) => [t, w[i]])),
    trainR2: rSquared(x.slice(0, train), y.slice(0, train), w),
    holdoutR2: rSquared(x.slice(train), y.slice(train), w),
    strategy: compound(y.slice(train)), matched: compound(matched),
    difference: compound(y.slice(train)) - compound(matched), spy: compound(sectorReturns.SPY.slice(train)) });
}
console.log(JSON.stringify(report, null, 2));
