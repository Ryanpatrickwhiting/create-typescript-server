// Test N diagnostic (main agent): the pilot read one of Kalshi's two tickers per game.
// This reads Novig's book and BOTH Kalshi tickers for the paired games still open, and applies
// the pilot's lock and confirmation rules with the cheaper Kalshi route level by level.
// Read-only, public unauthenticated endpoints only.
//
// Usage: node scripts/novig-kalshi/diagnostic-both-tickers.mjs <data dir> <end ISO time>
import fs from "node:fs";

const dir = process.argv[2];
const endMs = Date.parse(process.argv[3]);
if (!dir || !Number.isFinite(endMs)) throw new Error("usage: <data dir> <end ISO time>");
const outDir = dir + "/diagnostic";
fs.mkdirSync(outDir, { recursive: true });
const pairs = JSON.parse(fs.readFileSync(dir + "/pairs.json", "utf8")).pairs;
const CAP = { novig: 3000, kalshi: 6000 };
const count = { novig: 0, kalshi: 0 };
const lastAt = { novig: 0, kalshi: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (s) => fs.appendFileSync(outDir + "/progress.log", `${new Date().toISOString()} ${s}\n`);

async function get(host, url) {
  if (count[host] >= CAP[host]) throw new Error(`${host} request cap reached`);
  const wait = lastAt[host] + 1250 - Date.now();
  if (wait > 0) await sleep(wait);
  lastAt[host] = Date.now();
  count[host]++;
  const r = await fetch(url, { headers: { "user-agent": "research-readonly/1.0", accept: "application/json" } });
  if (r.status === 429 || r.status === 401 || r.status === 403) throw new Error(`${host} answered ${r.status}, stopping`);
  if (!r.ok) return { status: r.status, body: null, at: Date.now(), xcache: null };
  return { status: 200, body: await r.json(), at: Date.now(), xcache: r.headers.get("x-cache") };
}
const novigUrl = (p) => `https://api.novig.com/v3/public/catalog/markets/${encodeURIComponent(p.novigMarketId)}/book`;
const kalshiUrl = (t) => `https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent(t)}/orderbook`;

// price keys are integers in tenths of a cent
function novigBids(raw, id) {
  const m = new Map();
  for (const o of raw?.orders?.[id] ?? []) {
    const p = Math.round(Number(o.price) * 1000), q = Number(o.qty) / 100;
    if (p > 0 && p < 1000 && q > 0) m.set(p, (m.get(p) ?? 0) + q);
  }
  return m;
}
function kalshiBids(raw, side) {
  const m = new Map();
  for (const lv of raw?.orderbook_fp?.[side] ?? []) {
    const p = Math.round(Number(lv[0]) * 1000), q = Number(lv[1]);
    if (p > 0 && p < 1000 && q > 0) m.set(p, (m.get(p) ?? 0) + q);
  }
  return m;
}
const asks = (bidsOther, route) =>
  [...bidsOther.entries()].map(([p, q]) => ({ p: (1000 - p) / 1000, q: Math.floor(q), route })).filter((x) => x.q >= 1);
const ceilCent = (x) => Math.ceil(Math.round(x * 100 * 1e6) / 1e6) / 100;

// Walk Novig's asks against Kalshi asks (one or two routes); Kalshi fee rounded up per route's order.
function walk(nAsksIn, kAsksIn, coeff) {
  const n = nAsksIn.map((x) => ({ ...x })).sort((a, b) => a.p - b.p);
  const k = kAsksIn.map((x) => ({ ...x })).sort((a, b) => a.p - b.p);
  let i = 0, j = 0, size = 0, gross = 0, nFee = 0;
  const kRaw = [0, 0];
  let best = { profit: 0, size: 0 };
  while (i < n.length && j < k.length) {
    const pn = n[i].p, pk = k[j].p;
    if (pn + pk + coeff * pn * (1 - pn) + 0.07 * pk * (1 - pk) >= 1) break;
    const q = Math.min(n[i].q, k[j].q);
    size += q; gross += q * (pn + pk); nFee += q * coeff * pn * (1 - pn); kRaw[k[j].route] += q * 0.07 * pk * (1 - pk);
    const profit = size - gross - nFee - ceilCent(kRaw[0]) - ceilCent(kRaw[1]);
    if (profit > best.profit) best = { profit, size };
    n[i].q -= q; k[j].q -= q;
    if (n[i].q === 0) i++;
    if (k[j].q === 0) j++;
  }
  const top = n.length && k.length ? { novig: n[0].p ?? null, kalshi: k[0].p ?? null } : null;
  return { ...best, top };
}

function evaluate(p, nv, k0, k1, atMs) {
  const coeff = atMs < p.startsTs ? 0.03 : 0.06;
  const nb0 = novigBids(nv, p.novigOutcome0Id), nb1 = novigBids(nv, p.novigOutcome1Id);
  // team 0 on Kalshi: YES on ticker 0 (against its NO bids), or NO on ticker 1 (against its YES bids)
  const t0r0 = asks(kalshiBids(k0, "no_dollars"), 0), t0r1 = asks(kalshiBids(k1, "yes_dollars"), 1);
  // team 1 on Kalshi: NO on ticker 0 (against its YES bids), or YES on ticker 1 (against its NO bids)
  const t1r0 = asks(kalshiBids(k0, "yes_dollars"), 0), t1r1 = asks(kalshiBids(k1, "no_dollars"), 1);
  const nT0 = asks(nb1, 0), nT1 = asks(nb0, 0);
  const res = {};
  // A: team 0 on Novig + team 1 on Kalshi.  B: team 1 on Novig + team 0 on Kalshi.
  for (const [name, nA, kR0, kR1] of [["A", nT0, t1r0, t1r1], ["B", nT1, t0r0, t0r1]]) {
    res[name] = { both: walk(nA, [...kR0, ...kR1], coeff), one: walk(nA, kR0, coeff) };
  }
  return { coeff, res };
}

async function read(p) {
  const nv = await get("novig", novigUrl(p));
  if (nv.status !== 200) return { gone: nv.status };
  const k0 = await get("kalshi", kalshiUrl(p.kalshiTicker));
  const k1 = await get("kalshi", kalshiUrl(p.kalshiComplementTicker));
  if (k0.status !== 200 || k1.status !== 200) return { kalshiMissing: true };
  return { nv, k0, k1 };
}

let open = [...pairs];
let sweep = 0, snapshots = 0, candidates = 0, confirmed = 0;
log(`start pairs=${open.length} end=${new Date(endMs).toISOString()}`);
try {
  while (Date.now() < endMs && open.length > 0) {
    sweep++;
    const sweepStart = Date.now();
    const still = [];
    for (const p of open) {
      if (Date.now() >= endMs) { still.push(p); continue; }
      const r1 = await read(p);
      if (r1.gone) { log(`dropped ${p.pairId} novig ${r1.gone}`); continue; }
      still.push(p);
      if (r1.kalshiMissing) continue;
      snapshots++;
      const e1 = evaluate(p, r1.nv.body, r1.k0.body, r1.k1.body, r1.nv.at);
      const row = { sweep, at: new Date(r1.nv.at).toISOString(), pair: p.pairId, live: r1.nv.at >= p.startsTs, coeff: e1.coeff,
        seq: r1.nv.body.seq ?? null, A: e1.res.A, B: e1.res.B };
      fs.appendFileSync(outDir + "/snapshots.jsonl", JSON.stringify(row) + "\n");
      for (const d of ["A", "B"]) {
        if (!(e1.res[d].both.profit > 0)) continue;
        candidates++;
        // second reading 6 to 20 seconds later; only its prices and sizes count
        const wait = r1.nv.at + 8000 - Date.now();
        if (wait > 0) await sleep(wait);
        const r2 = await read(p);
        const c = { sweep, pair: p.pairId, dir: d, live: row.live, read1At: row.at, read1: e1.res[d], seq1: row.seq };
        if (r2.gone || r2.kalshiMissing) { c.outcome = "second reading failed"; }
        else {
          const delay = r2.nv.at - r1.nv.at;
          const e2 = evaluate(p, r2.nv.body, r2.k0.body, r2.k1.body, r2.nv.at);
          const seq2 = r2.nv.body.seq ?? null;
          const sameBook = JSON.stringify(r1.nv.body.orders) === JSON.stringify(r2.nv.body.orders);
          const fresh = (seq2 !== null && row.seq !== null && seq2 > row.seq) ||
            (seq2 === row.seq && sameBook && /miss/i.test(r2.nv.xcache ?? ""));
          c.delayMs = delay; c.seq2 = seq2; c.xcache2 = r2.nv.xcache; c.fresh = fresh; c.read2 = e2.res[d]; c.coeff2 = e2.coeff;
          c.raw2 = { novig: r2.nv.body, k0: r2.k0.body, k1: r2.k1.body };
          if (delay < 6000 || delay > 20000) c.outcome = "second reading outside 6 to 20 seconds";
          else if (!fresh) c.outcome = "Novig book not shown fresh";
          else if (!(e2.res[d].both.profit > 0)) c.outcome = "gone at second reading";
          else { c.outcome = "confirmed"; confirmed++; }
        }
        c.raw1 = { novig: r1.nv.body, k0: r1.k0.body, k1: r1.k1.body };
        fs.appendFileSync(outDir + "/candidates.jsonl", JSON.stringify(c) + "\n");
        log(`candidate ${p.pairId} dir ${d} read1 $${e1.res[d].both.profit.toFixed(2)} x${e1.res[d].both.size} -> ${c.outcome}` +
          (c.read2 ? ` read2 $${c.read2.both.profit.toFixed(2)} x${c.read2.both.size} (one ticker $${c.read2.one.profit.toFixed(2)})` : ""));
        break; // one confirmation per pair per sweep
      }
    }
    open = still;
    log(`sweep ${sweep} open=${open.length} snapshots=${snapshots} candidates=${candidates} confirmed=${confirmed} novig_req=${count.novig} kalshi_req=${count.kalshi} secs=${((Date.now() - sweepStart) / 1000).toFixed(0)}`);
    const rest = sweepStart + 30000 - Date.now();
    if (rest > 0) await sleep(rest);
  }
  log(`finished sweeps=${sweep} snapshots=${snapshots} candidates=${candidates} confirmed=${confirmed} novig_req=${count.novig} kalshi_req=${count.kalshi}`);
} catch (err) {
  log(`stopped: ${err.message} sweeps=${sweep} snapshots=${snapshots} candidates=${candidates} confirmed=${confirmed} novig_req=${count.novig} kalshi_req=${count.kalshi}`);
}
log("DONE");
