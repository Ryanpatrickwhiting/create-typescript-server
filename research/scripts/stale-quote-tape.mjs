// Were the Polymarket US quotes that trailed Kalshi actually traded? (read-only)
//
//   node scripts/stale-quote-tape.mjs data/crypto-fresh/cross-2026-12-03.jsonl data/pmus-tape/20261203-cpc.csv [--min 20] [--before 15] [--after 30]
//
// Takes the fresh-quote samples (Polymarket US cache age <= 1 s, not a control read, read skew <= 500 ms) of a
// cross-crypto recording whose best net fill under the `api` fee is at least --min dollars. For each it prints,
// second by second from --before seconds before the read to --after seconds after it:
//   - Polymarket US executions in that market from the public time-and-sales tape (price range and quantity);
//   - Kalshi's public trades in the matched market (price range and contracts), from GET /markets/trades.
// It then counts the Polymarket US quantity that printed on the stale side of the quote after the read: at or
// below the recorded ask when the fill bought YES on Polymarket US, at or above the recorded bid when it sold.
// The tape has no aggressor side, so a print at the stale price is evidence that the quote traded, not of who
// took it.
import { createReadStream, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (f, d) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const recFile = args.find((a) => a.endsWith(".jsonl"));
const tapeFile = args.find((a) => a.endsWith(".csv"));
if (!recFile || !tapeFile) throw new Error("usage: stale-quote-tape.mjs <recording.jsonl> <tape.csv> [--min 20] [--before 15] [--after 30]");
const minNet = Number(opt("min", "20")), before = Number(opt("before", "15")) * 1000, after = Number(opt("after", "30")) * 1000;
const NL = String.fromCharCode(10);

const events = [];
for (const l of readFileSync(recFile, "utf8").split(NL)) {
  if (!l) continue;
  const r = JSON.parse(l);
  const best = (r.api ?? []).slice().sort((x, y) => y.net - x.net)[0];
  if (!best || best.net < minNet || r.ctl || !(r.age <= 1) || Math.abs(r.skew) > 500) continue;
  events.push({ ...r, best });
}
const slugs = new Set(events.map((e) => e.p));
console.log(`${events.length} fresh-quote fills with net >= $${minNet} in ${recFile}; reading ${tapeFile} for ${slugs.size} markets`);

function tapeMs(s) {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?([+-]\d\d:\d\d|Z)$/.exec(s);
  return m ? Date.parse(m[1] + m[3]) + (m[2] ? Number(`0.${m[2]}`) * 1000 : 0) : NaN;
}
const prints = new Map(); // slug -> [t, price, qty][]
{
  let rest = "";
  const take = (l) => {
    const p = l.split(",");
    if (p.length !== 4 || !slugs.has(p[1])) return;
    const t = tapeMs(p[0]);
    if (!Number.isFinite(t)) return;
    if (!prints.has(p[1])) prints.set(p[1], []);
    prints.get(p[1]).push([t, Number(p[2]), Number(p[3])]);
  };
  for await (const chunk of createReadStream(tapeFile, { encoding: "utf8" })) {
    const parts = (rest + chunk).split(NL);
    rest = parts.pop();
    for (const l of parts) take(l.replace(/\r$/, ""));
  }
  take(rest);
}

const iso = (t) => new Date(t).toISOString().slice(11, 23);
const sec = (t) => new Date(Math.floor(t / 1000) * 1000).toISOString().slice(11, 19);
async function kalshiTrades(ticker, from, to) {
  const url = `https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=${ticker}&min_ts=${Math.floor(from / 1000)}&max_ts=${Math.ceil(to / 1000)}&limit=1000`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": "research-readonly/1.0" } });
    if (res.ok) return ((await res.json()).trades ?? []).map((t) => [Date.parse(t.created_time), Number(t.yes_price_dollars), Number(t.count_fp), t.taker_side]);
    if (res.status !== 429) throw new Error(`HTTP ${res.status} ${url}`);
    await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
  }
  throw new Error(`HTTP 429 ${url}`);
}

let totalStale = 0, totalStaleUsd = 0, eventsWithStale = 0;
for (const e of events) {
  const buyPm = e.best.dir === "noA_yesB"; // the fill buys YES on Polymarket US (lifts its ask); otherwise it sells there (hits its bid)
  const quote = buyPm ? e.pa : e.pb; // [price, size]
  const from = e.ts - before, to = e.ts + after;
  const pm = (prints.get(e.p) ?? []).filter(([t]) => t >= from && t <= to);
  const k = await kalshiTrades(e.k, from, to);
  console.log(`\n${new Date(e.ts).toISOString().slice(0, 23)} ${e.k} | ${e.p}`);
  console.log(`  recorded: Kalshi ${e.kb?.[0]}/${e.ka?.[0]}; Polymarket US ${e.pb?.[0]} x${e.pb?.[1]} / ${e.pa?.[0]} x${e.pa?.[1]} (book last changed ${e.tt ? iso(e.tt) : "?"}); engine fill ${e.best.n} contracts, net $${e.best.net} ` +
    `(${buyPm ? `buy YES on Polymarket US at its ask ${quote?.[0]}` : `sell YES on Polymarket US at its bid ${quote?.[0]}`})`);
  const bySec = new Map();
  const add = (t, venue, price, qty) => {
    const key = sec(t);
    if (!bySec.has(key)) bySec.set(key, { p: null, k: null });
    const o = bySec.get(key);
    o[venue] ??= { lo: price, hi: price, qty: 0, n: 0 };
    o[venue].lo = Math.min(o[venue].lo, price); o[venue].hi = Math.max(o[venue].hi, price); o[venue].qty += qty; o[venue].n++;
  };
  for (const [t, price, qty] of pm) add(t, "p", price, qty);
  for (const [t, price, qty] of k) add(t, "k", price, qty);
  const show = (o) => (o ? `${o.lo === o.hi ? o.lo : `${o.lo}-${o.hi}`} x${o.qty.toFixed(0)} (${o.n})` : "-");
  for (const key of [...bySec.keys()].sort()) {
    const o = bySec.get(key);
    console.log(`    ${key}${key === sec(e.ts) ? " <read" : "      "} Polymarket US ${show(o.p).padEnd(26)} Kalshi ${show(o.k)}`);
  }
  // Prints on the stale side of the recorded quote, from the moment the Polymarket US book last changed.
  const since = Math.min(e.ts, e.tt ?? e.ts);
  const stale = pm.filter(([t, price]) => t >= since && quote && (buyPm ? price <= quote[0] + 1e-9 : price >= quote[0] - 1e-9));
  const qty = stale.reduce((s, x) => s + x[2], 0);
  // What that quantity was worth against Kalshi's recorded opposite quote, before fees.
  const kOpp = buyPm ? e.kb?.[0] : e.ka?.[0];
  const gross = stale.reduce((s, [, price, q]) => s + q * (buyPm ? kOpp - price : price - kOpp), 0);
  if (qty > 0) { eventsWithStale++; totalStale += qty; totalStaleUsd += gross; }
  console.log(`  Polymarket US prints ${buyPm ? "at or below the recorded ask" : "at or above the recorded bid"} from ${iso(since)} to ${iso(to)}: ${stale.length} executions, ${qty.toFixed(2)} contracts` +
    (stale.length ? `, first ${iso(stale[0][0])}, last ${iso(stale[stale.length - 1][0])}; against Kalshi's recorded ${buyPm ? "bid" : "ask"} ${kOpp} that is $${gross.toFixed(2)} before fees` : "") +
    `; all Polymarket US executions in the window: ${pm.length}`);
}
console.log(`\n${eventsWithStale} of ${events.length} events had Polymarket US executions on the stale side of the recorded quote: ${totalStale.toFixed(2)} contracts, $${totalStaleUsd.toFixed(2)} before fees against Kalshi's recorded quote`);
