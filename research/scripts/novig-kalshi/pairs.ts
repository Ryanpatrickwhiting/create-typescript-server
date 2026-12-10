import fs from "node:fs";
import path from "node:path";
import {
  DATA_DIR,
  enforceDiskAndDirLimits,
  getRequestSummary,
  logProgress,
  publicGet,
} from "./http.js";

const WINDOW_START_ISO = "2026-12-09T23:00:00Z";
const WINDOW_END_ISO = "2026-12-10T04:00:00Z";
const WINDOW_START_MS = Date.parse(WINDOW_START_ISO);
const WINDOW_END_MS = Date.parse(WINDOW_END_ISO);

// Known league -> Kalshi two-outcome game-winner series ticker map
const LEAGUE_TO_KALSHI_SERIES: Record<string, string> = {
  NBA: "KXNBAGAME",
  NHL: "KXNHLGAME",
  NCAAB: "KXNCAAMBGAME",
  NCAAWB: "KXNCAAWBGAME",
  NFL: "KXNFLGAME",
  NCAAF: "KXNCAAFGAME",
  MLB: "KXMLBGAME",
  ATP: "KXATPMATCH",
  WTA: "KXWTAMATCH",
  UFC: "KXUFCFIGHT",
};

// College & pro canonical alias normalizer (deterministic string matching only; no fuzzy guessing)
const TEAM_ALIASES: Record<string, string[]> = {
  // Pro multi-team cities & abbreviations
  "new york knicks": ["new york k", "ny knicks", "knicks", "nyk"],
  "new york islanders": ["new york i", "ny islanders", "islanders", "nyi"],
  "new york rangers": ["new york r", "ny rangers", "rangers", "nyr"],
  "new york giants": ["new york g", "ny giants", "giants", "nyg"],
  "new york jets": ["new york j", "ny jets", "jets", "nyj"],
  "brooklyn nets": ["brooklyn", "nets", "bkn"],
  "los angeles lakers": ["los angeles l", "la lakers", "lakers", "lal"],
  "los angeles clippers": ["los angeles c", "la clippers", "clippers", "lac"],
  "los angeles kings": ["los angeles", "la kings", "kings", "lak"],
  "los angeles rams": ["los angeles r", "la rams", "rams", "lar"],
  "los angeles chargers": ["los angeles c", "la chargers", "chargers"],
  "new jersey devils": ["new jersey", "devils", "njd"],
  "san jose sharks": ["san jose", "sharks", "sjs"],
  "st louis blues": ["st louis", "saint louis", "blues", "stl"],
  "tampa bay lightning": ["tampa bay", "lightning", "tbl"],
  "vegas golden knights": ["vegas", "golden knights", "vgk"],
  "golden state warriors": ["golden state", "warriors", "gsw"],
  "oklahoma city thunder": ["oklahoma city", "thunder", "okc"],
  "san antonio spurs": ["san antonio", "spurs", "sas"],
  "new orleans pelicans": ["new orleans", "pelicans", "nop"],
  "utah hockey club": ["utah", "utah hc", "utah mammoth", "mammoth"],
  "utah mammoth": ["utah", "utah mammoth", "utah hockey club", "mammoth"],
  "columbus blue jackets": ["columbus", "blue jackets", "cbj"],
  "toronto maple leafs": ["toronto", "maple leafs", "tor"],
  "detroit red wings": ["detroit", "red wings", "det"],
  "chicago blackhawks": ["chicago", "blackhawks", "chi"],
  "montreal canadiens": ["montreal", "canadiens", "mtl"],
  "boston bruins": ["boston", "bruins", "bos"],
  "buffalo sabres": ["buffalo", "sabres", "buf"],
  "florida panthers": ["florida", "panthers", "fla"],
  "ottawa senators": ["ottawa", "senators", "ott"],
  "carolina hurricanes": ["carolina", "hurricanes", "car"],
  "philadelphia flyers": ["philadelphia", "flyers", "phi"],
  "pittsburgh penguins": ["pittsburgh", "penguins", "pit"],
  "washington capitals": ["washington", "capitals", "wsh", "was"],
  "colorado avalanche": ["colorado", "avalanche", "col"],
  "dallas stars": ["dallas", "stars", "dal"],
  "minnesota wild": ["minnesota", "wild", "min"],
  "nashville predators": ["nashville", "predators", "nsh"],
  "winnipeg jets": ["winnipeg", "jets", "wpg"],
  "anaheim ducks": ["anaheim", "ducks", "ana"],
  "calgary flames": ["calgary", "flames", "cgy"],
  "edmonton oilers": ["edmonton", "oilers", "edm"],
  "seattle kraken": ["seattle", "kraken", "sea"],
  "vancouver canucks": ["vancouver", "canucks", "van"],
  // NBA remaining
  "atlanta hawks": ["atlanta", "hawks", "atl"],
  "boston celtics": ["boston", "celtics", "bos"],
  "charlotte hornets": ["charlotte", "hornets", "cha"],
  "chicago bulls": ["chicago", "bulls", "chi"],
  "cleveland cavaliers": ["cleveland", "cavaliers", "cle"],
  "dallas mavericks": ["dallas", "mavericks", "dal"],
  "denver nuggets": ["denver", "nuggets", "den"],
  "detroit pistons": ["detroit", "pistons", "det"],
  "houston rockets": ["houston", "rockets", "hou"],
  "indiana pacers": ["indiana", "pacers", "ind"],
  "memphis grizzlies": ["memphis", "grizzlies", "mem"],
  "miami heat": ["miami", "heat", "mia"],
  "milwaukee bucks": ["milwaukee", "bucks", "mil"],
  "minnesota timberwolves": ["minnesota", "timberwolves", "min"],
  "orlando magic": ["orlando", "magic", "orl"],
  "philadelphia 76ers": ["philadelphia", "76ers", "sixers", "phi"],
  "phoenix suns": ["phoenix", "suns", "phx"],
  "portland trail blazers": ["portland", "trail blazers", "blazers", "por"],
  "sacramento kings": ["sacramento", "kings", "sac"],
  "toronto raptors": ["toronto", "raptors", "tor"],
  "utah jazz": ["utah", "jazz", "uta"],
  "washington wizards": ["washington", "wizards", "was", "wsh"],
  // Common college basketball abbreviations/names
  "connecticut": ["uconn", "connecticut"],
  "uconn": ["uconn", "connecticut"],
  "north carolina state": ["nc state", "north carolina st", "north carolina state"],
  "nc state": ["nc state", "north carolina st", "north carolina state"],
  "mississippi": ["ole miss", "mississippi"],
  "ole miss": ["ole miss", "mississippi"],
  "southern california": ["usc", "southern california"],
  "usc": ["usc", "southern california"],
  "louisiana state": ["lsu", "louisiana state", "louisiana st"],
  "lsu": ["lsu", "louisiana state", "louisiana st"],
  "brigham young": ["byu", "brigham young"],
  "byu": ["byu", "brigham young"],
  "southern methodist": ["smu", "southern methodist"],
  "smu": ["smu", "southern methodist"],
  "texas christian": ["tcu", "texas christian"],
  "tcu": ["tcu", "texas christian"],
  "central florida": ["ucf", "central florida"],
  "ucf": ["ucf", "central florida"],
  "virginia commonwealth": ["vcu", "virginia commonwealth"],
  "vcu": ["vcu", "virginia commonwealth"],
  "nevada las vegas": ["unlv", "nevada las vegas"],
  "unlv": ["unlv", "nevada las vegas"],
  "massachusetts": ["umass", "massachusetts"],
  "umass": ["umass", "massachusetts"],
  "pittsburgh": ["pitt", "pittsburgh"],
  "miami fl": ["miami fl", "miami"],
  "miami oh": ["miami oh", "miami ohio"],
  "st john s": ["st johns", "st john s", "saint johns"],
  "st johns": ["st johns", "st john s", "saint johns"],
  "saint mary s": ["saint marys", "st marys", "saint mary s"],
  "st mary s": ["saint marys", "st marys", "st mary s"],
  "saint louis": ["saint louis", "st louis"],
  "st louis": ["saint louis", "st louis"],
  "st bonaventure": ["st bonaventure", "saint bonaventure"],
  "st joseph s": ["st josephs", "saint josephs", "st joseph s"],
  "st thomas minnesota": ["st thomas mn", "st thomas minnesota", "st thomas"],
  "texas a m": ["texas a m", "texas am"],
  "texas a m corpus christi": ["texas a m cc", "texas a m corpus christi", "texas am corpus christi"],
  "unc wilmington": ["uncw", "unc wilmington", "north carolina wilmington"],
  "unc greensboro": ["uncg", "unc greensboro", "north carolina greensboro"],
  "unc asheville": ["unca", "unc asheville", "north carolina asheville"],
  "uc santa barbara": ["ucsb", "uc santa barbara"],
  "uc irvine": ["uc irvine", "uci"],
  "uc davis": ["uc davis", "ucd"],
  "uc san diego": ["uc san diego", "ucsd"],
  "uc riverside": ["uc riverside", "ucr"],
  "cal state fullerton": ["cal st fullerton", "cal state fullerton", "csuf"],
  "cal state bakersfield": ["cal st bakersfield", "cal state bakersfield", "csub"],
  "cal state northridge": ["cal st northridge", "cal state northridge", "csun"],
  "cal poly": ["cal poly", "cal poly slo"],
  "loyola chicago": ["loyola chicago", "loyola il"],
  "loyola marymount": ["loyola marymount", "lmu"],
  "middle tennessee": ["middle tennessee", "middle tennessee st", "mtsu"],
  "western kentucky": ["western kentucky", "wku"],
  "east tennessee state": ["east tennessee st", "east tennessee state", "etsu"],
  "florida atlantic": ["florida atlantic", "fau"],
  "florida international": ["florida international", "fiu"],
  "stephen f austin": ["stephen f austin", "sfa"],
  "sam houston": ["sam houston", "sam houston st", "sam houston state"],
  "ut arlington": ["ut arlington", "uta", "texas arlington"],
  "ut rio grande valley": ["utrgv", "ut rio grande valley"],
  "utep": ["utep", "texas el paso"],
  "utsa": ["utsa", "texas san antonio"],
  "uab": ["uab", "alabama birmingham"],
  "uic": ["uic", "illinois chicago"],
  "umbc": ["umbc", "maryland baltimore county"],
  "liu": ["liu", "long island", "long island university"],
  "fdu": ["fdu", "fairleigh dickinson"],
  "njit": ["njit", "new jersey tech"],
  "siu edwardsville": ["siu edwardsville", "siue"],
  "southern illinois": ["southern illinois", "siu"],
  "northern illinois": ["northern illinois", "niu"],
  "eastern michigan": ["eastern michigan", "emu"],
  "western michigan": ["western michigan", "wmu"],
  "central michigan": ["central michigan", "cmu"],
  "bowling green": ["bowling green", "bgsu"],
  "appalachian state": ["appalachian st", "appalachian state", "app state"],
  "georgia southern": ["georgia southern", "ga southern"],
  "georgia tech": ["georgia tech", "ga tech"],
  "virginia tech": ["virginia tech", "va tech"],
  "louisiana": ["louisiana", "louisiana lafayette", "ul lafayette"],
  "louisiana monroe": ["louisiana monroe", "ul monroe", "ulm"],
  "penn state": ["penn st", "penn state"],
  "pennsylvania": ["penn", "pennsylvania"],
  "san diego state": ["san diego st", "san diego state", "sdsu"],
  "san jose state": ["san jose st", "san jose state", "sjsu"],
  "fresno state": ["fresno st", "fresno state"],
  "boise state": ["boise st", "boise state"],
  "colorado state": ["colorado st", "colorado state"],
  "utah state": ["utah st", "utah state"],
  "oregon state": ["oregon st", "oregon state"],
  "washington state": ["washington st", "washington state"],
  "arizona state": ["arizona st", "arizona state"],
  "florida state": ["florida st", "florida state"],
  "michigan state": ["michigan st", "michigan state"],
  "ohio state": ["ohio st", "ohio state"],
  "oklahoma state": ["oklahoma st", "oklahoma state"],
  "kansas state": ["kansas st", "kansas state"],
  "iowa state": ["iowa st", "iowa state"],
  "mississippi state": ["mississippi st", "mississippi state"],
  "wichita state": ["wichita st", "wichita state"],
  "murray state": ["murray st", "murray state"],
  "indiana state": ["indiana st", "indiana state"],
  "illinois state": ["illinois st", "illinois state"],
  "missouri state": ["missouri st", "missouri state"],
  "ball state": ["ball st", "ball state"],
  "kent state": ["kent st", "kent state"],
  "wright state": ["wright st", "wright state"],
  "cleveland state": ["cleveland st", "cleveland state"],
  "youngstown state": ["youngstown st", "youngstown state"],
  "morgan state": ["morgan st", "morgan state"],
  "norfolk state": ["norfolk st", "norfolk state"],
  "coppin state": ["coppin st", "coppin state"],
  "delaware state": ["delaware st", "delaware state"],
  "south carolina state": ["south carolina st", "south carolina state"],
  "north carolina a t": ["nc a t", "north carolina a t"],
  "north carolina central": ["nc central", "north carolina central"],
  "jackson state": ["jackson st", "jackson state"],
  "alcorn state": ["alcorn st", "alcorn state"],
  "alabama state": ["alabama st", "alabama state"],
  "grambling": ["grambling", "grambling st", "grambling state"],
  "arkansas state": ["arkansas st", "arkansas state"],
  "texas state": ["texas st", "texas state"],
  "new mexico state": ["new mexico st", "new mexico state"],
  "weber state": ["weber st", "weber state"],
  "montana state": ["montana st", "montana state"],
  "idaho state": ["idaho st", "idaho state"],
  "portland state": ["portland st", "portland state"],
  "sacramento state": ["sacramento st", "sacramento state"],
  "tarleton state": ["tarleton", "tarleton st", "tarleton state"],
  "kennesaw state": ["kennesaw st", "kennesaw state"],
  "jacksonville state": ["jacksonville st", "jacksonville state"],
  "morehead state": ["morehead st", "morehead state"],
  "tennessee state": ["tennessee st", "tennessee state"],
  "nicholls": ["nicholls", "nicholls st", "nicholls state"],
  "mcneese": ["mcneese", "mcneese st", "mcneese state"],
  "northwestern state": ["northwestern st", "northwestern state"],
  "southeastern louisiana": ["se louisiana", "southeastern louisiana", "sel", "sela"],
  "north dakota state": ["north dakota st", "north dakota state", "ndsu"],
  "south dakota state": ["south dakota st", "south dakota state", "sdsu"],
  "omaha": ["omaha", "nebraska omaha"],
  "kansas city": ["kansas city", "umkc", "kc"],
  "boston university": ["boston university", "boston u", "bu"],
  "new haven": ["new haven", "nhvn", "nhc"],
  "east carolina": ["east carolina", "ecu"],
  "coastal carolina": ["coastal carolina", "ccu", "ccar"],
  "tulane": ["tulane", "tuln"],
  "air force": ["air force", "afa"],
  "ut martin": ["ut martin", "tennessee martin", "tn martin", "utm"],
  "seattle u": ["seattle u", "seattle"],
  "charleston": ["charleston", "college of charleston"],
  "california baptist": ["cal baptist", "california baptist", "cbu"],
  "mount st mary s": ["mount st marys", "mt st marys", "mount st mary s"],
  "queens university": ["queens nc", "queens university", "queens"],
  "queens": ["queens nc", "queens university", "queens"],
  "little rock": ["little rock", "arkansas little rock"],
  "ualr": ["little rock", "arkansas little rock"],
  "arkansas pine bluff": ["arkansas pine bluff", "uapb"],
  "texas a m commerce": ["east texas a m", "texas a m commerce"],
  "east texas a m": ["east texas a m", "texas a m commerce"],
  "purdue fort wayne": ["purdue fort wayne", "pfw", "fort wayne"],
  "iu indianapolis": ["iu indy", "iu indianapolis", "iupui"],
  "green bay": ["green bay", "wisconsin green bay"],
  "milwaukee": ["milwaukee", "wisconsin milwaukee"],
  "detroit mercy": ["detroit mercy", "detroit"],
  "albany": ["albany", "ualbany"],
  "stony brook": ["stony brook"],
  "george washington": ["george washington", "gw"],
  "william mary": ["william mary", "william and mary"],
  "prairie view a m": ["prairie view", "prairie view a m"],
  "mississippi valley state": ["mississippi valley st", "mississippi valley state", "mvsu"],
  "bethune cookman": ["bethune cookman", "bcu"],
  "florida a m": ["florida a m", "famu"],
  "maryland eastern shore": ["umes", "md eastern shore", "maryland eastern shore"],
  "southeastern": ["southeastern louisiana", "se louisiana"],
};

function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bst\b/g, "state")
    .replace(/\bsaint\b/g, "st")
    .trim();
}

function normRaw(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripStateSuffixVariant(s: string): string {
  return normRaw(s)
    .replace(/\bstate\b/g, "st")
    .replace(/\bsaint\b/g, "st")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strict team equality check between a Novig team string (or outcome name) and a Kalshi team string.
 * Designed to avoid false positives like "Michigan" matching "Michigan State" or "Texas" matching "Texas Tech".
 */
function teamsMatchStrict(novigTeam: string, kalshiTeam: string, league: string): boolean {
  const nRaw = normRaw(novigTeam);
  const kRaw = normRaw(kalshiTeam);
  if (!nRaw || !kRaw) return false;
  if (nRaw === kRaw) return true;

  const nSt = stripStateSuffixVariant(novigTeam);
  const kSt = stripStateSuffixVariant(kalshiTeam);
  if (nSt === kSt) return true;

  // Check alias table (both directions)
  const nAliases = new Set<string>([nRaw, nSt]);
  const kAliases = new Set<string>([kRaw, kSt]);
  for (const [key, vals] of Object.entries(TEAM_ALIASES)) {
    const kNorm = normRaw(key);
    const vNorms = vals.map(normRaw);
    const vSts = vals.map(stripStateSuffixVariant);
    if (kNorm === nRaw || vNorms.includes(nRaw) || vSts.includes(nSt)) {
      nAliases.add(kNorm);
      for (const v of vNorms) nAliases.add(v);
      for (const v of vSts) nAliases.add(v);
    }
    if (kNorm === kRaw || vNorms.includes(kRaw) || vSts.includes(kSt)) {
      kAliases.add(kNorm);
      for (const v of vNorms) kAliases.add(v);
      for (const v of vSts) kAliases.add(v);
    }
  }
  for (const a of nAliases) {
    if (kAliases.has(a)) return true;
  }

  // For pro leagues (NBA/NHL/NFL/MLB), Kalshi yes_sub_title is typically the city name (e.g. "Dallas", "Toronto"),
  // while Novig event.description has "Dallas Stars", "Toronto Maple Leafs", and Novig outcome name is "DAL", "TOR".
  // Never confuse NY/LA teams (already handled explicitly via TEAM_ALIASES above!).
  if (league === "NBA" || league === "NHL" || league === "NFL" || league === "MLB") {
    const multiTeamCities = ["new york", "los angeles"];
    const isMulti = multiTeamCities.some((c) => nRaw.startsWith(c) || kRaw.startsWith(c));
    if (!isMulti) {
      // Exact prefix match on full city name, e.g. "dallas stars" starts with "dallas "
      if (nRaw.startsWith(kRaw + " ") || kRaw.startsWith(nRaw + " ")) return true;
      // Exact suffix match on mascot name, e.g. "dallas stars" ends with " stars"
      if (kRaw.length >= 4 && (nRaw.endsWith(" " + kRaw) || kRaw.endsWith(" " + nRaw))) return true;
    }
  }

  // For college basketball (NCAAB/NCAAWB): Novig often has "School Mascot" (e.g. "Duke Blue Devils")
  // whereas Kalshi has just "Duke" or "North Carolina St." — wait: check Novig description format!
  // We must NEVER let "Michigan" match "Michigan State", "North Carolina" match "North Carolina State",
  // "Texas" match "Texas A&M" / "Texas Tech" / "Texas State", "Georgia" match "Georgia State" / "Georgia Tech", etc.!
  if (league === "NCAAB" || league === "NCAAWB" || league === "NCAAF") {
    const forbiddenNextWords = new Set([
      "state",
      "st",
      "tech",
      "a",
      "am",
      "southern",
      "northern",
      "eastern",
      "western",
      "central",
      "christian",
      "international",
      "atlantic",
      "gulf",
      "coast",
      "valley",
      "college",
      "city",
      "poly",
      "mary",
      "joseph",
      "john",
      "louis",
      "thomas",
      "peter",
      "francis",
      "bonaventure",
      "carolina",
      "dakota",
      "virginia",
      "mexico",
      "york",
      "jersey",
      "hampshire",
      "orleans",
      "antonio",
      "diego",
      "jose",
      "francisco",
      "barbara",
      "cruz",
      "clara",
      "monica",
      "el",
      "paso",
      "rio",
      "grande",
      "corpus",
      "christi",
      "pine",
      "bluff",
      "little",
      "rock",
      "fort",
      "wayne",
      "green",
      "bay",
      "bowling",
      "la",
      "fl",
      "oh",
      "nc",
      "sc",
      "pa",
      "ny",
      "ca",
      "tx",
      "il",
      "mn",
      "md",
    ]);

    // If one is a strict word-prefix of the other (e.g., "duke blue devils" vs "duke"),
    // allow ONLY if the first extra word is NOT a school-disambiguating word!
    const checkPrefix = (longer: string, shorter: string): boolean => {
      if (!longer.startsWith(shorter + " ")) return false;
      const rest = longer.slice(shorter.length + 1).trim();
      const firstExtra = rest.split(" ")[0] ?? "";
      if (!firstExtra || forbiddenNextWords.has(firstExtra)) return false;
      // Avoid short generic prefixes like "st", "north", "south", "east", "west", "new", "san", "cal", "uc", "ut"
      const genericShort = new Set([
        "st",
        "saint",
        "north",
        "south",
        "east",
        "west",
        "new",
        "san",
        "santa",
        "cal",
        "uc",
        "ut",
        "nc",
        "sc",
        "la",
        "al",
        "ga",
        "fl",
        "tx",
        "miami",
        "loyola",
        "texas",
        "florida",
        "georgia",
        "michigan",
        "indiana",
        "illinois",
        "mississippi",
        "arkansas",
        "louisiana",
        "california",
        "carolina",
        "virginia",
        "tennessee",
        "kentucky",
        "alabama",
        "oklahoma",
        "kansas",
        "iowa",
        "ohio",
        "oregon",
        "washington",
        "arizona",
        "colorado",
        "utah",
        "montana",
        "idaho",
        "dakota",
        "jackson",
        "morgan",
        "norfolk",
        "delaware",
        "portland",
        "sacramento",
        "san diego",
        "san jose",
        "fresno",
        "boise",
        "wichita",
        "murray",
        "missouri",
        "ball",
        "kent",
        "wright",
        "cleveland",
        "youngstown",
        "penn",
        "southern",
        "northern",
        "eastern",
        "western",
        "central",
      ]);
      if (genericShort.has(shorter)) return false;
      return shorter.length >= 4;
    };

    if (checkPrefix(nSt, kSt) || checkPrefix(kSt, nSt)) return true;
  }

  return false;
}

/**
 * Fetch all paginated items from a Novig catalog endpoint.
 */
async function fetchAllNovig(baseUrl: string, maxPages = 15): Promise<any[]> {
  const all: any[] = [];
  let cursor: string | null = null;
  const seenCursors = new Set<string>();

  for (let page = 0; page < maxPages; page++) {
    const sep = baseUrl.includes("?") ? "&" : "?";
    const url = cursor ? `${baseUrl}${sep}cursor=${encodeURIComponent(cursor)}` : baseUrl;
    const res = await publicGet(url);
    if (!res.ok || !res.json || typeof res.json !== "object") {
      console.warn(`Novig fetch failed [${res.status}] ${url}: ${res.error ?? res.text.slice(0, 120)}`);
      break;
    }
    const obj = res.json as Record<string, unknown>;
    const items = Array.isArray(obj.items) ? obj.items : [];
    all.push(...items);
    const nextCursor =
      typeof obj.nextCursor === "string" && obj.nextCursor.length > 0
        ? obj.nextCursor
        : typeof obj.cursor === "string" && obj.cursor.length > 0
          ? obj.cursor
          : null;
    if (!nextCursor || items.length === 0 || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }
  return all;
}

/**
 * Fetch all paginated open markets for a Kalshi series_ticker.
 */
async function fetchAllKalshiMarkets(seriesTicker: string, maxPages = 10): Promise<any[]> {
  const all: any[] = [];
  let cursor: string | null = null;
  const seenCursors = new Set<string>();

  for (let page = 0; page < maxPages; page++) {
    const base = `https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${encodeURIComponent(seriesTicker)}&status=open&limit=200`;
    const url = cursor ? `${base}&cursor=${encodeURIComponent(cursor)}` : base;
    const res = await publicGet(url);
    if (!res.ok || !res.json || typeof res.json !== "object") {
      console.warn(`Kalshi fetch failed [${res.status}] ${url}: ${res.error ?? res.text.slice(0, 120)}`);
      break;
    }
    const obj = res.json as Record<string, unknown>;
    const mkts = Array.isArray(obj.markets) ? obj.markets : [];
    all.push(...mkts);
    const nextCursor =
      typeof obj.cursor === "string" && obj.cursor.length > 0 ? obj.cursor : null;
    if (!nextCursor || mkts.length === 0 || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }
  return all;
}

function checkRulesCompatible(
  league: string,
  novigMarket: any,
  km0: any,
  km1: any
): { ok: boolean; reason: string; summary: Record<string, unknown> } {
  const r0Primary = String(km0.rules_primary ?? "");
  const r0Secondary = String(km0.rules_secondary ?? "");
  const r1Primary = String(km1.rules_primary ?? "");
  const combined = `${r0Primary} ${r0Secondary}`.toLowerCase();

  // Check for regulation-only / 3-way / tie-equals-NO mismatches
  const mentionsRegulationOnly =
    /regulation time only|excludes overtime|excluding overtime|90 minutes|normal time only/.test(combined);
  const mentionsTieSettlesNo =
    /if the (game|match) ends in a tie.*resolves to no|tie.*settle.*no|draw.*resolves to no/.test(combined);
  const novigOutcomes = Array.isArray(novigMarket.outcomes) ? novigMarket.outcomes.length : 0;

  const summary = {
    novigMarketType: novigMarket.marketType,
    novigOutcomeCount: novigOutcomes,
    novigVoids: novigMarket.voids ?? null,
    novigFee: novigMarket.fee ?? null,
    kalshiRulesPrimary0: r0Primary,
    kalshiRulesSecondary0: r0Secondary,
    kalshiRulesPrimary1: r1Primary,
    kalshiStatus0: km0.status,
    kalshiStatus1: km1.status,
    kalshiExpectedExpiration0: km0.expected_expiration_time ?? null,
  };

  if (novigOutcomes !== 2) {
    return { ok: false, reason: `novig_outcomes_${novigOutcomes}_not_2`, summary };
  }
  if (novigMarket.marketType !== "MONEY") {
    return { ok: false, reason: `novig_market_type_${novigMarket.marketType}`, summary };
  }
  if (mentionsRegulationOnly) {
    return { ok: false, reason: "kalshi_regulation_only_overtime_mismatch", summary };
  }
  // In NBA, NHL, NCAAB, NCAAWB, games cannot end in a tie (OT/shootout decides winner).
  // For any other sport (e.g. soccer/NFL where a tie is possible), check tie rules carefully!
  if (mentionsTieSettlesNo && !["NBA", "NHL", "NCAAB", "NCAAWB"].includes(league)) {
    return { ok: false, reason: "tie_settlement_rule_differs", summary };
  }
  // Check that Kalshi rules actually describe winning the game/match
  if (!/win|winner|defeat|victor/i.test(r0Primary)) {
    return { ok: false, reason: "kalshi_rules_primary_not_game_winner", summary };
  }
  return { ok: true, reason: "matched_two_outcome_game_winner_ot_included", summary };
}

function getDateTokens(startsTs: number): string[] {
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const fmt = (ms: number): string => {
    const d = new Date(ms);
    const yy = String(d.getUTCFullYear()).slice(-2);
    const mon = months[d.getUTCMonth()];
    const dd = String(d.getUTCDate()).padStart(2, "0");
    return `${yy}${mon}${dd}`;
  };
  // Include ET (UTC-5) and UTC date strings (e.g. 26DEC09 and 26DEC10)
  return [...new Set([fmt(startsTs - 5 * 3600 * 1000), fmt(startsTs)])];
}

export interface PairRecord {
  pairId: string;
  league: string;
  eventDescription: string;
  startsTs: number;
  startsUtc: string;
  team0Name: string;
  team1Name: string;
  novigEventId: string;
  novigMarketId: string;
  novigOutcome0Id: string;
  novigOutcome0Name: string;
  novigOutcome1Id: string;
  novigOutcome1Name: string;
  novigInitialEventStatus: string;
  novigInitialMarketStatus: string;
  novigVoids: string | null;
  novigFee: unknown;
  kalshiSeriesTicker: string;
  kalshiEventTicker: string;
  kalshiTicker: string; // YES = team0, NO = team1
  kalshiComplementTicker: string; // YES = team1, NO = team0
  kalshiTeam0SubTitle: string;
  kalshiTeam1SubTitle: string;
  kalshiExpectedExpiration: string | null;
  kalshiSeriesFeeType: string | null;
  kalshiSeriesFeeMultiplier: number | null;
  ruleComparison: Record<string, unknown>;
}

export interface DroppedRecord {
  league: string;
  eventDescription: string;
  startsUtc: string;
  novigEventId: string;
  novigMarketId: string | null;
  reason: string;
  details?: unknown;
}

async function main() {
  enforceDiskAndDirLimits(true);
  logProgress("pairs_discovery", "started");
  console.log(`Discovering pairs for games starting in [${WINDOW_START_ISO}, ${WINDOW_END_ISO}]...`);

  // 1. Fetch Novig open events across all leagues (plus explicit queries for NBA, NHL, NCAAB, NCAAWB)
  const eventMap = new Map<string, any>();

  const targetLeaguesFirst = ["NBA", "NHL", "NCAAB", "NCAAWB"];
  for (const lg of targetLeaguesFirst) {
    const items = await fetchAllNovig(
      `https://api.novig.com/v3/public/catalog/events?league=${lg}&status=OPEN_PREGAME,OPEN_INGAME&limit=200`,
      5
    );
    for (const ev of items) {
      if (ev?.eventId) eventMap.set(ev.eventId, ev);
    }
    console.log(`Novig events [${lg}]: ${items.length}`);
  }

  // Also scan unfiltered open events to catch any other league with games in the 5-hour window!
  const allOpenEvents = await fetchAllNovig(
    `https://api.novig.com/v3/public/catalog/events?status=OPEN_PREGAME,OPEN_INGAME&limit=200`,
    12
  );
  for (const ev of allOpenEvents) {
    if (ev?.eventId) eventMap.set(ev.eventId, ev);
  }
  console.log(`Novig total unique open events scanned: ${eventMap.size}`);

  // Filter events strictly to the pre-declared start window
  const inWindowEvents = [...eventMap.values()]
    .filter((ev) => {
      const ts = Number(ev.startsTs);
      return Number.isFinite(ts) && ts >= WINDOW_START_MS && ts <= WINDOW_END_MS;
    })
    .sort((a, b) => Number(a.startsTs) - Number(b.startsTs));

  const leaguesInWindow = new Map<string, number>();
  for (const ev of inWindowEvents) {
    const lg = String(ev.league ?? "UNKNOWN");
    leaguesInWindow.set(lg, (leaguesInWindow.get(lg) ?? 0) + 1);
  }
  console.log("Novig events in [23:00, 04:00] UTC by league:", Object.fromEntries(leaguesInWindow));

  // 2. Fetch Novig MONEY markets for every league in the window that has a candidate Kalshi series (plus NBA/NHL/NCAAB)
  const novigMarketsByEvent = new Map<string, any[]>();
  const leaguesToFetchMarkets = [...leaguesInWindow.keys()].filter(
    (lg) => lg in LEAGUE_TO_KALSHI_SERIES || ["NBA", "NHL", "NCAAB"].includes(lg)
  );

  for (const lg of leaguesToFetchMarkets) {
    const mkts = await fetchAllNovig(
      `https://api.novig.com/v3/public/catalog/markets?league=${encodeURIComponent(lg)}&marketType=MONEY&eventStatus=OPEN_PREGAME,OPEN_INGAME&limit=200`,
      10
    );
    console.log(`Novig MONEY markets [${lg}]: ${mkts.length}`);
    for (const m of mkts) {
      if (!m?.eventId) continue;
      if (!novigMarketsByEvent.has(m.eventId)) novigMarketsByEvent.set(m.eventId, []);
      novigMarketsByEvent.get(m.eventId)!.push(m);
    }
  }

  // 3. Fetch Kalshi open markets and series metadata for each league in the window with a known Kalshi series
  const kalshiSeriesMeta: Record<string, any> = {};
  const kalshiEventsByLeague: Record<string, Array<{ eventTicker: string; markets: any[] }>> = {};

  for (const lg of leaguesToFetchMarkets) {
    const seriesTicker = LEAGUE_TO_KALSHI_SERIES[lg];
    if (!seriesTicker) continue;

    const serRes = await publicGet(
      `https://api.elections.kalshi.com/trade-api/v2/series/${encodeURIComponent(seriesTicker)}`
    );
    kalshiSeriesMeta[seriesTicker] = (serRes.json as any)?.series ?? null;

    const kMkts = await fetchAllKalshiMarkets(seriesTicker, 10);
    const byEv = new Map<string, any[]>();
    for (const km of kMkts) {
      const et = String(km.event_ticker ?? "");
      if (!et) continue;
      if (!byEv.has(et)) byEv.set(et, []);
      byEv.get(et)!.push(km);
    }
    kalshiEventsByLeague[lg] = [...byEv.entries()].map(([eventTicker, markets]) => ({
      eventTicker,
      markets,
    }));
    console.log(
      `Kalshi ${seriesTicker} (${lg}): ${kMkts.length} markets across ${kalshiEventsByLeague[lg].length} events | fee_type=${kalshiSeriesMeta[seriesTicker]?.fee_type} mult=${kalshiSeriesMeta[seriesTicker]?.fee_multiplier}`
    );
  }

  // 4. Match Novig events in window against Kalshi events (strictly by teams, date/start time, and rules)
  const pairs: PairRecord[] = [];
  const dropped: DroppedRecord[] = [];
  const usedKalshiEvents = new Set<string>();

  for (const ev of inWindowEvents) {
    const lg = String(ev.league ?? "UNKNOWN");
    const desc = String(ev.description ?? "");
    const startsTs = Number(ev.startsTs);
    const startsUtc = new Date(startsTs).toISOString();

    if (!(lg in LEAGUE_TO_KALSHI_SERIES)) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: null,
        reason: "no_known_two_outcome_kalshi_series_for_league",
      });
      continue;
    }

    const evMarkets = (novigMarketsByEvent.get(ev.eventId) ?? []).filter(
      (m) => m.marketType === "MONEY" && m.status === "OPEN"
    );
    if (evMarkets.length === 0) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: null,
        reason: "no_open_novig_money_market",
      });
      continue;
    }
    // Pick the two-outcome MONEY market
    const twoWay = evMarkets.filter((m) => Array.isArray(m.outcomes) && m.outcomes.length === 2);
    if (twoWay.length !== 1) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: evMarkets[0]?.marketId ?? null,
        reason: twoWay.length === 0 ? "novig_not_two_outcomes" : `ambiguous_novig_money_markets_${twoWay.length}`,
      });
      continue;
    }
    const nm = twoWay[0];

    // Parse two teams from description ("Away @ Home" or "A vs B")
    let rawTeams: string[] = [];
    if (desc.includes("@")) {
      rawTeams = desc.split("@").map((s) => s.trim());
    } else if (/\svs\.?\s/i.test(desc)) {
      rawTeams = desc.split(/\svs\.?\s/i).map((s) => s.trim());
    }
    if (rawTeams.length !== 2 || !rawTeams[0] || !rawTeams[1]) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: nm.marketId,
        reason: "unparseable_novig_team_names",
      });
      continue;
    }

    const [teamA, teamB] = rawTeams;
    const out0 = nm.outcomes[0];
    const out1 = nm.outcomes[1];
    const dateTokens = getDateTokens(startsTs);
    const kCandidates = kalshiEventsByLeague[lg] ?? [];

    // Find matching Kalshi event(s)
    const matchedKalshiEvents = kCandidates.filter((ke) => {
      // Date token check in event_ticker
      const dateOk = dateTokens.some((tok) => ke.eventTicker.toUpperCase().includes(tok));
      if (!dateOk) return false;
      // Expiration time sanity check (if available: within -4h to +24h of start)
      const expStr = ke.markets[0]?.expected_expiration_time;
      if (expStr) {
        const expMs = Date.parse(expStr);
        if (Number.isFinite(expMs) && (expMs < startsTs - 4 * 3600_000 || expMs > startsTs + 24 * 3600_000)) {
          return false;
        }
      }
      // Check that both teams match two distinct Kalshi market yes_sub_titles
      const subs = ke.markets.map((km: any) => String(km.yes_sub_title ?? ""));
      const aIdx = subs.findIndex((s) => teamsMatchStrict(teamA, s, lg));
      const bIdx = subs.findIndex((s, idx) => idx !== aIdx && teamsMatchStrict(teamB, s, lg));
      if (aIdx >= 0 && bIdx >= 0) return true;
      // Try reverse order in case of overlap
      const bIdx2 = subs.findIndex((s) => teamsMatchStrict(teamB, s, lg));
      const aIdx2 = subs.findIndex((s, idx) => idx !== bIdx2 && teamsMatchStrict(teamA, s, lg));
      return aIdx2 >= 0 && bIdx2 >= 0;
    });

    if (matchedKalshiEvents.length === 0) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: nm.marketId,
        reason: "no_matching_kalshi_event",
        details: { teamA, teamB, dateTokens },
      });
      continue;
    }
    if (matchedKalshiEvents.length > 1) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: nm.marketId,
        reason: "multiple_matching_kalshi_events",
        details: matchedKalshiEvents.map((x) => x.eventTicker),
      });
      continue;
    }

    const ke = matchedKalshiEvents[0];
    if (usedKalshiEvents.has(ke.eventTicker)) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: nm.marketId,
        reason: "duplicate_kalshi_event_match",
        details: ke.eventTicker,
      });
      continue;
    }

    if (ke.markets.length !== 2) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: nm.marketId,
        reason: `kalshi_event_has_${ke.markets.length}_markets_not_2`,
        details: ke.eventTicker,
      });
      continue;
    }

    // Map Novig outcomes [out0, out1] specifically to Kalshi markets [km0, km1]!
    // First link out0/out1 to full team names teamA/teamB, OR directly to Kalshi yes_sub_title / ticker suffix.
    const matchOutcomeToTeam = (outName: string): { teamFull: string | null; otherFull: string | null } => {
      const mA = teamsMatchStrict(teamA, outName, lg) || normRaw(teamA).includes(normRaw(outName));
      const mB = teamsMatchStrict(teamB, outName, lg) || normRaw(teamB).includes(normRaw(outName));
      if (mA && !mB) return { teamFull: teamA, otherFull: teamB };
      if (mB && !mA) return { teamFull: teamB, otherFull: teamA };
      return { teamFull: null, otherFull: null };
    };

    const resolveOutcomeToKalshi = (outName: string, fullHint: string | null, markets: any[]): any | null => {
      const hits = markets.filter((km) => {
        const sub = String(km.yes_sub_title ?? "");
        const tickerSuffix = String(km.ticker ?? "").split("-").pop() ?? "";
        if (teamsMatchStrict(outName, sub, lg)) return true;
        if (fullHint && teamsMatchStrict(fullHint, sub, lg)) return true;
        if (tickerSuffix && normRaw(outName) === normRaw(tickerSuffix)) return true;
        return false;
      });
      return hits.length === 1 ? hits[0] : null;
    };

    const o0Hint = matchOutcomeToTeam(String(out0.name ?? ""));
    const o1Hint = matchOutcomeToTeam(String(out1.name ?? ""));

    // Ensure out0 and out1 don't map to the same full team
    let team0Full = o0Hint.teamFull;
    let team1Full = o1Hint.teamFull;
    if (team0Full && !team1Full) team1Full = o0Hint.otherFull;
    if (team1Full && !team0Full) team0Full = o1Hint.otherFull;

    let km0 = resolveOutcomeToKalshi(String(out0.name ?? ""), team0Full, ke.markets);
    let km1 = resolveOutcomeToKalshi(String(out1.name ?? ""), team1Full, ke.markets);

    // Since ke.markets has exactly 2 complementary outcomes for this already-matched 2-team game,
    // if one Novig outcome maps uniquely to 1 Kalshi market, the other outcome is the complement.
    if (km0 && !km1) {
      km1 = ke.markets.find((m: any) => m.ticker !== km0.ticker) ?? null;
    } else if (km1 && !km0) {
      km0 = ke.markets.find((m: any) => m.ticker !== km1.ticker) ?? null;
    }

    if (!km0 || !km1 || km0.ticker === km1.ticker) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: nm.marketId,
        reason: "ambiguous_outcome_to_kalshi_ticker_mapping",
        details: {
          out0: out0.name,
          out1: out1.name,
          teamA,
          teamB,
          kalshiMarkets: ke.markets.map((m: any) => ({ ticker: m.ticker, yes_sub_title: m.yes_sub_title })),
        },
      });
      continue;
    }

    // Rule comparison check (overtime / game winner)
    const ruleCheck = checkRulesCompatible(lg, nm, km0, km1);
    if (!ruleCheck.ok) {
      dropped.push({
        league: lg,
        eventDescription: desc,
        startsUtc,
        novigEventId: ev.eventId,
        novigMarketId: nm.marketId,
        reason: `rule_mismatch:${ruleCheck.reason}`,
        details: ruleCheck.summary,
      });
      continue;
    }

    const seriesTicker = LEAGUE_TO_KALSHI_SERIES[lg];
    const sMeta = kalshiSeriesMeta[seriesTicker] ?? {};
    const feeMult =
      sMeta.fee_multiplier !== undefined && sMeta.fee_multiplier !== null
        ? Number(sMeta.fee_multiplier)
        : null;

    usedKalshiEvents.add(ke.eventTicker);
    pairs.push({
      pairId: `${lg}:${ke.eventTicker}`,
      league: lg,
      eventDescription: desc,
      startsTs,
      startsUtc,
      team0Name: team0Full ?? String(out0.name),
      team1Name: team1Full ?? String(out1.name),
      novigEventId: ev.eventId,
      novigMarketId: nm.marketId,
      novigOutcome0Id: out0.outcomeId,
      novigOutcome0Name: String(out0.name),
      novigOutcome1Id: out1.outcomeId,
      novigOutcome1Name: String(out1.name),
      novigInitialEventStatus: String(ev.status ?? ""),
      novigInitialMarketStatus: String(nm.status ?? ""),
      novigVoids: nm.voids ?? null,
      novigFee: nm.fee ?? null,
      kalshiSeriesTicker: seriesTicker,
      kalshiEventTicker: ke.eventTicker,
      kalshiTicker: km0.ticker,
      kalshiComplementTicker: km1.ticker,
      kalshiTeam0SubTitle: String(km0.yes_sub_title ?? ""),
      kalshiTeam1SubTitle: String(km1.yes_sub_title ?? ""),
      kalshiExpectedExpiration: km0.expected_expiration_time ?? null,
      kalshiSeriesFeeType: sMeta.fee_type ?? null,
      kalshiSeriesFeeMultiplier: Number.isFinite(feeMult) ? feeMult : null,
      ruleComparison: {
        verdict: ruleCheck.reason,
        ...ruleCheck.summary,
      },
    });
  }

  const byLeague: Record<string, number> = {};
  for (const p of pairs) byLeague[p.league] = (byLeague[p.league] ?? 0) + 1;

  const droppedByReason: Record<string, number> = {};
  for (const d of dropped) droppedByReason[d.reason] = (droppedByReason[d.reason] ?? 0) + 1;

  const output = {
    createdUtc: new Date().toISOString(),
    windowStartUtc: WINDOW_START_ISO,
    windowEndUtc: WINDOW_END_ISO,
    booksReadBeforeWritingPairs: 0,
    novigEventsInWindow: inWindowEvents.length,
    novigEventsInWindowByLeague: Object.fromEntries(leaguesInWindow),
    kalshiSeriesMetadata: kalshiSeriesMeta,
    pairedCount: pairs.length,
    pairedByLeague: byLeague,
    droppedCount: dropped.length,
    droppedByReason,
    requestSummaryAfterPairs: getRequestSummary(),
    pairs,
    dropped,
  };

  const outPath = path.join(DATA_DIR, "pairs.json");
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), "utf8");

  console.log(`\nWrote ${outPath}`);
  console.log(`Paired: ${pairs.length} (${JSON.stringify(byLeague)}) | Dropped: ${dropped.length} (${JSON.stringify(droppedByReason)})`);
  console.log("\n--- PAIRED GAMES ---");
  for (const p of pairs) {
    console.log(
      `  [${p.league}] ${p.startsUtc} | ${p.eventDescription} | N(${p.novigOutcome0Name}/${p.novigOutcome1Name}) <-> K(${p.kalshiTicker}: YES=${p.kalshiTeam0SubTitle}, NO=${p.kalshiTeam1SubTitle}) | status=${p.novigInitialEventStatus}`
    );
  }
  console.log("\n--- DROPPED GAMES (first 40) ---");
  for (const d of dropped.slice(0, 40)) {
    console.log(`  [${d.league}] ${d.startsUtc} | ${d.eventDescription} | reason=${d.reason}`);
  }

  const reqSum = getRequestSummary();
  logProgress(
    "pairs_discovery",
    `done paired=${pairs.length} dropped=${dropped.length} novig_req=${reqSum.novigRequests} kalshi_req=${reqSum.kalshiRequests}`
  );
}

main().catch((err) => {
  console.error(err);
  logProgress("pairs_discovery", `error ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
