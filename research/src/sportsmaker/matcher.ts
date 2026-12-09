import { renameSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { catalog, type USGame, type KGame, type USMarket } from "./catalog.js";
import { K, ROOT, PublicData, Stop, bytes, iso } from "./public.js";
import { POLYMARKET_US_TAKER_COEF, KALSHI_TAKER_COEF, KALSHI_MAKER_COEF } from "../venues/fees.js";
// Venue league identifiers. Only the full-game series, never period winners or player propositions.
const leagueCodes: Record<string, string> = {
  nba: "NBAGAME", nhl: "NHLGAME", nfl: "NFLGAME", cbb: "NCAAMBGAME", wcbb: "NCAAWBGAME", cfb: "NCAAFGAME NCAAFCSGAME",
  boxing: "BOXING BOXINGFIGHT", ufc: "UFCFIGHT", itfme: "ITFMATCH", itfwo: "ITFWMATCH", atp: "ATPMATCH ATPCHALLENGERMATCH",
  wtt: "ITTFMENMATCH ITTFWOMENMATCH", modus: "DARTSMATCH", chess: "CHESSGAME", ahl: "AHLGAME", rl: "RLGAME", cs2: "CS2GAME",
  cod: "CODGAME", valorant: "VALORANTGAME", dota2: "DOTA2GAME", glg: "GLGGAME", glgw: "WGLGGAME", nbl: "NBLGAME", cba: "CBAGAME",
  vtb: "VTBGAME", kbl: "KBLGAME", jpbl: "JBLEAGUEGAME", koris: "KORISLIIGAGAME", acb: "ACBGAME", bcl: "FIBACHAMPGAME FIBACHAMPLEAGUEGAME",
  denbl: "DBBFGAME", eurolg: "EUROLEAGUEGAME", eurocup: "EUROCUPGAME", lnb: "LNBELITEGAME", bsl: "BSLGAME",
  ucl: "UCLGAME", uecl: "UECLGAME", uel: "UELGAME", mls: "MLSGAME", epl: "EPLGAME", lal: "LALIGAGAME", lal2: "LALIGA2GAME",
  ligaf: "LIGAFGAME", bun: "BUNDESLIGAGAME", bun2: "BUNDESLIGA2GAME", sea: "SERIEAGAME", serca: "SERIECGAME", sercb: "SERIECGAME", sercc: "SERIECGAME",
  lg1: "LIGUE1GAME", fra2: "LNBELITE2GAME", ligpor: "LIGAPORTUGALGAME", lig2: "LIGUE2GAME", efl1: "EFLL1GAME", efl2: "EFLL2GAME",
  eflch: "EFLCHAMPIONSHIPGAME", eflc: "EFLCUPGAME", engnl: "ENGNLGAME", wsl: "EWSLGAME", bel1: "BELGIANPLGAME",
  ekst: "EKSTRAKLASAGAME", ere: "EREDIVISIEGAME", srb: "SERIEBGAME", grsl: "SLGREECEGAME", hnl: "HNLGAME", swsl: "SWISSLEAGUEGAME",
  ecu1: "ECULPGAME", egpl: "EGYPLGAME", thai1: "THAIL1GAME", tsl: "SUPERLIGGAME", tff1: "TFF1LIGGAME",
  uaepl: "UAEPLGAME", idnsl: "IDNSLGAME", mysl: "MYSLGAME", j1: "JLEAGUEGAME", j2: "J2LEAGUEGAME", lmx: "LIGAMXGAME",
  btla: "BOTOLAGAME", spl: "SAUDIPLGAME", sclc: "SCOCUPGAME", scp: "SCOTTISHPREMGAME", atbl: "AUTBUNDESGAME",
  slr: "ROML1GAME", hunbl: "NBIGAME", nls: "SVK1LGAME", flc: "CZEFLGAME", slnbl: "SKLGAME",
  jpbl2: "BLEAGUEONEGAME", fbl: "BUNDESLIGAWGAME", autbl: "AUTBSLGAME", lco: "DIMAYORGAME",
  pl1: "PERLIGA1GAME", arg2: "ARGNACBGAME", slb: "SLBGAME", lpb: "BOLPDIVGAME", lpa: "ARGPREMDIVGAME",
  t20icr: "T20MATCH", t20iwcr: "WT20MATCH", testcr: "TESTMATCH", ebattlesebb: "EBASKETBALLGAME", ebattlesebbec: "EBASKETBALLGAME",
  ebattlesefwca: "ESOCCERGAME EFOOTBALLGAME", ebattlesefwcb: "ESOCCERGAME EFOOTBALLGAME", ebattlesefsa: "ESOCCERGAME EFOOTBALLGAME",
};
const norm = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\(w\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function sameTeam(t: USGame["teams"][number], km: KGame["markets"][number], description: string, league: string) {
  const n = norm(km.yes_sub_title), full = norm(t.name ?? "");
  if (!n || !full)
    return false;
  if (league.startsWith("ebattles")) {
    const gamer = /^(.+?)\s*\([^)]+\)$/.exec(km.yes_sub_title);
    return !!gamer && norm(gamer[1]) === full && norm(description).includes(n);
  }
  const code = km.ticker.split("-").at(-1)!.toLowerCase();
  const nick = norm(t.alias ?? "");
  return [full, nick, norm((t.name ?? "").split(", ").reverse().join(" "))].includes(n) ||
    [t.abbreviation, t.displayAbbreviation].some(a => a?.toLowerCase() === code) ||
    (["nba", "nfl", "nhl", "ahl"].includes(league) && full.startsWith(n + " "));
}
const etDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const months = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");

function gameDay(event: string) {
  const d = /-(\d{2})([A-Z]{3})(\d{2})/.exec(event);
  return d && months.includes(d[2]) ? `20${d[1]}-${String(months.indexOf(d[2]) + 1).padStart(2, "0")}-${d[3]}` : null;
}

export function identity(e: USGame, g: KGame) {
  if (!(leagueCodes[e.league] ?? "").split(" ").includes(g.series.slice(2)))
    return null;
  if (e.teams.length !== 2 || !Number.isFinite(Date.parse(e.start)) || gameDay(g.event) !== etDate.format(Date.parse(e.start)))
    return null;
  const sides = e.teams.map(t => g.markets.filter(m => sameTeam(t, m, e.markets[0].description, e.league)));
  if (sides.some(a => a.length !== 1) || sides[0][0].ticker === sides[1][0].ticker)
    return null;
  return sides.map(a => a[0]);
}
/** Require a common deterministic payout in all exceptional states. Independently set fair prices cannot establish one. */

export function settlement(k: string, u: string): string | null {
  if (/fair (?:market )?price|last traded price/i.test(k + " " + u)) {
    if (/\$0\.50/.test(k) && /walkover/.test(k) && /last fair market price/i.test(u))
      return "Walkover/cancellation payout differs or is discretionary";
    return "Venue-specific fair-price settlement or discretionary extension";
  }
  // For unfamiliar products accept only explicit, identical exceptional-outcome clauses, covering all four issues.
  // Preserve negations, punctuation, quantities and qualifications. Do not strip parentheticals or exception clauses.
  const exceptional = (s: string) => s.split(/(?<=[.!?])\s+(?=[A-Z])/)
    .filter(v => !/^Kalshi is not affiliated|^All trademarks|^Outcome sourced from|^If .+ wins .+, then the market resolves to Yes\.$|^This market will settle to the winner of .+scheduled for .+\.$/.test(v))
    .map(v => v.trim().toLowerCase().replace(/\s+/g, " ")).sort();
  const a = exceptional(k), b = exceptional(u);
  if (![/overtime|extra time|regulation only/, /draw|\btie\b/, /postpon|reschedul/, /cancel/].every(r => a.some(v => r.test(v))) ||
    !a.some(v => /cancel/.test(v) && /\$0\.\d+|resolve[s]? to (yes|no)/.test(v)) ||
    JSON.stringify(a) !== JSON.stringify(b))
    return "Overtime, draw, postponement or cancellation terms not proven identical";
  return null;
}
type Scan = Awaited<ReturnType<typeof catalog>>;

export interface Pair {
  game: string;
  league: string;
  scheduledStart: string;
  ticker: string;
  slug: string;
  series: string;
  outcome: {
    kalshiYES: string;
    pmusLong: string;
    inverted: boolean;
  };
  evidence: Record<string, unknown>;
  fees: {
    kalshi: {
      feeType: string;
      feeMultiplier: number;
      makerCoefficient: number;
      takerCoefficient: number;
    };
    pmus: {
      maker: number;
      taker: number;
      rebatedTaker: number;
    };
  };
}

export function identicalLine(m: USMarket, lineEvent: KGame | undefined, sides: KGame["markets"], teamIndex: number) {
  if (!lineEvent || typeof m.line !== "number" || Math.abs(m.line) % 1 !== 0.5)
    return null;
  const long = m.marketSides?.find(s => s.long), short = m.marketSides?.find(s => !s.long);
  const total = m.marketType === "totals";
  if (total && (long?.description !== "Over" || short?.description !== "Under" || long.team || short.team))
    return null;
  if (!total && (m.marketType !== "spreads" || teamIndex < 0 || Number(long?.description) !== m.line || Number(short?.description) !== -m.line))
    return null;
  const inverted = !total && m.line > 0;
  const team = total ? "" : sides[inverted ? 1 - teamIndex : teamIndex].yes_sub_title;
  // Negative favorite spread = favorite wins by more than X. Positive underdog spread = NO on opposite margin.
  const found = lineEvent.markets.filter(k => k.floor_strike === Math.abs(m.line!) && (total
    ? /^over \d+(?:\.\d+)? (points|goals|runs|games|sets)\b/i.test(k.yes_sub_title)
    : norm(k.yes_sub_title).startsWith(norm(team) + " wins by ")));
  return found.length === 1 ? { km: found[0], inverted } : null;
}

export function match(scan: Scan, overridden: Set<string> = new Set()) {
  const asOf = Date.parse(scan.finishedAt), pairs: Pair[] = [];
  const excluded: {
    game: string;
    market?: string;
    event?: string;
    reason: string;
    evidence?: Record<string, unknown>;
  }[] = [];
  const leagues: Record<string, {
    listedUS: number;
    both: number;
    next72: number;
    eligible: number;
  }> = {};
  const series = new Map(scan.series.map(s => [s.ticker, s]));
  const linkedKalshi = new Set<string>();
  const byEvent = new Map(scan.kalshi.map(g => [g.event, g]));
  const byDay = new Map<string, KGame[]>();
  for (const g of scan.kalshi) {
    const day = gameDay(g.event);
    if (day) {
      if (!byDay.has(day))
        byDay.set(day, []);
      byDay.get(day)!.push(g);
    }
  }
  const fixtures = scan.us.map(e => {
    const t = Date.parse(e.start);
    const pool = Number.isFinite(t) ? byDay.get(etDate.format(t)) ?? [] : [];
    const games = pool.map(g => ({ g, sides: identity(e, g) })).filter(x => x.sides !== null);
    return {e, t, games};
  });
  const uses = new Map<string, number>();
  for (const {games} of fixtures) {
    for (const {g} of games) uses.set(g.event, (uses.get(g.event) ?? 0) + 1);
  }
  for (const {e, t, games} of fixtures) {
    const stats = leagues[e.league] ??= { listedUS: 0, both: 0, next72: 0, eligible: 0 };
    stats.listedUS++;
    if (games.length !== 1 || uses.get(games[0].g.event) !== 1) {
      excluded.push({ game: e.slug, reason: games.length ? "Ambiguous fixture" : "No unique league, date and two-team identity" });
      continue;
    }
    stats.both++;
    if (t >= asOf && t < asOf + 72 * 3600000)
      stats.next72++;
    const { g, sides } = games[0];
    linkedKalshi.add(g.event);
    let kept = false;
    for (const m of e.markets) {
      const label = m.marketSides?.find(v => v.long);
      const i = e.teams.findIndex(t => t.name === label?.team?.name);
      const draw = /-(draw|tie)$/.test(m.slug) && m.marketType === "drawable_outcome";
      const isLine = ["totals", "spreads"].includes(m.marketType);
      const lineSeries = g.series.replace(/(?:GAME|MATCH)$/, "") + (m.marketType === "totals" ? "TOTAL" : "SPREAD");
      const leg = isLine ? byEvent.get(lineSeries + g.event.slice(g.series.length)) : g;
      const line = isLine ? identicalLine(m, leg, sides!, i) : null;
      const km = isLine ? line?.km : draw ? g.markets.find(m => /^(draw|tie)$/i.test(m.yes_sub_title)) : sides?.[i];
      const s = leg && series.get(leg.series);
      if (leg && km)
        linkedKalshi.add(leg.event);
      const evidence = { usEvent: e.slug, kalshiURL: K + "/events/" + leg?.event, kalshiTerms: s?.contract_terms_url, kalshiPrimary: km?.rules_primary,
        kalshiSecondary: km?.rules_secondary, pmusURL: "https://gateway.polymarket.us/v1/markets?slug=" + m.slug, pmusTerms: m.contractTermsUrl,
        pmusDescription: m.description, usTeams: e.teams.map(t => t.name), kalshiTeams: sides?.map(m => m.yes_sub_title), pmusSides: m.marketSides, gameDay: gameDay(g.event),
        kalshiLine: km?.floor_strike, usLine: m.line, kalshiTicker: km?.ticker, kalshiFeeType: s?.fee_type, kalshiFeeMultiplier: s?.fee_multiplier };
      let reason: string | null;
      if (isLine && !line)
        reason = "No verified identical full-game half-point line";
      else if (!km || !label || (!isLine && !draw && !/\bwins?\b/i.test(km.rules_primary)))
        reason = "Outcome mapping not verified";
      else if (!s || !["quadratic", "quadratic_with_maker_fees"].includes(s.fee_type) || !Number.isFinite(s.fee_multiplier) || overridden.has(leg!.event))
        reason = "Fee parameters unverified";
      else
        reason = settlement(km.rules_primary + " " + km.rules_secondary, m.description);
      if (!reason && (Date.parse(m.gameStartTime) !== t || m.marketSides?.length !== 2 || m.marketSides.filter(s => s.long === true).length !== 1 ||
        m.marketSides.filter(s => s.long === false).length !== 1 || /to_advance/.test(m.sportsMarketType)))
        reason = "Named outcome, date or result scope not proven identical";
      if (!reason && line?.inverted && /\$(?!0\.50\b)\d/.test(km!.rules_secondary))
        reason = "An inverted cancellation payout is not proven complementary";
      if (reason || !s || !km) {
        excluded.push({ game: e.slug, market: m.slug, event: g.event, reason: reason ?? "Missing metadata", evidence: km ? evidence : undefined });
        continue;
      }
      pairs.push({ game: g.event, league: e.league, scheduledStart: e.start, ticker: km.ticker, slug: m.slug, series: s.ticker,
        outcome: { kalshiYES: km.yes_sub_title, pmusLong: label!.team?.name ?? label!.description, inverted: line?.inverted ?? false }, evidence,
        fees: { kalshi: { feeType: s.fee_type, feeMultiplier: s.fee_multiplier, makerCoefficient: s.fee_type === "quadratic" ? 0 : KALSHI_MAKER_COEF, takerCoefficient: KALSHI_TAKER_COEF },
          pmus: { maker: 0, taker: POLYMARKET_US_TAKER_COEF.api, rebatedTaker: POLYMARKET_US_TAKER_COEF["api-rebate"] } } });
      kept = true;
    }
    if (kept)
      stats.eligible++;
  }
  return { startedAt: scan.startedAt, asOf: scan.finishedAt, kalshiEventsScreened: scan.kalshi.length, leagues, pairs, excluded,
    settlementPolicy: "Equal treatment requires a common payout on exceptional outcomes. A fair price set independently by each exchange cannot establish that.",
    unlinkedKalshi: { reason: "No verified US fixture and market counterpart in the full-game scope",
      events: scan.kalshi.filter(g => !linkedKalshi.has(g.event)).map(g => g.event) },
    seenUS: scan.us.map(e => e.slug), seenKalshi: scan.kalshi.map(g => g.event) };
}
export type Manifest = ReturnType<typeof match>;

export async function verifiedManifest(h: PublicData, scan: Scan) {
  const overridden = new Set<string>(), seen = new Set<string>();
  let cursor = "";
  do {
    const url = K + "/events/fee_changes" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
    const {body} = await h.json<{event_fee_changes:{event_ticker:string}[]; cursor:string}>(url);
    if (!Array.isArray(body.event_fee_changes) || typeof body.cursor !== "string")
      throw Error("Incomplete fee override listing");
    for (const change of body.event_fee_changes) overridden.add(change.event_ticker);
    cursor = body.cursor;
    if (cursor && seen.has(cursor)) throw Error("Repeated fee override cursor");
    seen.add(cursor);
  } while (cursor);
  return match(scan, overridden);
}

export async function discover(h: PublicData) { return verifiedManifest(h, await catalog(h)); }

export function save(file: string, value: unknown) {
  const tmp = file + ".tmp-" + process.pid;
  const contents = JSON.stringify(value) + "\n";
  if (bytes(ROOT) + Buffer.byteLength(contents) > 299000000)
    throw new Stop("300 MB data cap");
  writeFileSync(tmp, contents, { flag: "wx" });
  renameSync(tmp, file);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({ options: { out: { type: "string", default: ROOT }, ledger: { type: "string" } } });
  mkdirSync(values.out!, { recursive: true });
  const result = await discover(new PublicData(values.ledger ?? path.join(values.out!, "requests.log")));
  save(path.join(values.out!, "pairs.json"), result);
  console.log(iso(Date.now()), result.pairs.length, "eligible pairs");
}
