// Kalshi game-winner contracts against a sportsbook's moneyline for the same game (read-only, public pages only).
//   node scripts/venues-main/kalshi-vs-sportsbook.mjs [--days 4] [--out ../../research-ideas-data/main-venues]
//
// Sportsbook side: the DraftKings moneyline that ESPN's public scoreboard JSON carries for each scheduled game
// (site.api.espn.com, no key, no account). How old that line is at the moment of the read is NOT stated by ESPN, so a
// gap found here is a lead to check on the sportsbook's own page, not an executable quote.
// Kalshi side: the open markets of each game series (quotes and top-of-book sizes from the public market list).
//
// For team X against Y the two-venue lock is: buy "X wins" on Kalshi and bet Y on the moneyline. Per $1 paid out:
//   cost = kalshi ask for X + Kalshi taker fee + 1 / decimal odds of Y.   It is an arbitrage only if cost < 1.
// "X wins" can be bought as YES on X's market or as NO on Y's market (1 − Y's bid); the cheaper is used.
// Rule differences that break the lock: a tied NFL game (the moneyline bet is refunded, both Kalshi sides lose), and
// postponements (Kalshi keeps the market 48 hours; sportsbooks void under their own house rules).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, dflt) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : dflt);
const days = Number(opt("days", "4"));
const out = path.resolve(opt("out", "../../research-ideas-data/main-venues"));
const ua = { "user-agent": "research-readonly/1.0", accept: "application/json" };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function get(url, gap = 1000) {
  for (let attempt = 0; ; attempt++) {
    const wait = last + gap - Date.now();
    if (wait > 0) await pause(wait);
    last = Date.now();
    const r = await fetch(url, { headers: ua, signal: AbortSignal.timeout(20000) });
    if (r.ok) return r.json();
    if (r.status !== 429 || attempt >= 5) throw new Error(`HTTP ${r.status} ${url}`);
    await pause(6000);
  }
}

const LEAGUES = [
  { name: "NBA", espn: "basketball/nba", kalshi: "KXNBAGAME" },
  { name: "NHL", espn: "hockey/nhl", kalshi: "KXNHLGAME" },
  { name: "NFL", espn: "football/nfl", kalshi: "KXNFLGAME" },
  { name: "NCAAF", espn: "football/college-football", kalshi: "KXNCAAFGAME" },
  { name: "NCAAMB", espn: "basketball/mens-college-basketball", kalshi: "KXNCAAMBGAME" },
];
// ESPN abbreviation → Kalshi code where neither is a prefix of the other.
const ALIAS = { WSH: "WAS", UTAH: "UTA", JAX: "JAC", LAR: "LA", VGK: "VGK", MTL: "MTL" };
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const etDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const kalshiDay = (ymd) => `${ymd.slice(2, 4)}${MONTHS[Number(ymd.slice(5, 7)) - 1]}${ymd.slice(8, 10)}`;
const dec = (american) => {
  const a = Number(String(american).replace("+", ""));
  if (!Number.isFinite(a) || a === 0) return NaN;
  return a > 0 ? 1 + a / 100 : 1 + 100 / -a;
};
const same = (espnAbbr, kalshiCode) => {
  const e = (ALIAS[espnAbbr] ?? espnAbbr).toUpperCase();
  const k = kalshiCode.toUpperCase();
  return e === k || e.startsWith(k) || k.startsWith(e);
};
const fee = (p) => 0.07 * p * (1 - p);

const rows = [];
const notes = [];
const now = Date.now();
for (const lg of LEAGUES) {
  // Kalshi: every open market of the series, grouped by game.
  let markets = [];
  try {
    let cursor = "";
    do {
      const r = await get(`https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${lg.kalshi}&status=open&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, 600);
      markets.push(...(r.markets ?? []));
      cursor = r.markets?.length ? (r.cursor ?? "") : "";
    } while (cursor);
  } catch (e) {
    notes.push(`${lg.name}: Kalshi ${lg.kalshi} failed: ${e.message}`);
    continue;
  }
  const games = new Map();
  for (const m of markets) (games.get(m.event_ticker) ?? games.set(m.event_ticker, []).get(m.event_ticker)).push(m);
  let matched = 0;
  let espnGames = 0;
  for (let d = 0; d < days; d++) {
    const ymd = etDay(now + d * 86_400_000);
    let sb;
    try {
      sb = await get(`https://site.api.espn.com/apis/site/v2/sports/${lg.espn}/scoreboard?dates=${ymd.replaceAll("-", "")}${lg.name.startsWith("NCAA") ? "&groups=" + (lg.name === "NCAAF" ? "80" : "50") + "&limit=300" : ""}`);
    } catch (e) {
      notes.push(`${lg.name} ${ymd}: ESPN failed: ${e.message}`);
      continue;
    }
    for (const ev of sb.events ?? []) {
      const c = ev.competitions?.[0];
      if (!c || c.status?.type?.name !== "STATUS_SCHEDULED") continue;
      espnGames++;
      const ml = c.odds?.find((o) => o.moneyline)?.moneyline;
      const provider = c.odds?.find((o) => o.moneyline)?.provider?.name;
      const home = c.competitors.find((x) => x.homeAway === "home")?.team;
      const away = c.competitors.find((x) => x.homeAway === "away")?.team;
      if (!ml || !home || !away) continue;
      const dHome = dec(ml.home?.close?.odds);
      const dAway = dec(ml.away?.close?.odds);
      if (!(dHome > 1) || !(dAway > 1)) continue;
      const day = kalshiDay(etDay(Date.parse(c.date)));
      // The Kalshi game whose ticker carries this day and whose two markets match both teams.
      const game = [...games.entries()].find(([et, ms]) => et.includes(`-${day}`) && ms.length >= 2 && [home, away].every((t) => ms.some((m) => same(t.abbreviation, m.ticker.split("-").at(-1)))));
      if (!game) continue;
      matched++;
      const mk = (t) => game[1].find((m) => same(t.abbreviation, m.ticker.split("-").at(-1)));
      const side = (team, opp, dTeam, dOpp) => {
        const m = mk(team);
        const o = mk(opp);
        const ask = Number(m.yes_ask_dollars);
        const viaNo = 1 - Number(o.yes_bid_dollars);
        const useNo = Number(o.yes_bid_dollars) > 0 && viaNo < ask;
        const k = useNo ? viaNo : ask;
        const size = useNo ? Number(o.yes_bid_size_fp) : Number(m.yes_ask_size_fp);
        const novig = 1 / dTeam / (1 / dTeam + 1 / dOpp);
        const mid = (Number(m.yes_bid_dollars) + Number(m.yes_ask_dollars)) / 2;
        return {
          league: lg.name, game: game[0], start: c.date, team: team.abbreviation, book: provider, bookOdds: { team: dTeam, opp: dOpp },
          overround: 1 / dTeam + 1 / dOpp - 1, novig, kalshiBid: Number(m.yes_bid_dollars), kalshiAsk: ask, kalshiBuy: k, via: useNo ? `NO ${o.ticker}` : `YES ${m.ticker}`, size,
          midMinusNovig: mid - novig,
          // Buy this team on Kalshi, bet the opponent at the book.
          lockCost: k + fee(k) + 1 / dOpp,
          // Buy this team on Kalshi as a value bet against the book's no-vig probability.
          valueEdge: novig - k - fee(k),
          vol24h: Number(m.volume_24h_fp),
        };
      };
      rows.push(side(home, away, dHome, dAway), side(away, home, dAway, dHome));
    }
  }
  notes.push(`${lg.name}: Kalshi open markets ${markets.length} in ${games.size} games; ESPN scheduled games read ${espnGames}; matched with a moneyline ${matched}`);
}

mkdirSync(out, { recursive: true });
const stamp = new Date(now).toISOString().replace(/[:.]/g, "-");
writeFileSync(path.join(out, `kalshi-vs-sportsbook-${stamp}.json`), JSON.stringify({ readAt: new Date(now).toISOString(), notes, rows }, null, 1));
console.log(`read at ${new Date(now).toISOString()}`);
for (const n of notes) console.log(n);
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const c = (x) => `${(x * 100).toFixed(1)}c`;
const q = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))];
for (const lg of LEAGUES) {
  const rs = rows.filter((r) => r.league === lg.name);
  if (!rs.length) continue;
  const lock = rs.map((r) => 1 - r.lockCost);
  console.log(
    `${lg.name}: ${rs.length / 2} games; book overround median ${pct(q(rs.map((r) => r.overround), 0.5))}; Kalshi spread median ${c(q(rs.map((r) => r.kalshiAsk - r.kalshiBid), 0.5))};` +
      ` |Kalshi mid − no-vig| median ${c(q(rs.map((r) => Math.abs(r.midMinusNovig)), 0.5))}, max ${c(Math.max(...rs.map((r) => Math.abs(r.midMinusNovig))))};` +
      ` two-venue lock edge per $1: median ${c(q(lock, 0.5))}, best ${c(Math.max(...lock))}; locks under $1: ${lock.filter((x) => x > 0).length}`,
  );
}
const best = rows.slice().sort((a, b) => a.lockCost - b.lockCost).slice(0, 12);
console.log("closest to a two-venue lock (Kalshi side + opposite moneyline):");
for (const r of best) {
  console.log(
    `  ${r.league} ${r.game} ${r.start} ${r.team}: Kalshi ${r.via} at ${c(r.kalshiBuy)} (${Math.round(r.size)} shown) + fee ${c(fee(r.kalshiBuy))} + opponent at ${r.bookOdds.opp.toFixed(3)} (${c(1 / r.bookOdds.opp)}) = ${c(r.lockCost)}; edge ${c(1 - r.lockCost)}; no-vig ${c(r.novig)}`,
  );
}
const value = rows.slice().sort((a, b) => b.valueEdge - a.valueEdge).slice(0, 8);
console.log("largest Kalshi discount to the book's no-vig probability, after the Kalshi fee (a value bet, not a lock):");
for (const r of value) console.log(`  ${r.league} ${r.game} ${r.team}: Kalshi ${c(r.kalshiBuy)} vs no-vig ${c(r.novig)}; edge after fee ${c(r.valueEdge)}; 24h volume ${Math.round(r.vol24h)}`);
