/**
 * Candidate-pair discovery helper (for human review; it does not decide anything).
 *
 *   NODE_USE_ENV_PROXY=1 npx tsx src/pairs/discover.ts --topic fed [--top 40] [--min-score 0.35] [--max-days 21] [--all] [--rules] [--json]
 *
 * (In the research container Node's built-in fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY=1 is set;
 * without it every request fails with ENOTFOUND and is retried with backoff.)
 *   npx tsx src/pairs/discover.ts --topic politics --kalshi-series KXTRUMPOUT27,KXHEGSETHOUT --pm-tags politics
 *
 * Pulls open events for a topic from Kalshi (by series ticker) and Polymarket (by tag), flattens them into binary
 * markets, and ranks Kalshi×Polymarket pairs by a simple score:
 *   0.5 × token Jaccard (normalized event+market titles, with a small synonym map)
 * + 0.3 × strike match (any number on one side within 0.05% relative / 0.011 abs of a number on the other side)
 * + 0.1 × close-date proximity (exp(-|Δdays| / 3))
 * + 0.1 × same comparator class ("above/≥/+" vs "below/≤/<" vs exact bucket)
 * By default only the best Polymarket candidate per Kalshi market is shown (--all to show every pair).
 *
 * Matching titles/strikes does NOT mean matching resolution rules. Use --rules to print both rule texts for the top
 * candidates, then document the differences in src/pairs/catalog.ts. Known traps: different fixing time or price
 * source (BTC 5pm ET BRTI average vs noon ET Binance 1m close), "above X" vs "≥ X" at one-decimal precision,
 * announcement-vs-departure clauses, point-in-time vs by-date events.
 */
import { fetchJson } from "../lib/http.js";

const KALSHI = "https://api.elections.kalshi.com/trade-api/v2";
const GAMMA = "https://gamma-api.polymarket.com";

interface TopicConfig {
  kalshiSeries: string[];
  pmTags: string[];
  /** Keep only markets whose combined title matches (both venues). */
  keyword?: RegExp;
}

const TOPICS: Record<string, TopicConfig> = {
  fed: {
    kalshiSeries: ["KXFEDDECISION", "KXFED", "KXRATECUTCOUNT", "KXRATEHIKE", "KXRATECUT", "KXFEDMEET", "KXZERORATE"],
    pmTags: ["fed-rates", "fed"],
    keyword: /\b(fed|fomc|rate|rates|bps|cut|cuts|hike|hikes)\b/i,
  },
  cpi: {
    kalshiSeries: ["KXCPI", "KXCPIYOY", "KXCPICORE", "KXCPICOREYOY", "KXHIGHINFLATION", "KXLCPIMAXYOY"],
    pmTags: ["inflation", "economy"],
    keyword: /\b(cpi|inflation)\b/i,
  },
  jobs: {
    kalshiSeries: ["KXPAYROLLS", "KXU3", "KXU3MAX"],
    pmTags: ["jobs", "economy"],
    keyword: /\b(jobs|payrolls?|unemployment)\b/i,
  },
  gdp: {
    kalshiSeries: ["KXGDP", "KXGDPYEAR", "KXRECSSNBER"],
    pmTags: ["gdp", "economy", "recession"],
    keyword: /\b(gdp|recession)\b/i,
  },
  yields: {
    kalshiSeries: ["KX10YRDIRHM", "KX10YRDIRLM", "KX10YRDIRHW", "KX10YRDIRLW", "KXTNOTE"],
    pmTags: ["economy", "finance"],
    keyword: /\b(treasury|yield)\b/i,
  },
  equity: {
    kalshiSeries: ["KXINXY", "KXINXDIRY", "KXINXMAXMON", "KXINXMINMON", "KXINX", "KXNASDAQ100Y", "KXNDQDIRY", "KXNASDAQ100"],
    pmTags: ["stocks", "indicies", "finance"],
    keyword: /\b(s&p|spx|spy|nasdaq|ndx)\b/i,
  },
  crypto: {
    kalshiSeries: ["KXBTCD", "KXETHD", "KXBTCMAXY", "KXBTCMINY", "KXETHMAXY", "KXETHMINY", "KXBTCMAXMON", "KXBTCMINMON"],
    pmTags: ["bitcoin", "ethereum", "crypto-prices"],
    keyword: /\b(bitcoin|btc|ethereum|eth)\b/i,
  },
  politics: {
    kalshiSeries: ["KXTRUMPOUT27", "KXHEGSETHOUT", "KXLEAVEPOWELLGOV", "KXCRYPTOSTRUCTURE", "KXPAHLAVIHEAD", "KXVENEZUELALEADER", "KXFRENCHPRES", "KXGOVTSHUTDOWN", "KXKASHOUT"],
    pmTags: ["politics", "geopolitics", "elections"],
  },
};

// ---------------------------------------------------------------- CLI args
function parseArgs(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else out[key] = true;
  }
  return out;
}

// ---------------------------------------------------------------- normalized market rows
interface Row {
  venue: "kalshi" | "polymarket";
  id: string; // Kalshi ticker | Polymarket YES token id
  group: string; // Kalshi series | Polymarket event slug
  event: string;
  label: string;
  closeMs?: number;
  bid?: number;
  ask?: number;
  volume?: number;
  rules: string;
  tokens: Set<string>;
  numbers: number[];
  cmp: Cmp;
}

type Cmp = "gt" | "lt" | "eq";
/** Comparator class of a market label: threshold-above, threshold-below or exact bucket/event. */
function comparator(s: string): Cmp {
  const t = s.toLowerCase();
  if (/[>≥↑+]|\babove\b|\bor (more|higher|above)\b|\bat least\b|\breach\b|\bhigher than\b|\bgreater\b/.test(t)) return "gt";
  if (/[<≤↓]|\bbelow\b|\bor (less|lower|below)\b|\bdip\b|\bless than\b|\blower than\b/.test(t)) return "lt";
  return "eq";
}

const num = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const ms = (iso: unknown): number | undefined => (typeof iso === "string" && iso ? Date.parse(iso) || undefined : undefined);

const STOP = new Set(
  "the a an of in on at by to be will what how is are for and or after before end this that than price value rate year month day market resolve resolves yes no 2026 2027 2028 et est pm am".split(" "),
);
const SYN: Record<string, string> = {
  decrease: "cut", decreases: "cut", cuts: "cut", lower: "cut", lowered: "cut",
  increase: "hike", increases: "hike", hikes: "hike", raise: "hike",
  maintain: "hold", maintains: "hold", unchanged: "hold", change: "hold",
  bitcoin: "btc", ethereum: "eth", spx: "sp500", "s&p": "sp500", inx: "sp500",
  bps: "bp", basis: "bp", jobs: "payrolls", payroll: "payrolls", nonfarm: "payrolls",
  unemployment: "u3", inflation: "cpi", dip: "low", below: "low", reach: "high", above: "high",
  jan: "january", feb: "february", mar: "march", apr: "april", jun: "june", jul: "july", aug: "august", sep: "september", oct: "october", nov: "november", dec: "december",
};

function tokenize(s: string): Set<string> {
  const toks = s
    .toLowerCase()
    .replace(/s&p\s*500/g, "sp500")
    .replace(/[^a-z0-9&.%]+/g, " ")
    .split(" ")
    .map((t) => t.replace(/^[.%]+|[.%]+$/g, ""))
    .filter((t) => t && !/^\d/.test(t) && !STOP.has(t))
    .map((t) => SYN[t] ?? t);
  return new Set(toks);
}

/** Extract numeric strikes: "$60,000", "4.25%", "150k", "-0.3%", "25 bps". */
function numbers(s: string): number[] {
  const out: number[] = [];
  const re = /(-?\d[\d,]*(?:\.\d+)?)\s*(k|m)?/gi;
  for (const m of s.matchAll(re)) {
    let v = Number(m[1].replace(/,/g, ""));
    if (!Number.isFinite(v)) continue;
    if (m[2]?.toLowerCase() === "k") v *= 1e3;
    if (m[2]?.toLowerCase() === "m") v *= 1e6;
    if (v >= 2000 && v <= 2100 && Number.isInteger(v)) continue; // years
    out.push(v);
  }
  return out;
}

// ---------------------------------------------------------------- fetchers
async function kalshiRows(series: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (const s of series) {
    let cursor = "";
    for (let page = 0; page < 10; page++) {
      const url = `${KALSHI}/events?series_ticker=${encodeURIComponent(s)}&status=open&with_nested_markets=true&limit=100${cursor ? `&cursor=${cursor}` : ""}`;
      let r: { events?: Record<string, unknown>[]; cursor?: string };
      try {
        r = await fetchJson(url);
      } catch (e) {
        console.error(`kalshi ${s}: ${(e as Error).message}`);
        break;
      }
      for (const ev of r.events ?? []) {
        const evTitle = String(ev.title ?? "");
        const sub = String(ev.sub_title ?? "");
        for (const m of (ev.markets as Record<string, unknown>[] | undefined) ?? []) {
          if (m.status !== "active") continue;
          const label = String(m.yes_sub_title || m.subtitle || m.title || m.ticker);
          const text = `${evTitle} ${sub} ${label}`;
          rows.push({
            venue: "kalshi",
            id: String(m.ticker),
            group: s,
            event: `${evTitle} (${sub})`,
            label,
            closeMs: ms(m.close_time) ?? ms(m.expected_expiration_time), // close_time = fixing time for most series; expected_expiration can be stale on multi-date events
            bid: num(m.yes_bid_dollars),
            ask: num(m.yes_ask_dollars),
            volume: num(m.volume_fp),
            rules: `${m.rules_primary ?? ""}\n${m.rules_secondary ?? ""}`.trim(),
            tokens: tokenize(text),
            numbers: [...numbers(label), ...[num(m.floor_strike), num(m.cap_strike)].filter((x): x is number => x !== undefined)],
            cmp: comparator(label),
          });
        }
      }
      cursor = r.cursor ?? "";
      if (!cursor || !(r.events ?? []).length) break;
    }
  }
  return rows;
}

async function polymarketRows(tags: string[], pages: number): Promise<Row[]> {
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    for (let page = 0; page < pages; page++) {
      // limit <= 50: larger pages are served gzip-only by gamma.
      const url = `${GAMMA}/events?closed=false&tag_slug=${encodeURIComponent(tag)}&limit=50&offset=${page * 50}&order=volume&ascending=false`;
      let evs: Record<string, unknown>[];
      try {
        evs = await fetchJson(url);
      } catch (e) {
        console.error(`polymarket ${tag}: ${(e as Error).message}`);
        break;
      }
      for (const ev of evs) {
        for (const m of (ev.markets as Record<string, unknown>[] | undefined) ?? []) {
          if (m.closed || m.active === false) continue;
          let tokens: string[] = [];
          try {
            tokens = JSON.parse(String(m.clobTokenIds ?? "[]"));
          } catch {
            /* ignore */
          }
          const id = tokens[0];
          if (!id || seen.has(id)) continue;
          seen.add(id);
          const label = String(m.groupItemTitle || m.question || "");
          const q = String(m.question ?? "");
          rows.push({
            venue: "polymarket",
            id,
            group: String(ev.slug),
            event: String(ev.title ?? ""),
            label: q || label,
            closeMs: ms(m.endDate) ?? ms(ev.endDate),
            bid: num(m.bestBid),
            ask: num(m.bestAsk),
            volume: num(m.volumeNum),
            rules: String(m.description || ev.description || ""),
            tokens: tokenize(`${ev.title} ${q} ${label}`),
            numbers: numbers(`${label} ${q.replace(/\b20\d\d\b/g, "")}`),
            cmp: comparator(`${label} ${q}`),
          });
        }
      }
      if (evs.length < 50) break;
    }
  }
  return rows;
}

// ---------------------------------------------------------------- scoring
function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const uni = a.size + b.size - inter;
  return uni ? inter / uni : 0;
}
function strikeMatch(a: number[], b: number[]): number {
  if (!a.length || !b.length) return 0;
  for (const x of a)
    for (const y of b) {
      const tol = Math.max(0.011, 0.0005 * Math.max(Math.abs(x), Math.abs(y)));
      if (Math.abs(x - y) <= tol) return 1;
    }
  return 0;
}
function dateProx(a?: number, b?: number): number {
  if (a === undefined || b === undefined) return 0;
  return Math.exp(-Math.abs(a - b) / 86_400_000 / 3);
}

const fmt = (v?: number) => (v === undefined ? "  -  " : v.toFixed(3));
const day = (t?: number) => (t === undefined ? "?" : new Date(t).toISOString().slice(0, 16).replace("T", " "));

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const topic = String(args.topic ?? "fed");
  const cfg = TOPICS[topic];
  if (!cfg && !args["kalshi-series"]) {
    console.error(`unknown topic '${topic}'. Known: ${Object.keys(TOPICS).join(", ")} (or pass --kalshi-series and --pm-tags)`);
    process.exit(1);
  }
  const series = args["kalshi-series"] ? String(args["kalshi-series"]).split(",") : cfg.kalshiSeries;
  const tags = args["pm-tags"] ? String(args["pm-tags"]).split(",") : cfg.pmTags;
  const keyword = args.keyword ? new RegExp(String(args.keyword), "i") : cfg?.keyword;
  const top = Number(args.top ?? 40);
  const minScore = Number(args["min-score"] ?? 0.3);
  const maxDays = Number(args["max-days"] ?? 21);
  const pmPages = Number(args["pm-pages"] ?? 4);

  const fetchedAt = new Date().toISOString();
  const [k, p0] = await Promise.all([kalshiRows(series), polymarketRows(tags, pmPages)]);
  const pm = keyword ? p0.filter((r) => keyword.test(`${r.event} ${r.label}`)) : p0;
  console.error(`fetched ${fetchedAt}: ${k.length} Kalshi markets (${series.length} series), ${pm.length} Polymarket markets (${tags.join(",")})`);

  type Cand = { k: Row; p: Row; score: number; jac: number; strike: number; prox: number; cmpOk: number };
  const cands: Cand[] = [];
  for (const a of k) {
    for (const b of pm) {
      if (a.closeMs !== undefined && b.closeMs !== undefined && Math.abs(a.closeMs - b.closeMs) > maxDays * 86_400_000) continue;
      const jac = jaccard(a.tokens, b.tokens);
      if (jac === 0) continue;
      const strike = strikeMatch(a.numbers, b.numbers);
      const prox = dateProx(a.closeMs, b.closeMs);
      const cmpOk = a.cmp === b.cmp ? 1 : 0;
      const score = 0.5 * jac + 0.3 * strike + 0.1 * prox + 0.1 * cmpOk;
      if (score >= minScore) cands.push({ k: a, p: b, score, jac, strike, prox, cmpOk });
    }
  }
  cands.sort((x, y) => y.score - x.score);
  let ranked = cands;
  if (!args.all) {
    const seenK = new Set<string>();
    ranked = cands.filter((c) => (seenK.has(c.k.id) ? false : (seenK.add(c.k.id), true)));
  }
  const best = ranked.slice(0, top);

  if (args.json) {
    console.log(
      JSON.stringify(
        best.map((c) => ({
          score: +c.score.toFixed(3),
          kalshi: { ticker: c.k.id, series: c.k.group, label: `${c.k.event} — ${c.k.label}`, bid: c.k.bid, ask: c.k.ask, closes: day(c.k.closeMs) },
          polymarket: { tokenId: c.p.id, slug: c.p.group, question: c.p.label, bid: c.p.bid, ask: c.p.ask, ends: day(c.p.closeMs) },
        })),
        null,
        1,
      ),
    );
    return;
  }

  console.log(`# Candidate pairs for topic '${topic}' (fetched ${fetchedAt}) — score = 0.5·jaccard + 0.3·strike + 0.1·date + 0.1·comparator`);
  for (const c of best) {
    console.log(
      `\n${c.score.toFixed(3)}  [jac ${c.jac.toFixed(2)} strike ${c.strike} date ${c.prox.toFixed(2)} cmp ${c.k.cmp}/${c.p.cmp}]` +
        `\n  K  ${c.k.id}  "${c.k.event} — ${c.k.label}"  bid ${fmt(c.k.bid)} ask ${fmt(c.k.ask)}  closes ${day(c.k.closeMs)}` +
        `\n  PM ${c.p.group}  "${c.p.label}"  bid ${fmt(c.p.bid)} ask ${fmt(c.p.ask)}  ends ${day(c.p.closeMs)}  token ${c.p.id.slice(0, 14)}…`,
    );
    if (args.rules) {
      console.log(`  K rules : ${c.k.rules.replace(/\s+/g, " ").slice(0, 600)}`);
      console.log(`  PM rules: ${c.p.rules.replace(/\s+/g, " ").slice(0, 600)}`);
    }
  }
  if (!best.length) console.log("(no candidates above threshold; try --min-score 0.2 or --max-days 60)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
