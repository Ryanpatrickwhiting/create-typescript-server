// Summarize the recorder output of `scripts/cross-crypto.ts --record` (read-only analysis of real recorded books).
//
//   node scripts/cross-crypto-report.mjs data/crypto-fresh [--scenario api|rebate] [--max-skew 500] [--max-age 1|any]
//
// Polymarket US serves its book through a 30 s CDN cache, so only samples whose cache age (field "age", seconds) is
// at most --max-age compare the two venues at the same moment. Samples recorded before the age field existed have
// an unknown age and are used only with --max-age any. The first table shows how the hit rate depends on the age.
//
// An "episode" is a run of consecutive samples of one pair in which the engine found a net-positive two-leg fill in
// the same direction. Standing liquidity is counted once per episode (its first sample), never once per sample.
// "Survives one interval" asks whether the next sample of that pair (about 10 s later) still had a net-positive fill
// in the same direction: a taker who needs one sampling interval to react only gets those.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1]?.startsWith("--") !== true) ?? "data/crypto-cross";
const opt = (f, d) => (args.includes(`--${f}`) ? args[args.indexOf(`--${f}`) + 1] : d);
const scenario = opt("scenario", "api");
const maxSkew = Number(opt("max-skew", "500"));

const rows = [];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".jsonl")).sort())
  for (const line of readFileSync(join(dir, f), "utf8").split(String.fromCharCode(10))) if (line) rows.push(JSON.parse(line));
const maxAge = opt("max-age", "1");
const ageOk = (r) => maxAge === "any" || (r.age !== null && r.age !== undefined && r.age <= Number(maxAge));
const timely = rows.filter((r) => r.skew <= maxSkew);
const used = timely.filter(ageOk);
const gapMs = Number(opt("gap", "75")) * 1000; // consecutive samples of a pair further apart than this start a new episode
const byPair = new Map();
for (const r of used) {
  if (!byPair.has(r.k)) byPair.set(r.k, []);
  byPair.get(r.k).push(r);
}
const fmt = (ts) => new Date(ts).toISOString().replace("T", " ").slice(0, 19);
const symbolOf = (k) => k.replace(/^KX/, "").replace(/D?-.*/, "");

const episodes = [];
let hitRows = 0;
for (const [k, list] of byPair) {
  list.sort((a, b) => a.ts - b.ts);
  let open = null;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const fill = (r[scenario] ?? []).slice().sort((a, b) => b.net - a.net)[0];
    const gap = i > 0 ? r.ts - list[i - 1].ts : 0;
    if (fill) hitRows++;
    if (fill && open && open.dir === fill.dir && gap < gapMs) {
      open.samples++;
      open.end = r.ts;
      open.maxNet = Math.max(open.maxNet, fill.net);
      if (open.samples === 2) open.secondNet = fill.net;
    } else {
      if (open) episodes.push(open);
      open = fill ? { k, p: r.p, dir: fill.dir, start: r.ts, end: r.ts, samples: 1, firstNet: fill.net, firstN: fill.n, firstRet: fill.ret, firstCost: fill.cost, maxNet: fill.net, secondNet: 0, toFixingMin: (r.t - r.ts) / 60000,
        kb: r.kb, ka: r.ka, pb: r.pb, pa: r.pa } : null;
    }
  }
  if (open) episodes.push(open);
}

const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const span = used.length ? [Math.min(...used.map((r) => r.ts)), Math.max(...used.map((r) => r.ts))] : [0, 0];
const hours = (span[1] - span[0]) / 3_600_000;
const skews = used.map((r) => r.skew).sort((a, b) => a - b);
const q = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : NaN);
console.log(`recorded ${fmt(span[0])} to ${fmt(span[1])} UTC (${hours.toFixed(2)} h); ${rows.length} samples, ${used.length} with read skew <= ${maxSkew} ms (median ${q(skews, 0.5)} ms, p95 ${q(skews, 0.95)} ms); ${byPair.size} distinct pairs`);
console.log(`fee scenario for Polymarket US leg: ${scenario}; Polymarket US cache age filter: ${maxAge === "any" ? "none" : "<= " + maxAge + " s"}`);
// Hit rate by cache age of the Polymarket US book: a real gap does not depend on it, a stale-quote artifact grows with it.
{
  const b = [["0-1", 0, 1], ["2-10", 2, 10], ["11-20", 11, 20], ["21-31", 21, 31], ["unknown", null, null]];
  const cell = ([name, lo, hi]) => {
    const rs = timely.filter((r) => (lo === null ? r.age === null || r.age === undefined : r.age !== null && r.age !== undefined && r.age >= lo && r.age <= hi));
    if (!rs.length) return null;
    const hit = rs.filter((r) => (r[scenario] ?? []).length);
    const net = hit.reduce((s2, r) => s2 + Math.max(...r[scenario].map((x) => x.net)), 0);
    return `  age ${name} s: ${rs.length} samples, ${hit.length} with a net-positive fill (${((hit.length / rs.length) * 100).toFixed(1)}%), sum over samples ${net.toFixed(2)}, mean per sample ${(net / rs.length).toFixed(3)}`;
  };
  console.log("by cache age of the Polymarket US book (all samples; sums count standing liquidity once per sample):");
  for (const x of b) { const c = cell(x); if (c) console.log(c); }
  // Matched comparison: each fresh sample (age <= 1 s) is followed about 15 s later by a control sample of the same
  // pair read from the cache on purpose ("ctl": 1). Same pairs, same minutes, only the staleness differs.
  const line = (name, rs) => {
    const hit = rs.filter((r) => (r[scenario] ?? []).length);
    const net = hit.reduce((s2, r) => s2 + Math.max(...r[scenario].map((x) => x.net)), 0);
    const big = hit.filter((r) => Math.max(...r[scenario].map((x) => x.net)) >= 20).length;
    return `  ${name}: ${rs.length} samples, ${hit.length} with a net-positive fill (${rs.length ? ((hit.length / rs.length) * 100).toFixed(2) : 0}%), ${big} with net >= $20, sum over samples $${net.toFixed(2)}`;
  };
  if (timely.some((r) => r.ctl === 1)) {
    console.log("matched comparison (same pairs, same minutes):");
    console.log(line("fresh, cache age <= 1 s", timely.filter((r) => r.ctl === 0 && r.age !== null && r.age <= 1)));
    console.log(line("control, read ~15 s later from the cache", timely.filter((r) => r.ctl === 1)));
  }
  const cs = {};
  for (const r of timely) cs[r.cs ?? "unknown"] = (cs[r.cs ?? "unknown"] ?? 0) + 1;
  console.log("  cache status: " + Object.entries(cs).map(([k, v]) => `${k} ${v}`).join(", "));
}
const ints = [];
for (const list of byPair.values()) { list.sort((a, b) => a.ts - b.ts); for (let i = 1; i < list.length; i++) ints.push(list[i].ts - list[i - 1].ts); }
ints.sort((a, b) => a - b);
console.log(`used samples: ${used.length}; median interval between samples of a pair ${(q(ints, 0.5) / 1000).toFixed(1)} s`);
console.log(`samples with a net-positive fill: ${hitRows} (${((hitRows / used.length) * 100).toFixed(1)}%)`);
const surv = episodes.filter((e) => e.samples >= 2);
console.log(`episodes: ${episodes.length}; lasting 2+ samples: ${surv.length} (${episodes.length ? ((surv.length / episodes.length) * 100).toFixed(0) : 0}%)`);
console.log(`net profit at the first sample of each episode: $${sum(episodes, (e) => e.firstNet).toFixed(2)} total, median $${q(episodes.map((e) => e.firstNet).sort((a, b) => a - b), 0.5)}, largest $${Math.max(0, ...episodes.map((e) => e.firstNet)).toFixed(2)}`);
console.log(`net profit still available one sample later: $${sum(surv, (e) => e.secondNet).toFixed(2)} over ${surv.length} episodes`);
console.log(`episodes with net >= $20 at first sample: ${episodes.filter((e) => e.firstNet >= 20).length}; at second sample: ${surv.filter((e) => e.secondNet >= 20).length}`);
const dur = episodes.map((e) => (e.end - e.start) / 1000).sort((a, b) => a - b);
console.log(`episode duration (s): median ${q(dur, 0.5)}, p90 ${q(dur, 0.9)}, max ${dur[dur.length - 1] ?? 0}`);
const byDir = {};
for (const e of episodes) byDir[e.dir] = (byDir[e.dir] ?? 0) + 1;
console.log(`direction: ${Object.entries(byDir).map(([d, n]) => `${d} ${n}`).join(", ")}  (yesA_noB = buy YES on Kalshi and NO on Polymarket US: Polymarket US bid above Kalshi ask)`);
const bySym = {};
for (const e of episodes) {
  const s = symbolOf(e.k);
  bySym[s] = bySym[s] ?? { n: 0, net: 0, net2: 0 };
  bySym[s].n++; bySym[s].net += e.firstNet; bySym[s].net2 += e.secondNet;
}
console.log("by underlying: " + Object.entries(bySym).map(([s, v]) => `${s} ${v.n} episodes $${v.net.toFixed(2)} (one sample later $${v.net2.toFixed(2)})`).join("; "));
const buckets = [[0, 10], [10, 30], [30, 60], [60, 1440], [1440, 1e9]];
console.log("by time to fixing at episode start: " + buckets.map(([a, b]) => {
  const es = episodes.filter((e) => e.toFixingMin >= a && e.toFixingMin < b);
  return `${a}-${b === 1e9 ? "" : b} min: ${es.length} ($${sum(es, (e) => e.firstNet).toFixed(2)})`;
}).join("; "));
console.log("\nlargest episodes (first sample):");
for (const e of episodes.slice().sort((a, b) => b.firstNet - a.firstNet).slice(0, 12))
  console.log(`  ${fmt(e.start)} ${e.k.padEnd(28)} ${e.dir} ${String(e.firstN).padStart(7)} contracts net $${e.firstNet.toFixed(2)} (${e.firstRet}%) lasted ${e.samples} samples, next sample $${e.secondNet.toFixed(2)}, ${e.toFixingMin.toFixed(0)} min to fixing | K ${e.kb?.[0]}/${e.ka?.[0]} P ${e.pb?.[0]}/${e.pa?.[0]}`);

// Polymarket US traded flow against Kalshi's hedge prices (needs the st/lt fields of the later recorder version).
// Between two consecutive samples of a pair, shares traded rose by dST at a last trade price lt. A maker who had
// sold at lt could hedge by buying YES on Kalshi at its ask; one who had bought at lt, by buying NO at 1 - bid.
let flowShares = 0, flowOutside = 0, flowEdge = 0, flowIntervals = 0;
for (const list of byPair.values()) {
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1], b = list[i];
    if (a.st == null || b.st == null || b.lt == null || b.ts - a.ts > gapMs) continue;
    const d = b.st - a.st;
    if (!(d > 0)) continue;
    flowIntervals++;
    flowShares += d;
    const kFee = (p) => 0.07 * p * (1 - p);
    // Hedge prices from the Kalshi book at the START of the interval (what a quoting maker would have known).
    const sellEdge = a.ka ? b.lt - a.ka[0] - kFee(a.ka[0]) : -1; // maker sold YES at lt, buys YES on Kalshi
    const buyEdge = a.kb ? a.kb[0] - b.lt - kFee(1 - a.kb[0]) : -1; // maker bought YES at lt, buys NO on Kalshi
    const edge = Math.max(sellEdge, buyEdge);
    if (edge > 0) { flowOutside += d; flowEdge += edge * d; }
  }
}
if (flowIntervals)
  console.log(`\nPolymarket US traded flow in watched pairs: ${flowShares.toFixed(0)} shares over ${flowIntervals} intervals with trades; ${flowOutside.toFixed(0)} shares (${((flowOutside / flowShares) * 100).toFixed(1)}%) printed at a last-trade price outside Kalshi's fee-adjusted quotes, worth $${flowEdge.toFixed(2)} to a maker hedging on Kalshi (upper bound: assumes the whole interval's volume traded at the last price and that the maker held the best quote)`);
