// Local universe screen for:
// (A) Cross-event logical implications on Kalshi (A => B: bid(A) > ask(B) + fees)
//     1. Spread (win by > X) => Game Winner (NFL, NBA, NCAAMB, NCAAWB, NCAAF, NHL)
//     2. 1st TD scorer => Anytime TD scorer (NFL)
//     3. Golf Tournament Winner => Top 5 => Top 10 => Top 20
//     4. Oscar Winner => Oscar Nominee (Picture, Actor, Actress, Director, etc.)
//     5. Crypto Monthly Barrier => Yearly Barrier (BTC/ETH min/max)
// (B) Pre-listed exact-matchup combination bounds:
//     - KXNFLSBOUTCOME (Team A beats Team B) vs KXSB (Team A wins Super Bowl)
//     - KXNBAFINALSOUTCOME (Team A beats Team B) vs KXNBA (Team A wins NBA Finals)
//
// Zero network calls (reads local kalshi.jsonl). Any hits must then be verified on live order books + rules!
//
//   node scripts/ideas-gemini/cross-event-screen.mjs [--dir C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe]
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const dir = arg("dir", "C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe");
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };
const fee = (p) => 0.07 * Math.min(1, Math.max(0, p)) * (1 - Math.min(1, Math.max(0, p)));

const TARGET_SERIES = new Set([
  "KXNFLGAME", "KXNFLSPREAD", "KXNFLTD", "KXNFLFIRSTTD",
  "KXNBAGAME", "KXNBASPREAD",
  "KXNCAAMBGAME", "KXNCAAMBSPREAD",
  "KXNCAAWBGAME", "KXNCAAWBSPREAD",
  "KXNCAAFGAME", "KXNCAAFSPREAD",
  "KXNHLGAME", "KXNHLSPREAD",
  "KXPGATOUR", "KXPGATOP5", "KXPGATOP10", "KXPGATOP20",
  "KXOSCARPIC", "KXOSCARNOMPIC", "KXOSCARACTO", "KXOSCARNOMACTO", "KXOSCARACTR", "KXOSCARNOMACTR", "KXOSCARDIR", "KXOSCARNOMDIR",
  "KXBTCMINMON", "KXBTCMINY", "KXBTCMAXMON", "KXBTCMAXY",
  "KXETHMINMON", "KXETHMINY", "KXETHMAXMON", "KXETHMAXY",
  "KXNFLSBOUTCOME", "KXSB", "KXNBAFINALSOUTCOME", "KXNBA",
]);

const bySeries = new Map();
const rl = createInterface({ input: createReadStream(join(dir, "kalshi.jsonl")), crlfDelay: Infinity });
for await (const line of rl) {
  if (!line) continue;
  const ev = JSON.parse(line);
  if (!TARGET_SERIES.has(ev.series_ticker)) continue;
  if (!bySeries.has(ev.series_ticker)) bySeries.set(ev.series_ticker, []);
  bySeries.get(ev.series_ticker).push(ev);
}

console.log("Loaded target series counts:");
for (const [s, evs] of [...bySeries.entries()].sort()) {
  console.log(`  ${s.padEnd(20)}: ${evs.length} events, ${evs.reduce((a, e) => a + (e.markets?.length || 0), 0)} markets`);
}

const hits = [];
let pairsChecked = 0;

function checkPair(family, mA, mB, note) {
  // Logical implication A => B: buy NO(A) at 1 - bidA + buy YES(B) at askB.
  const bidA = num(mA.yes_bid_dollars);
  const askB = num(mB.yes_ask_dollars);
  const bidSzA = num(mA.yes_bid_size_fp) || 0;
  const askSzB = num(mB.yes_ask_size_fp) || 0;
  if (!(bidA > 0 && bidA < 1 && askB > 0 && askB < 1)) return;
  pairsChecked++;
  const gross = bidA - askB;
  const f = fee(1 - bidA) + fee(askB);
  const net = gross - f;
  if (gross > 0) {
    hits.push({
      family,
      tickerA: mA.ticker,
      tickerB: mB.ticker,
      titleA: `${mA.title} [${mA.yes_sub_title || ""}]`,
      titleB: `${mB.title} [${mB.yes_sub_title || ""}]`,
      bidA, askB, bidSzA, askSzB, gross, fee: f, net, note,
      minSz: Math.min(bidSzA, askSzB),
    });
  }
}

// 1. Spread => Game Winner
const SPREAD_PAIRS = [
  ["KXNFLSPREAD", "KXNFLGAME"],
  ["KXNBASPREAD", "KXNBAGAME"],
  ["KXNCAAMBSPREAD", "KXNCAAMBGAME"],
  ["KXNCAAWBSPREAD", "KXNCAAWBGAME"],
  ["KXNCAAFSPREAD", "KXNCAAFGAME"],
  ["KXNHLSPREAD", "KXNHLGAME"],
];

for (const [spreadSer, gameSer] of SPREAD_PAIRS) {
  const gameBySuffix = new Map();
  for (const ev of bySeries.get(gameSer) || []) {
    const suffix = ev.event_ticker.slice(gameSer.length + 1); // e.g. 26DEC06MIADEN
    const byTeam = new Map();
    for (const m of ev.markets || []) {
      const code = m.ticker.split("-").pop();
      byTeam.set(code, m);
    }
    gameBySuffix.set(suffix, byTeam);
  }
  for (const ev of bySeries.get(spreadSer) || []) {
    const suffix = ev.event_ticker.slice(spreadSer.length + 1);
    const byTeam = gameBySuffix.get(suffix);
    if (!byTeam) continue;
    for (const m of ev.markets || []) {
      // Spread ticker ends with TEAM + number e.g. CLE10, meaning TEAM wins by over X points (floor_strike > 0)
      const tail = m.ticker.split("-").pop() || "";
      const match = /^([A-Z]+)(\d+)$/.exec(tail);
      if (!match) continue;
      const team = match[1];
      const strike = num(m.floor_strike);
      const gm = byTeam.get(team);
      if (gm && Number.isFinite(strike) && strike > 0) {
        checkPair(`${spreadSer}=>${gameSer}`, m, gm, `strike>${strike}`);
      }
    }
  }
}

// 2. 1st TD => Anytime TD (same game, same player suffix)
{
  const tdByGamePlayer = new Map();
  for (const ev of bySeries.get("KXNFLTD") || []) {
    const suffix = ev.event_ticker.slice("KXNFLTD".length + 1);
    for (const m of ev.markets || []) {
      const player = m.ticker.split("-").pop();
      tdByGamePlayer.set(`${suffix}|${player}`, m);
    }
  }
  for (const ev of bySeries.get("KXNFLFIRSTTD") || []) {
    const suffix = ev.event_ticker.slice("KXNFLFIRSTTD".length + 1);
    for (const m of ev.markets || []) {
      const player = m.ticker.split("-").pop();
      const td = tdByGamePlayer.get(`${suffix}|${player}`);
      if (td) checkPair("KXNFLFIRSTTD=>KXNFLTD", m, td, player);
    }
  }
}

// 3. Oscar Winner => Oscar Nominee
const OSCAR_PAIRS = [
  ["KXOSCARPIC", "KXOSCARNOMPIC"],
  ["KXOSCARACTO", "KXOSCARNOMACTO"],
  ["KXOSCARACTR", "KXOSCARNOMACTR"],
  ["KXOSCARDIR", "KXOSCARNOMDIR"],
];
for (const [winSer, nomSer] of OSCAR_PAIRS) {
  const nomByName = new Map();
  for (const ev of bySeries.get(nomSer) || []) {
    for (const m of ev.markets || []) {
      const key = (m.yes_sub_title || "").trim().toLowerCase();
      if (key) nomByName.set(key, m);
    }
  }
  for (const ev of bySeries.get(winSer) || []) {
    for (const m of ev.markets || []) {
      const key = (m.yes_sub_title || "").trim().toLowerCase();
      const nm = nomByName.get(key);
      if (nm) checkPair(`${winSer}=>${nomSer}`, m, nm, key);
    }
  }
}

// 4. Golf Winner => Top 5 => Top 10 (by event suffix + player sub_title)
{
  const golfMap = (ser) => {
    const map = new Map();
    for (const ev of bySeries.get(ser) || []) {
      const suffix = ev.event_ticker.slice(ser.length + 1);
      for (const m of ev.markets || []) {
        const key = `${suffix}|${(m.yes_sub_title || "").trim().toLowerCase()}`;
        map.set(key, m);
      }
    }
    return map;
  };
  const win = golfMap("KXPGATOUR"), t5 = golfMap("KXPGATOP5"), t10 = golfMap("KXPGATOP10");
  for (const [k, mW] of win) {
    if (t5.has(k)) checkPair("KXPGATOUR=>KXPGATOP5", mW, t5.get(k), k);
    if (t10.has(k)) checkPair("KXPGATOUR=>KXPGATOP10", mW, t10.get(k), k);
  }
  for (const [k, m5] of t5) {
    if (t10.has(k)) checkPair("KXPGATOP5=>KXPGATOP10", m5, t10.get(k), k);
  }
}

// 5. Crypto monthly barrier => yearly barrier
for (const [monSer, yrSer] of [["KXBTCMINMON", "KXBTCMINY"], ["KXETHMINMON", "KXETHMINY"], ["KXBTCMAXMON", "KXBTCMAXY"], ["KXETHMAXMON", "KXETHMAXY"]]) {
  const yrByStrike = new Map();
  for (const ev of bySeries.get(yrSer) || []) {
    for (const m of ev.markets || []) {
      const st = m.cap_strike ?? m.floor_strike;
      if (st != null) yrByStrike.set(Number(st), m);
    }
  }
  for (const ev of bySeries.get(monSer) || []) {
    for (const m of ev.markets || []) {
      const st = m.cap_strike ?? m.floor_strike;
      if (st != null && yrByStrike.has(Number(st))) {
        checkPair(`${monSer}=>${yrSer}`, m, yrByStrike.get(Number(st)), `strike=${st}`);
      }
    }
  }
}

// 6. Pre-listed exact-matchup combos: KXNFLSBOUTCOME vs KXSB & KXNBAFINALSOUTCOME vs KXNBA
function checkExactOutcomeCombos(comboSer, champSer) {
  const champByTeam = new Map();
  for (const ev of bySeries.get(champSer) || []) {
    for (const m of ev.markets || []) {
      const team = m.ticker.split("-").pop();
      champByTeam.set(team, m);
    }
  }
  const combosByWinner = new Map();
  const allCombos = [];
  for (const ev of bySeries.get(comboSer) || []) {
    for (const m of ev.markets || []) {
      allCombos.push(m);
      // Sample inspection
    }
  }
  console.log(`\n--- Pre-listed combo check: ${comboSer} (${allCombos.length} mkts) vs ${champSer} (${champByTeam.size} mkts) ---`);
  for (const m of allCombos.slice(0, 3)) {
    console.log("  sample combo:", m.ticker, "|", m.title, "| yes_sub:", m.yes_sub_title, "| bid/ask:", m.yes_bid_dollars, m.yes_ask_dollars);
  }
  // Parse winner from ticker suffix or yes_sub_title (e.g. "Kansas City beats Detroit" or ticker "-KC-DET" / "-KCDET")
  for (const m of allCombos) {
    const sub = m.yes_sub_title || m.title || "";
    // Match "<Winner> defeats <Loser>" or "<Winner> over <Loser>" or "<Winner> beats <Loser>"
    const mm = /^(.+?)\s+(?:defeats|over|beats)\s+(.+)$/i.exec(sub.trim());
    if (!mm) continue;
    const winnerName = mm[1].trim().toLowerCase();
    // Match against champ market yes_sub_title
    let champM = null;
    for (const cm of champByTeam.values()) {
      if ((cm.yes_sub_title || "").trim().toLowerCase() === winnerName) { champM = cm; break; }
    }
    if (!champM) continue;
    // Implication 1: Exact combo (A beats B) => A wins championship!
    checkPair(`${comboSer}=>${champSer}`, m, champM, sub);
    if (!combosByWinner.has(champM.ticker)) combosByWinner.set(champM.ticker, { champ: champM, combos: [] });
    combosByWinner.get(champM.ticker).combos.push(m);
  }
  // Exhaustive sum bound per winner:
  // A wins championship <=> A beats SOME opponent B in the other conference (mutually exclusive & exhaustive over all opponents!).
  // (a) Sum(combo_asks for winner A) < champ_bid(A) => buy all combos for A + buy NO on champ(A)
  // (b) Sum(combo_bids for winner A) > champ_ask(A) => buy YES on champ(A) + sell all combos for A (buy NO on each)
  let sumChecked = 0;
  for (const [ct, { champ, combos }] of combosByWinner.entries()) {
    sumChecked++;
    const cBid = num(champ.yes_bid_dollars), cAsk = num(champ.yes_ask_dollars);
    const allHaveAsk = combos.every(c => num(c.yes_ask_dollars) > 0 && num(c.yes_ask_dollars) < 1);
    const sumAsk = combos.reduce((s, c) => s + (num(c.yes_ask_dollars) || 1), 0);
    const sumBid = combos.reduce((s, c) => s + (num(c.yes_bid_dollars) || 0), 0);
    const feeBuyAll = combos.reduce((s, c) => s + fee(num(c.yes_ask_dollars) || 0), 0) + fee(1 - cBid);
    const feeSellAll = combos.reduce((s, c) => s + fee(1 - (num(c.yes_bid_dollars) || 0)), 0) + fee(cAsk);
    const edgeBuyCombos = cBid - sumAsk;
    const edgeSellCombos = sumBid - cAsk;
    if (edgeBuyCombos > 0 || edgeSellCombos > 0 || sumChecked <= 3) {
      console.log(`  ${ct.padEnd(20)} (${combos.length} opps) champ=${cBid.toFixed(3)}/${cAsk.toFixed(3)} | sumBid=${sumBid.toFixed(3)} sumAsk=${sumAsk.toFixed(3)} (allAsk=${allHaveAsk}) | buyCombosGross=${(edgeBuyCombos*100).toFixed(2)}c net=${((edgeBuyCombos-feeBuyAll)*100).toFixed(2)}c | sellCombosGross=${(edgeSellCombos*100).toFixed(2)}c net=${((edgeSellCombos-feeSellAll)*100).toFixed(2)}c`);
    }
  }
}

checkExactOutcomeCombos("KXNFLSBOUTCOME", "KXSB");
checkExactOutcomeCombos("KXNBAFINALSOUTCOME", "KXNBA");

console.log(`\n=== CROSS-EVENT IMPLICATION SCREEN SUMMARY ===`);
console.log(`Total pairs checked: ${pairsChecked}`);
console.log(`Gross > 0 hits: ${hits.length}`);
console.log(`Net > 0 after fees: ${hits.filter(h => h.net > 0).length}`);
for (const h of hits.sort((a, b) => b.net - a.net).slice(0, 30)) {
  console.log(
    `  ${h.family.padEnd(28)} | A=${h.tickerA} (bid=${h.bidA.toFixed(3)} sz=${h.bidSzA}) => B=${h.tickerB} (ask=${h.askB.toFixed(3)} sz=${h.askSzB}) | ` +
    `gross=${(h.gross*100).toFixed(2)}c fee=${(h.fee*100).toFixed(2)}c net=${(h.net*100).toFixed(2)}c estTot=$${(h.net*h.minSz).toFixed(2)}`
  );
}
