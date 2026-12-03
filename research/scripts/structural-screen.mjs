// Screen one venue's open-market universe (from scripts/universe.mjs) for single-venue structures whose listed
// top-of-book prices would lock a profit after taker fees. SCREEN ONLY: list quotes can be stale or one contract deep,
// and "mutually exclusive" / strike metadata can be wrong. Every hit must be re-checked on live order books and
// against the rules text (scripts/structural-verify.ts) before it is believed.
//
//   node scripts/structural-screen.mjs --venue kalshi|pmus|pm [--dir data/universe] [--min 0.0] [--out file.json]
//
// Structures:
//   no-set   Events whose markets are mutually exclusive: buying NO on k of them pays at least k-1.
//            Profit per set = sum(1 - noAsk_i - fee_i) - 1 over the chosen markets (only positive terms are chosen).
//   yes-set  Buying YES on every market of an event costs less than $1. Locks a profit ONLY if the listed markets are
//            exhaustive (some outcome must win), which the screen cannot know: flagged needsExhaustive.
//   ladder   Threshold markets on one underlying and one date: YES(lower strike) + NO(higher strike) pays at least 1.
import { createReadStream, writeFileSync } from "node:fs";
import { join } from "node:path";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const venue = arg("venue", "kalshi");
const dir = arg("dir", "data/universe");
const minEdge = Number(arg("min", "0"));
const outFile = arg("out", "");

// Screening fee per contract (taker). Kalshi: 0.07 p(1-p) (series-specific multipliers are applied at verification).
// Polymarket US: the market's own feeCoefficient. Polymarket: feeSchedule.rate when fees are enabled.
const quad = (coef) => (p) => coef * p * (1 - p);
const num = (x) => (x === undefined || x === null || x === "" ? NaN : Number(x));

/** Normalize an event to { id, title, me, markets: [{ id, label, yesBid, yesAsk, bidSize, askSize, fee, strikeType, floor, cap, close }] }. */
function normalize(e) {
  if (venue === "kalshi") {
    const ms = (e.markets ?? []).filter((m) => m.status === "active" && m.market_type === "binary" && !m.mve_collection_ticker);
    return {
      id: e.event_ticker, series: e.series_ticker, title: e.title, category: e.category, me: e.mutually_exclusive === true, total: (e.markets ?? []).length,
      markets: ms.map((m) => ({
        id: m.ticker, label: m.yes_sub_title ?? m.title, yesBid: num(m.yes_bid_dollars), yesAsk: num(m.yes_ask_dollars), bidSize: num(m.yes_bid_size_fp),
        askSize: num(m.yes_ask_size_fp), fee: quad(0.07), strikeType: m.strike_type, floor: num(m.floor_strike), cap: num(m.cap_strike),
        close: m.close_time, exp: m.expected_expiration_time, vol24: num(m.volume_24h_fp), rules: m.rules_primary,
      })),
    };
  }
  if (venue === "pmus") {
    const ms = (e.markets ?? []).filter((m) => m.active && !m.closed && m.status === "MARKET_STATUS_OPEN");
    return {
      id: e.slug, series: e.seriesSlug, title: e.title, category: e.category, me: undefined, total: (e.markets ?? []).length,
      markets: ms.map((m) => ({
        id: m.slug, label: m.title ?? m.question, yesBid: num(m.bestBidQuote?.value), yesAsk: num(m.bestAskQuote?.value), bidSize: NaN, askSize: NaN,
        fee: quad(num(m.feeCoefficient) || 0.11), type: m.marketType, sportsType: m.sportsMarketType, close: m.endDate, question: m.question,
        sides: (m.marketSides ?? []).map((s) => `${s.description}${s.team?.name ? `=${s.team.name}` : ""}${s.long ? "(long)" : ""}`).join(" / "),
      })),
    };
  }
  const ms = (e.markets ?? []).filter((m) => m.active && !m.closed && m.acceptingOrders !== false && m.enableOrderBook !== false);
  return {
    id: e.slug, series: "", title: e.title, category: (e.tags ?? []).slice(0, 3).join(","), me: e.negRisk === true, augmented: e.negRiskAugmented === true,
    total: (e.markets ?? []).length,
    markets: ms.map((m) => ({
      id: m.slug, label: m.groupItemTitle ?? m.question, yesBid: num(m.bestBid), yesAsk: num(m.bestAsk), bidSize: NaN, askSize: NaN,
      fee: quad(m.feesEnabled && m.feeSchedule?.rate > 0 ? Number(m.feeSchedule.rate) : 0), close: m.endDate, tokens: m.clobTokenIds, liq: num(m.liquidityNum),
      question: m.question,
    })),
  };
}

// Polymarket US has no exclusivity flag. Titles that name exactly one winner are treated as mutually exclusive for
// the screen (and still have to be read); qualifiers, "top N", totals and "or above" ladders are not sets.
const PMUS_SINGLE_WINNER = /\b(champion|winner|mvp|of the year|heisman|nominee|who will win|to win|next (president|prime minister|chair|pope|ceo|manager|head coach)|first overall|golden boot|top scorer|leader)\b/i;
const PMUS_NOT_EXCLUSIVE = /(qualif|top \d|\d\+|or above|or more|players to|teams to|division winners|conference winners|announce)/i;
const valid = (p) => Number.isFinite(p) && p > 0 && p < 1;
const hits = [];
const stats = { events: 0, meEvents: 0, ladderEvents: 0 };

function noSet(ev) {
  // Chosen legs: every market with a YES bid (NO ask = 1 - yesBid) whose contribution after fee is positive.
  const legs = ev.markets
    .filter((m) => valid(m.yesBid))
    .map((m) => {
      const noAsk = 1 - m.yesBid;
      return { id: m.id, label: m.label, noAsk: +noAsk.toFixed(4), size: m.bidSize, contrib: 1 - noAsk - m.fee(noAsk) };
    })
    .filter((l) => l.contrib > 0);
  if (legs.length < 2) return;
  const edge = legs.reduce((s, l) => s + l.contrib, 0) - 1;
  if (edge > minEdge)
    hits.push({ kind: "no-set", venue, event: ev.id, title: ev.title, category: ev.category, edge: +edge.toFixed(4), legs: legs.length, of: ev.total,
      minSize: Math.min(...legs.map((l) => l.size)), close: ev.markets[0]?.close, detail: legs.map((l) => `${l.label}: NO ${l.noAsk}`) });
}

function yesSet(ev) {
  if (ev.markets.length < 2 || ev.markets.length !== ev.total) return; // a non-open market may hold the winner
  if (!ev.markets.every((m) => valid(m.yesAsk))) return;
  const cost = ev.markets.reduce((s, m) => s + m.yesAsk + m.fee(m.yesAsk), 0);
  // Numeric bucket sets with both tails listed ("less than" and "greater than" markets) are exhaustive by construction
  // if the buckets are contiguous (still to be read at verification); named-candidate lists are not.
  const types = new Set(ev.markets.map((m) => m.strikeType));
  const tails = (types.has("less") || types.has("less_or_equal")) && (types.has("greater") || types.has("greater_or_equal"));
  const edge = 1 - cost;
  if (edge > minEdge)
    hits.push({ kind: tails ? "yes-set-buckets" : "yes-set", venue, needsExhaustive: !tails, augmented: ev.augmented, event: ev.id, title: ev.title, category: ev.category, edge: +edge.toFixed(4),
      legs: ev.markets.length, of: ev.total, minSize: Math.min(...ev.markets.map((m) => m.askSize)), close: ev.markets[0]?.close,
      detail: ev.markets.map((m) => `${m.label}: YES ${m.yesAsk}`) });
}

function ladder(ev) {
  // Kalshi strike metadata. "greater": YES when value > floor. "less": YES when value < cap.
  for (const [type, key, lowerContainsHigher] of [["greater", "floor", true], ["greater_or_equal", "floor", true], ["less", "cap", false], ["less_or_equal", "cap", false]]) {
    const all = ev.markets.filter((m) => m.strikeType === type && Number.isFinite(m[key]));
    // One event can hold ladders for several players or teams. The ticker minus its trailing strike number names the
    // underlying (KXNBAREB-26DEC03WASMIA-MIAKTHOMPSON11-6 -> ...-MIAKTHOMPSON11; KXNFLSPREAD-...-MIA2 -> ...-MIA).
    const groups = new Map();
    for (const m of all) {
      const k = m.id.replace(/-?[\d.]+(P\d+)?$/, "");
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(m);
    }
    for (const ms of groups.values()) {
    ms.sort((a, b) => a[key] - b[key]);
    if (ms.length < 2) continue;
    stats.ladderEvents++;
    for (let i = 0; i < ms.length; i++)
      for (let j = i + 1; j < ms.length; j++) {
        // Markets of one event can expire at different times (e.g. "by date" ladders); only compare equal expiries here.
        if (ms[i].close !== ms[j].close || ms[i][key] === ms[j][key]) continue;
        const [sup, sub] = lowerContainsHigher ? [ms[i], ms[j]] : [ms[j], ms[i]]; // YES(sup) contains YES(sub)
        if (!valid(sup.yesAsk) || !valid(sub.yesBid)) continue;
        const noAsk = 1 - sub.yesBid;
        const edge = 1 - sup.yesAsk - sup.fee(sup.yesAsk) - noAsk - sub.fee(noAsk);
        if (edge > minEdge)
          hits.push({ kind: "ladder", venue, event: ev.id, title: ev.title, category: ev.category, edge: +edge.toFixed(4), legs: 2,
            minSize: Math.min(sup.askSize, sub.bidSize), close: sup.close,
            detail: [`YES ${sup.id} (${type} ${sup[key]}) @ ${sup.yesAsk}`, `NO ${sub.id} (${type} ${sub[key]}) @ ${noAsk.toFixed(4)}`] });
      }
    }
  }
}

const file = join(dir, `${venue}.jsonl`);
/** Lines split on LF only (readline also splits on U+2028/U+2029, which occur inside rule texts). */
async function* lines(path) {
  let rest = "";
  for await (const chunk of createReadStream(path, { encoding: "utf8" })) {
    const parts = (rest + chunk).split(String.fromCharCode(10));
    rest = parts.pop();
    yield* parts;
  }
  if (rest) yield rest;
}
for await (const line of lines(file)) {
  if (!line) continue;
  const ev = normalize(JSON.parse(line));
  stats.events++;
  if (venue === "kalshi") ladder(ev);
  // Polymarket US has no exclusivity flag: screen every multi-market event and decide exclusivity by reading it.
  if (venue === "pmus") ev.me = PMUS_SINGLE_WINNER.test(ev.title) && !PMUS_NOT_EXCLUSIVE.test(ev.title);
  if (ev.me) {
    stats.meEvents++;
    noSet(ev);
    yesSet(ev);
  }
}
hits.sort((a, b) => b.edge - a.edge);
const byKind = {};
for (const h of hits) byKind[h.kind] = (byKind[h.kind] ?? 0) + 1;
console.log(JSON.stringify({ venue, ...stats, hits: hits.length, byKind }));
for (const h of hits.slice(0, Number(arg("top", "40"))))
  console.log(`${h.kind.padEnd(7)} edge ${h.edge.toFixed(4)} size ${String(h.minSize).padStart(8)} legs ${h.legs}${h.of ? "/" + h.of : ""} ${h.event} | ${String(h.title).slice(0, 60)} | close ${h.close}`);
if (outFile) writeFileSync(outFile, JSON.stringify(hits, null, 1));
