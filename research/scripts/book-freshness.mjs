// Are the public REST order books live or cached? Poll one Kalshi market and its Polymarket US twin as fast as
// politely possible for a short window and report, per venue: response cache headers, how often the top of book
// changes, and the gaps between changes. A cached endpoint shows changes only at multiples of its TTL and identical
// payloads in between even while the other venue moves. Read-only.
//
//   node scripts/book-freshness.mjs <kalshiTicker> <polymarketUsSlug> [--seconds 60] [--every 300]
const [ticker, slug] = process.argv.slice(2).filter((a) => !a.startsWith("--") && !/^\d+$/.test(a));
const opt = (f, d) => (process.argv.includes(`--${f}`) ? Number(process.argv[process.argv.indexOf(`--${f}`) + 1]) : d);
const seconds = opt("seconds", 60), every = opt("every", 300);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const K = `https://api.elections.kalshi.com/trade-api/v2/markets/${ticker}/orderbook`;
const P = `https://gateway.polymarket.us/v1/markets/${slug}/book`;
const B = `https://gateway.polymarket.us/v1/markets/${slug}/bbo`;

async function get(url) {
  const t0 = Date.now();
  const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "research-readonly/1.0" }, signal: AbortSignal.timeout(8000) });
  const text = await r.text();
  return { t: Date.now(), ms: Date.now() - t0, status: r.status, headers: r.headers, text };
}
const kTop = (j) => {
  const ob = j.orderbook_fp ?? j.orderbook ?? {};
  const yes = ob.yes_dollars ?? ob.yes ?? [], no = ob.no_dollars ?? ob.no ?? [];
  const best = (a) => a.reduce((m, x) => (Number(x[0]) > m[0] ? [Number(x[0]), Number(x[1])] : m), [0, 0]);
  const yb = best(yes), nb = best(no);
  return `${yb[0]}x${yb[1]} / ${(1 - nb[0]).toFixed(4)}x${nb[1]}`;
};
const pTop = (j) => {
  const md = j.marketData ?? {};
  const lv = (a, pick) => (a ?? []).map((x) => [Number(x.px?.value), Number(x.qty)]).filter((x) => x[1] >= 1).sort(pick)[0] ?? [0, 0];
  const b = lv(md.bids, (x, y) => y[0] - x[0]), a = lv(md.offers, (x, y) => x[0] - y[0]);
  return `${b[0]}x${b[1]} / ${a[0]}x${a[1]}`;
};

const first = await Promise.all([get(K), get(P), get(B)]);
for (const [name, r] of [["kalshi book", first[0]], ["pmus book", first[1]], ["pmus bbo", first[2]]]) {
  const h = {};
  for (const k of ["cache-control", "age", "x-cache", "cf-cache-status", "etag", "expires", "last-modified", "via", "server", "date", "x-served-by", "x-cache-hits"]) if (r.headers.get(k)) h[k] = r.headers.get(k);
  console.log(`${name}: HTTP ${r.status} in ${r.ms} ms; headers ${JSON.stringify(h)}`);
}
const series = { k: [], p: [], b: [] };
const end = Date.now() + seconds * 1000;
let n = 0;
while (Date.now() < end) {
  const t0 = Date.now();
  try {
    const [k, p, b] = await Promise.all([get(K), get(P), get(B)]);
    n++;
    const bj = JSON.parse(b.text).marketData ?? {};
    series.k.push({ t: k.t, v: kTop(JSON.parse(k.text)) });
    series.p.push({ t: p.t, v: pTop(JSON.parse(p.text)) });
    series.b.push({ t: b.t, v: `${bj.bestBid?.value}/${bj.bestAsk?.value} st ${bj.sharesTraded} lt ${bj.lastTradePx?.value}`, sample: bj.lastPriceSample?.ts });
  } catch (e) {
    console.log(`! ${e.message}`);
  }
  await sleep(Math.max(0, every - (Date.now() - t0)));
}
console.log(`\n${n} polls over ${seconds} s (every ~${every} ms)`);
for (const [name, s] of [["kalshi book (top bid / top ask)", series.k], ["pmus book (top bid / top ask, sizes >= 1)", series.p], ["pmus bbo", series.b]]) {
  const changes = [];
  for (let i = 1; i < s.length; i++) if (s[i].v !== s[i - 1].v) changes.push(s[i].t);
  const gaps = changes.slice(1).map((t, i) => t - changes[i]).sort((a, b) => a - b);
  const q = (p) => (gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] : NaN);
  console.log(`${name}: ${changes.length} changes; gap between changes ms: min ${gaps[0]}, median ${q(0.5)}, p90 ${q(0.9)}, max ${gaps[gaps.length - 1]}`);
}
// Timeline of the last 40 polls, so lead and lag are visible by eye.
console.log("\nlast polls (time, Kalshi top, Polymarket US top, Polymarket US bbo):");
for (let i = Math.max(0, series.k.length - 40); i < series.k.length; i++)
  console.log(`${new Date(series.k[i].t).toISOString().slice(11, 23)}  K ${series.k[i].v.padEnd(28)} P ${series.p[i].v.padEnd(26)} bbo ${series.b[i].v} (sample ${String(series.b[i].sample).slice(11, 23)})`);
