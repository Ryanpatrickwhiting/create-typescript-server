// Kalshi vs Polymarket US head-to-head contests (games, matches, fights), matched by date and both competitor names
// from the universe files written by scripts/universe.mjs. SCREEN ONLY, on listed best quotes: every hit has to be
// re-priced on live order books and its two rule texts read (ties, overtime, postponement and cancellation differ by
// venue and by league) before it is believed.
//
//   node scripts/cross-games.mjs [--dir data/universe] [--min 0.0] [--pmus-coef 0.0695] [--out file.json]
//
// A Polymarket US two-way market pays YES when its "long" competitor wins. Kalshi lists one market per competitor.
// With L = the long competitor and S = the other one, the screened two-leg structures are:
//   A  PMUS YES(L) + Kalshi NO(L)    pays at least 1 unless the venues void differently
//   B  PMUS NO(L)  + Kalshi YES(L)   pays 1 if someone wins; a draw or void can lose both legs
//   D  PMUS NO(L)  + Kalshi NO(S)    pays at least 1 (PMUS NO pays when S wins... and a draw pays Kalshi NO)
//   C  PMUS YES(L) + Kalshi YES(S)   pays 1 if someone wins; a draw can lose both legs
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

const STOP = new Set(["fc", "cf", "sc", "afc", "the", "de", "club", "team", "university", "of", "at", "vs"]);
/** Name tokens: lowercase, accents and punctuation removed, "st" -> "state", stop words dropped. */
function tokens(name) {
  return String(name ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/)
    .map((t) => (t === "st" ? "state" : t))
    .filter((t) => t && !STOP.has(t));
}
/** Share of the shorter name's tokens found in the longer one (a token also matches as a prefix: "l" ~ "lakers"). */
function sim(a, b) {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (!s.length) return 0;
  let hit = 0;
  for (const t of s) if (l.some((u) => u === t || (t.length <= 2 && u.startsWith(t)) || (t.length >= 4 && u.startsWith(t)))) hit++;
  return hit / s.length;
}
const jaccard = (a, b) => {
  const A = new Set(a), B = new Set(b);
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter || 1);
};
const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };

// Kalshi: events with exactly two (or three, with a draw market) active binary markets named after competitors.
const kByDay = new Map();
let kGames = 0;
for await (const line of lines(join(dir, "kalshi.jsonl"))) {
  if (!line) continue;
  const e = JSON.parse(line);
  if (e.category !== "Sports" || !/(GAME|MATCH|FIGHT|BOXING)/.test(e.series_ticker)) continue;
  const ms = (e.markets ?? []).filter((m) => m.status === "active");
  // Exactly two markets: a third (draw) market means a three-way regulation-time result, which is a different
  // product from a Polymarket US two-way winner or "to advance" market.
  if (ms.length !== 2) continue;
  const d = /-(\d{2})([A-Z]{3})(\d{2})/.exec(e.event_ticker);
  if (!d || !(d[2] in MONTHS)) continue;
  const day = Date.UTC(2000 + Number(d[1]), MONTHS[d[2]], Number(d[3])) / 86_400_000;
  const g = {
    event: e.event_ticker, series: e.series_ticker, title: e.title, day,
    sides: ms.map((m) => ({ ticker: m.ticker, name: m.yes_sub_title, tok: tokens(m.yes_sub_title), bid: num(m.yes_bid_dollars), ask: num(m.yes_ask_dollars),
      bidSize: num(m.yes_bid_size_fp), askSize: num(m.yes_ask_size_fp), close: m.close_time, rules: m.rules_primary })),
  };
  for (const k of [day - 1, day, day + 1]) {
    if (!kByDay.has(k)) kByDay.set(k, []);
    kByDay.get(k).push(g);
  }
  kGames++;
}

const hits = [];
let pGames = 0, matched = 0;
const perLeague = {};
for await (const line of lines(join(dir, "pmus.jsonl"))) {
  if (!line) continue;
  const e = JSON.parse(line);
  if (e.category !== "sports") continue;
  for (const m of e.markets ?? []) {
    if (m.marketType !== "moneyline" || !m.active || m.closed || m.status !== "MARKET_STATUS_OPEN") continue;
    const long = (m.marketSides ?? []).find((s) => s.long);
    const short = (m.marketSides ?? []).find((s) => !s.long);
    if (!long?.team?.name || !short?.team?.name || long.team.name === short.team.name) continue;
    pGames++;
    const start = Date.parse(m.gameStartTime ?? e.startTime);
    const slugDay = /(\d{4})-(\d{2})-(\d{2})/.exec(e.slug);
    const day = slugDay ? Date.UTC(+slugDay[1], +slugDay[2] - 1, +slugDay[3]) / 86_400_000 : Math.floor(start / 86_400_000);
    const lt = tokens(long.team.name), st = tokens(short.team.name);
    let best = null;
    for (const g of kByDay.get(day) ?? []) {
      for (const [i, j] of [[0, 1], [1, 0], [0, 2], [2, 0], [1, 2], [2, 1]]) {
        if (!g.sides[i] || !g.sides[j]) continue;
        const s1 = sim(lt, g.sides[i].tok), s2 = sim(st, g.sides[j].tok);
        if (s1 < 0.99 || s2 < 0.99) continue;
        // Containment alone cannot tell "Colorado" from "Colorado State": rank assignments by exact token overlap.
        const score = s1 + s2 + jaccard(lt, g.sides[i].tok) + jaccard(st, g.sides[j].tok) - Math.abs(g.day - day) * 0.01;
        if (!best || score > best.score) best = { score, g, L: g.sides[i], S: g.sides[j], ambiguous: false };
        else if (score === best.score && best.g !== g) best.ambiguous = true;
      }
    }
    if (!best || best.ambiguous) continue;
    matched++;
    const league = e.seriesSlug ?? "?";
    perLeague[league] = (perLeague[league] ?? 0) + 1;
    const pBid = num(m.bestBidQuote?.value), pAsk = num(m.bestAskQuote?.value);
    const { L, S, g } = best;
    const structures = [];
    const add = (name, legs, robust) => {
      if (legs.some((l) => !ok(l.price))) return;
      const edge = 1 - legs.reduce((s, l) => s + l.price + l.fee(l.price), 0);
      structures.push({ name, robust, edge: +edge.toFixed(4), legs: legs.map((l) => `${l.what} @ ${l.price.toFixed(3)}`) });
    };
    add("A", [{ what: `PMUS YES ${long.team.name}`, price: pAsk, fee: pFee }, { what: `Kalshi NO ${L.ticker}`, price: 1 - L.bid, fee: kFee }], true);
    add("B", [{ what: `PMUS NO ${long.team.name}`, price: 1 - pBid, fee: pFee }, { what: `Kalshi YES ${L.ticker}`, price: L.ask, fee: kFee }], false);
    add("D", [{ what: `PMUS NO ${long.team.name}`, price: 1 - pBid, fee: pFee }, { what: `Kalshi NO ${S.ticker}`, price: 1 - S.bid, fee: kFee }], true);
    add("C", [{ what: `PMUS YES ${long.team.name}`, price: pAsk, fee: pFee }, { what: `Kalshi YES ${S.ticker}`, price: S.ask, fee: kFee }], false);
    const top = structures.sort((a, b) => b.edge - a.edge)[0];
    const row = { pmus: m.slug, pmusTitle: m.title, league, start: new Date(start).toISOString(), kalshi: g.event, kalshiTitle: g.title, kalshiMarkets: g.sides.length,
      pBid, pAsk, kL: [L.bid, L.ask], kS: [S.bid, S.ask], best: top, all: structures };
    if (top && top.edge > minEdge) hits.push(row);
  }
}
hits.sort((a, b) => b.best.edge - a.best.edge);
console.log(JSON.stringify({ kalshiContests: kGames, pmusTwoWayMarkets: pGames, matched, hits: hits.length, pmusCoef: pCoef }));
console.log("matched by league:", Object.entries(perLeague).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
for (const h of hits.slice(0, Number(arg("top", "40"))))
  console.log(`${h.best.edge.toFixed(4)} ${h.best.name}${h.best.robust ? "" : "*"} ${h.league.padEnd(12)} ${h.start.slice(0, 16)} ${h.pmus} ~ ${h.kalshi} | P ${h.pBid}/${h.pAsk} K(L) ${h.kL.join("/")} K(S) ${h.kS.join("/")} | ${h.best.legs.join(" + ")}`);
if (arg("out", "")) writeFileSync(arg("out", ""), JSON.stringify(hits, null, 1));
