// Independent check of the claim that Coinbase's published hourly funding can be rebuilt from public
// one-minute candles. Reads only public endpoints. Prints the published rate and my reconstruction.
const UA = { 'User-Agent': 'research-readonly/1.0' };
const BASE = 'https://api.coinbase.com/api/v3/brokerage/market/products';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let reqs = 0;
async function get(url) {
  await sleep(1200);
  reqs++;
  const r = await fetch(url, { headers: UA });
  const t = await r.text();
  if (!r.ok) return { status: r.status, body: t.slice(0, 200) };
  return { status: r.status, json: JSON.parse(t) };
}
async function candles(id, start, end, gran = 'ONE_MINUTE') {
  const r = await get(`${BASE}/${id}/candles?start=${start}&end=${end}&granularity=${gran}`);
  if (!r.json) throw new Error(`${id} ${r.status} ${r.body}`);
  return r.json.candles.map((c) => ({ t: +c.start, o: +c.open, h: +c.high, l: +c.low, c: +c.close, v: +c.volume }));
}
async function minutes(id, startSec, endSec) {
  const out = new Map();
  for (let s = startSec; s < endSec; s += 300 * 60) {
    const e = Math.min(endSec, s + 300 * 60) - 60;
    for (const c of await candles(id, s, e)) out.set(c.t, c);
  }
  return out;
}
function reconstruct(fut, spot, hourEnd, variant) {
  // hour [hourEnd-3600, hourEnd): twenty 3-minute buckets
  let sum = 0, n = 0, matched = 0;
  for (let b = 0; b < 20; b++) {
    let fv = 0, fw = 0, sv = 0, sw = 0;
    for (let m = 0; m < 3; m++) {
      const t = hourEnd - 3600 + (b * 3 + m) * 60;
      const f = fut.get(t), s = spot.get(t);
      if (!f || !s) continue;
      matched++;
      const fp = variant === 'close' ? f.c : (f.h + f.l + f.c) / 3;
      const sp = variant === 'close' ? s.c : (s.h + s.l + s.c) / 3;
      const wf = variant === 'vwap' ? f.v : 1, ws = variant === 'vwap' ? s.v : 1;
      fv += fp * wf; fw += wf; sv += sp * ws; sw += ws;
    }
    if (fw > 0 && sw > 0) { const F = fv / fw, S = sv / sw; sum += (F - S) / (24 * S); n++; }
  }
  return { prem: n ? sum / n : null, buckets: n, matched };
}
const pairs = [['BIP-20DEC30-CDE', 'BTC-USD'], ['ETP-20DEC30-CDE', 'ETH-USD'], ['SLP-20DEC30-CDE', 'SOL-USD']];
const now = Math.floor(Date.now() / 1000);
const lastHour = Math.floor(now / 3600) * 3600;
console.log('now', new Date(now * 1000).toISOString());
for (const [f, s] of pairs) {
  const p = await get(`${BASE}/${f}`);
  const d = p.json.future_product_details;
  const ft = Math.floor(Date.parse(d.funding_time) / 1000);
  console.log(`\n${f}: published funding_rate ${d.funding_rate} at ${d.funding_time} (x8760 = ${(+d.funding_rate * 8760 * 100).toFixed(2)}%), index ${d.index_price}`);
  const start = lastHour - 30 * 3600;
  const fut = await minutes(f, start, lastHour);
  const spot = await minutes(s, start, lastHour);
  console.log(`  minutes: futures ${fut.size}, spot ${spot.size} of ${30 * 60}`);
  for (const variant of ['vwap', 'equal', 'close']) {
    let fr = 0; const rows = [];
    for (let h = start + 3600; h <= lastHour; h += 3600) {
      const r = reconstruct(fut, spot, h, variant);
      if (r.prem == null) continue;
      fr = 0.75 * r.prem + 0.25 * fr;
      rows.push([h, r.prem, fr, r.matched]);
    }
    const at = (h) => rows.find((x) => x[0] === h);
    const a = at(ft), b = at(ft - 3600), c = at(ft + 3600);
    const fmt = (x) => (x ? `${x[2].toExponential(3)} (${(x[2] * 8760 * 100).toFixed(2)}%)` : 'n/a');
    console.log(`  ${variant}: hour ending funding_time-1h ${fmt(b)} | ending funding_time ${fmt(a)} | ending +1h ${fmt(c)}`);
    if (variant === 'vwap') {
      const last = rows.slice(-30).map((x) => x[2] * 8760 * 100);
      console.log(`  vwap annualized by hour, last ${last.length}h: ${last.map((x) => x.toFixed(1)).join(' ')}`);
    }
  }
}
// history depth: one-minute candles on the day after BIP's launch, and the 350 cap
const d0 = Math.floor(Date.parse('2025-07-19T12:00:00Z') / 1000);
for (const id of ['BIP-20DEC30-CDE', 'BTC-USD']) {
  const c = await candles(id, d0, d0 + 299 * 60);
  console.log(`\n${id} one-minute candles 2025-07-19 12:00-17:00Z: ${c.length}; first ${JSON.stringify(c[c.length - 1])}`);
}
const big = await get(`${BASE}/BIP-20DEC30-CDE/candles?start=${d0}&end=${d0 + 359 * 60}&granularity=ONE_MINUTE`);
console.log('360-candle request status', big.status, big.body ?? (big.json.candles.length + ' candles'));
console.log('requests', reqs);
