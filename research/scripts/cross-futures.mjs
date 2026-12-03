// Kalshi vs Polymarket US multi-candidate events (champions, nominees, award winners, "who will ..."), matched by
// their candidate lists and by price agreement, from the universe files written by scripts/universe.mjs.
// SCREEN ONLY, on listed best quotes. Two events with the same candidates can still ask different questions (win the
// title vs reach the final) or resolve differently (group winners, shared awards, dead heats): every hit has to be
// read and re-priced on live books before it is believed.
//
//   node scripts/cross-futures.mjs [--other pmus|pm] [--dir data/universe] [--min 0.0] [--pmus-coef 0.0695] [--out file.json] [--pairs]
//
// --other pm matches Kalshi against international Polymarket (pm.jsonl) instead of Polymarket US; the fee of each
// Polymarket market comes from its own feeSchedule (rate x (p(1-p))^exponent, zero where fees are disabled). In the
// output "P" then stands for international Polymarket.
//
// Per matched candidate (same YES outcome on both venues):
//   yesP_noK  buy YES on Polymarket US and NO on Kalshi      edge = kalshiBid - pmusAsk - fees
//   yesK_noP  buy YES on Kalshi and NO on Polymarket US      edge = pmusBid - kalshiAsk - fees
// Per matched event:
//   no-set    buy NO on every candidate at whichever venue bids higher; pays at least k-1 if at most one can win
import { createReadStream, writeFileSync } from "node:fs";
import { join } from "node:path";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const dir = arg("dir", "data/universe");
const minEdge = Number(arg("min", "0"));
const pCoef = Number(arg("pmus-coef", "0.0695"));
const kFee = (p) => 0.07 * p * (1 - p);
const pFee = (p) => pCoef * p * (1 - p);
const other = arg("other", "pmus");
if (!["pmus", "pm"].includes(other)) throw new Error("--other must be pmus or pm");
/** Candidates of one event of the other venue, or null if the event is not a multi-candidate event. */
function otherCands(e) {
  if (other === "pmus") {
    const ms = (e.markets ?? []).filter((m) => m.active && !m.closed && m.status === "MARKET_STATUS_OPEN" && m.marketType === "futures" && !m.assetPriceTerms);
    return ms.map((m) => ({ id: m.slug, label: m.title ?? m.question, tok: tokens(m.title ?? m.question), bid: num(m.bestBidQuote?.value), ask: num(m.bestAskQuote?.value), fee: pFee }));
  }
  const ms = (e.markets ?? []).filter((m) => m.active && !m.closed && m.acceptingOrders !== false && m.enableOrderBook && m.groupItemTitle && m.clobTokenIds);
  return ms.map((m) => {
    const fs = m.feesEnabled && m.feeSchedule?.rate > 0 ? m.feeSchedule : null;
    return { id: m.slug, label: m.groupItemTitle, tok: tokens(m.groupItemTitle), bid: num(m.bestBid), ask: num(m.bestAsk), token: JSON.parse(m.clobTokenIds)[0],
      feesEnabled: !!fs, feeSchedule: fs, fee: fs ? (p) => fs.rate * Math.pow(p * (1 - p), fs.exponent ?? 1) : () => 0 };
  });
}

async function* lines(path) {
  let rest = "";
  for await (const chunk of createReadStream(path, { encoding: "utf8" })) {
    const parts = (rest + chunk).split(String.fromCharCode(10));
    rest = parts.pop();
    yield* parts;
  }
  if (rest) yield rest;
}
const num = (x) => (x === undefined || x === null || x === "" ? NaN : Number(x));
const ok = (p) => Number.isFinite(p) && p > 0 && p < 1;
const STOP = new Set(["fc", "cf", "sc", "afc", "the", "de", "club", "team", "university", "of", "party"]);
function tokens(name) {
  return String(name ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/)
    .map((t) => (t === "st" ? "state" : t))
    .filter((t) => t && !STOP.has(t));
}
/** Candidate labels match when the shorter token list is contained in the longer one (prefixes count for 1-2 letter tokens). */
function same(a, b) {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (!s.length) return false;
  return s.every((t) => l.some((u) => u === t || (t.length <= 2 && u.startsWith(t))));
}
const jaccard = (a, b) => {
  const A = new Set(a), B = new Set(b);
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter || 1);
};

const minTitle = Number(arg("min-title", "0.5"));
const TITLE_STOP = new Set(["who", "will", "be", "in", "a", "an", "to", "on", "for", "by", "and", "or", "what", "which", "this", "is", "at", "s"]);
const SYN = { nominations: "nominees", nomination: "nominees", nominee: "nominees", winner: "win", winners: "win", wins: "win", champion: "champ", champions: "champ", championship: "champ",
  qualifiers: "qualify", qualifier: "qualify", finishers: "finish", finisher: "finish", prices: "price", football: "fb", basketball: "bb" };
const titleTokens = (t) => tokens(t).filter((x) => !TITLE_STOP.has(x)).map((x) => SYN[x] ?? x);
const kEvents = [];
const tokenIndex = new Map();
for await (const line of lines(join(dir, "kalshi.jsonl"))) {
  if (!line) continue;
  const e = JSON.parse(line);
  const ms = (e.markets ?? []).filter((m) => m.status === "active" && m.market_type === "binary" && !m.mve_collection_ticker && m.yes_sub_title);
  if (ms.length < 2 || /(GAME|MATCH|FIGHT|SPREAD|TOTAL)/.test(e.series_ticker)) continue;
  const ev = { id: e.event_ticker, title: e.title, me: e.mutually_exclusive === true, close: ms[0].close_time, exp: ms[0].expected_expiration_time,
    cands: ms.map((m) => ({ id: m.ticker, label: m.yes_sub_title, tok: tokens(m.yes_sub_title), bid: num(m.yes_bid_dollars), ask: num(m.yes_ask_dollars) })) };
  const idx = kEvents.push(ev) - 1;
  for (const t of new Set(ev.cands.flatMap((c) => c.tok))) {
    if (t.length < 3) continue;
    if (!tokenIndex.has(t)) tokenIndex.set(t, []);
    tokenIndex.get(t).push(idx);
  }
}

const mid = (c) => (ok(c.bid) && ok(c.ask) ? (c.bid + c.ask) / 2 : ok(c.ask) ? c.ask / 2 : ok(c.bid) ? (c.bid + 1) / 2 : NaN);
const out = [];
let pEvents = 0, matchedEvents = 0, matchedCands = 0;
for await (const line of lines(join(dir, other === "pmus" ? "pmus.jsonl" : "pm.jsonl"))) {
  if (!line) continue;
  const e = JSON.parse(line);
  const cands = otherCands(e);
  if (cands.length < 2) continue;
  pEvents++;
  // Kalshi events sharing candidate tokens, most shared first.
  const votes = new Map();
  for (const t of new Set(cands.flatMap((c) => c.tok))) for (const i of tokenIndex.get(t) ?? []) votes.set(i, (votes.get(i) ?? 0) + 1);
  const shortlist = [...votes].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([i]) => kEvents[i]);
  let best = null;
  for (const k of shortlist) {
    const pairs = [];
    const used = new Set();
    // Identical labels first, so that "Paris FC" can never take "Paris Saint-Germain"'s partner, nor "Milan" Inter
    // Milan's, nor "Donald Trump" Donald Trump Jr.'s; containment only for what is left.
    const done = new Set();
    for (const c of cands) {
      const pick = k.cands.find((kc) => !used.has(kc) && kc.tok.length === c.tok.length && jaccard(c.tok, kc.tok) === 1);
      if (pick) { used.add(pick); done.add(c); pairs.push({ p: c, k: pick }); }
    }
    // Candidates with the fewest possible partners choose first ("AC Milan" can only be Kalshi's "Milan", so
    // "Inter Milan" is left with "Inter").
    const options = (c) => k.cands.filter((kc) => !used.has(kc) && same(c.tok, kc.tok)).length;
    const rest = cands.filter((c) => !done.has(c)).map((c) => ({ c, n: options(c) })).filter((x) => x.n > 0).sort((a, b) => a.n - b.n).map((x) => x.c);
    for (const c of rest) {
      let pick = null, pickJ = 0;
      for (const kc of k.cands) {
        if (used.has(kc) || !same(c.tok, kc.tok)) continue;
        const j = jaccard(c.tok, kc.tok);
        if (j > pickJ) { pick = kc; pickJ = j; }
      }
      if (pick) { used.add(pick); pairs.push({ p: c, k: pick }); }
    }
    const need = Math.max(2, Math.ceil(0.5 * Math.min(cands.length, k.cands.length)));
    if (pairs.length < need) continue;
    // Same question => similar prices. Compare mids of the candidates that matter (either venue above 3 cents).
    const live = pairs.filter((x) => Math.max(mid(x.p) || 0, mid(x.k) || 0) > 0.03 && Number.isFinite(mid(x.p)) && Number.isFinite(mid(x.k)));
    if (live.length < 2) continue;
    const diffs = live.map((x) => Math.abs(mid(x.p) - mid(x.k))).sort((a, b) => a - b);
    const med = diffs[Math.floor(diffs.length / 2)];
    // The same candidate list serves many different questions (champion, last place, playoff qualifier, award):
    // require the two event titles to agree as well, and most priced candidates to agree within 8 cents.
    const titleSim = jaccard(titleTokens(e.title), titleTokens(k.title));
    const priced = live.filter((x) => Math.max(mid(x.p), mid(x.k)) > 0.1);
    const agree = priced.filter((x) => Math.abs(mid(x.p) - mid(x.k)) <= 0.08).length;
    if (titleSim < minTitle || priced.length < 1 || agree / priced.length < 0.7) continue;
    const score = pairs.length / Math.min(cands.length, k.cands.length) - med * 5 + titleSim;
    if (med <= 0.04 && (!best || score > best.score)) best = { k, pairs, med, score, titleSim };
  }
  if (!best) continue;
  matchedEvents++;
  matchedCands += best.pairs.length;
  const legs = [];
  for (const { p, k } of best.pairs) {
    if (ok(p.ask) && ok(k.bid)) {
      const edge = k.bid - p.ask - p.fee(p.ask) - kFee(1 - k.bid);
      if (edge > minEdge) legs.push({ kind: "yesP_noK", label: p.label, edge: +edge.toFixed(4), p: p.id, k: k.id, token: p.token, feesEnabled: p.feesEnabled, feeSchedule: p.feeSchedule, quotes: `P ask ${p.ask} / K bid ${k.bid}` });
    }
    if (ok(k.ask) && ok(p.bid)) {
      const edge = p.bid - k.ask - kFee(k.ask) - p.fee(1 - p.bid);
      if (edge > minEdge) legs.push({ kind: "yesK_noP", label: p.label, edge: +edge.toFixed(4), p: p.id, k: k.id, token: p.token, feesEnabled: p.feesEnabled, feeSchedule: p.feeSchedule, quotes: `K ask ${k.ask} / P bid ${p.bid}` });
    }
  }
  // Cross-venue NO set over the matched candidates.
  let contrib = 0, n = 0;
  for (const { p, k } of best.pairs) {
    const cP = ok(p.bid) ? p.bid - p.fee(1 - p.bid) : -1, cK = ok(k.bid) ? k.bid - kFee(1 - k.bid) : -1;
    const c = Math.max(cP, cK);
    if (c > 0) { contrib += c; n++; }
  }
  const noSet = n >= 2 && best.k.me ? contrib - 1 : -1; // only where Kalshi flags the event mutually exclusive
  if (process.argv.includes("--pairs"))
    console.log(`PAIR ${e.slug} | ${e.title} ~ ${best.k.id} | ${best.k.title} | cands ${best.pairs.length}/${cands.length}/${best.k.cands.length} medDiff ${best.med.toFixed(3)}`);
  if (legs.length || noSet > minEdge)
    out.push({ other, pmus: e.slug, pmusTitle: e.title, kalshi: best.k.id, kalshiTitle: best.k.title, kalshiMutuallyExclusive: best.k.me, close: best.k.close, expected: best.k.exp,
      titleSim: +best.titleSim.toFixed(2), matched: best.pairs.length, medianMidDiff: +best.med.toFixed(4), noSet: +noSet.toFixed(4), legs: legs.sort((a, b) => b.edge - a.edge) });
}
out.sort((a, b) => (b.legs[0]?.edge ?? -1) - (a.legs[0]?.edge ?? -1));
console.log(JSON.stringify({ other, kalshiEvents: kEvents.length, otherMultiCandidateEvents: pEvents, matchedEvents, matchedCandidates: matchedCands, eventsWithHits: out.length, pmusCoef: pCoef }));
for (const h of out.slice(0, Number(arg("top", "40")))) {
  console.log(`${h.pmus} | ${String(h.pmusTitle).slice(0, 44)} ~ ${h.kalshi} | ${String(h.kalshiTitle).slice(0, 44)} | title ${h.titleSim} matched ${h.matched} medDiff ${h.medianMidDiff} | exp ${String(h.expected ?? h.close).slice(0, 10)} | noSet ${h.noSet}`);
  for (const l of h.legs.slice(0, 4)) console.log(`     ${l.kind} ${l.edge.toFixed(4)} ${String(l.label).slice(0, 34).padEnd(34)} ${l.quotes}   [${l.k} ~ ${l.p}]`);
}
if (arg("out", "")) writeFileSync(arg("out", ""), JSON.stringify(out, null, 1));
