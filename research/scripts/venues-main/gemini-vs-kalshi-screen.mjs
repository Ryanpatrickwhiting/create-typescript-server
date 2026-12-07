// Screen: every quoted Gemini prediction contract outside sports against every open Kalshi market, by text overlap,
// printing only candidate twins whose TOP-OF-BOOK quotes cross (Gemini bid above Kalshi ask, or Kalshi bid above
// Gemini ask). Read-only, from two saved public listings. The text match is loose on purpose: every line printed
// is a candidate to read the rules for and re-price on live books, never a finding.
//
//   node scripts/venues-main/gemini-vs-kalshi-screen.mjs <gemini-events.json> <kalshi.jsonl> [--min-score 0.6] [--cats Politics,Economics,...]
import { readFileSync } from "node:fs";
const [gFile, kFile] = process.argv.slice(2);
const opt = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const minScore = Number(opt("min-score", "0.6"));
const cats = new Set(opt("cats", "Politics,Economics,Business,Culture,Tech,Commodities,Crypto,Weather").split(","));
const STOP = new Set("the a an of in on at to be will who what when which how for and or with this that their its is are before after by than from next year end price get become leave left office yes no above below least most".split(" "));
const MONTHS = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/(\d),(\d)/g, "$1$2").replace(/[^a-z0-9.%$]+/g, " ");
const toks = (s) => new Set(norm(s).split(" ").map((w) => (MONTHS[w] ? `m${MONTHS[w]}` : w.replace(/\.$/, ""))).filter((w) => w.length >= 2 && !STOP.has(w)));

const kal = [];
for (const line of readFileSync(kFile, "utf8").split("\n")) {
  if (!line) continue;
  const e = JSON.parse(line);
  for (const m of e.markets ?? []) {
    if (m.status && m.status !== "active" && m.status !== "open") continue;
    const bid = Number(m.yes_bid_dollars ?? NaN), ask = Number(m.yes_ask_dollars ?? NaN);
    if (!(ask > 0 && ask < 1) && !(bid > 0)) continue;
    kal.push({ ticker: m.ticker, text: `${e.title} | ${m.yes_sub_title ?? ""}`, st: toks(m.yes_sub_title ?? ""), t: toks(`${e.title} ${e.sub_title ?? ""} ${m.yes_sub_title ?? ""} ${m.title ?? ""}`), bid, ask, close: m.close_time });
  }
}
// Inverted index on tokens to keep this fast.
const index = new Map();
kal.forEach((k, i) => { for (const w of k.t) (index.get(w) ?? index.set(w, []).get(w)).push(i); });
const { events } = JSON.parse(readFileSync(gFile, "utf8"));
let screened = 0, printed = 0;
for (const e of events) {
  if (!cats.has(e.category)) continue;
  for (const c of e.contracts) {
    const gBid = Number(c.prices?.bestBid ?? NaN), gAsk = Number(c.prices?.bestAsk ?? NaN);
    if (!(gBid > 0) && !(gAsk > 0)) continue;
    screened++;
    const gt = toks(`${e.title} ${c.label}`);
    const counts = new Map();
    for (const w of gt) { const l = index.get(w); if (l && l.length < 20000) for (const i of l) counts.set(i, (counts.get(i) ?? 0) + 1); }
    // The contract label (a name, a date or a level) must be matched exactly: every label word must appear in the
    // Kalshi market's own sub-title, and the two must carry the same set of numbers.
    const lt = toks(c.label);
    const nums = (set) => [...set].filter((w) => /\d/.test(w)).map((w) => w.replace(/[$%]/g, "").replace(/\.0+$/, "")).sort().join(",");
    const cand = [...counts.entries()]
      .map(([i, n]) => ({ k: kal[i], score: n / gt.size }))
      .filter((x) => x.score >= minScore)
      .filter((x) => { const st = x.k.st; for (const w of lt) if (!/\d/.test(w) && !st.has(w)) return false; return nums(lt) === nums(st); });
    const hits = [];
    for (const { k, score } of cand) {
      const sellG = gBid > 0 && k.ask > 0 && k.ask < 1 ? gBid - k.ask : -1; // buy YES on Kalshi, buy NO on Gemini
      const sellK = k.bid > 0 && gAsk > 0 ? k.bid - gAsk : -1; // buy YES on Gemini, buy NO on Kalshi
      const edge = Math.max(sellG, sellK);
      if (edge > 0.005) hits.push({ k, score, edge, dir: sellG >= sellK ? "Kalshi YES + Gemini NO" : "Gemini YES + Kalshi NO" });
    }
    hits.sort((a, b) => b.score - a.score || b.edge - a.edge);
    for (const h of hits.slice(0, 3)) {
      printed++;
      console.log(`${(h.edge * 100).toFixed(1)}c ${h.dir} | score ${h.score.toFixed(2)} | G ${c.instrumentSymbol} "${e.title} / ${c.label}" ${gBid || "-"}/${gAsk || "-"} exp ${String(c.expiryDate ?? e.expiryDate).slice(0, 10)} | K ${h.k.ticker} "${h.k.text}" ${h.k.bid}/${h.k.ask} close ${String(h.k.close).slice(0, 10)}`);
    }
  }
}
console.log(`screened ${screened} quoted Gemini contracts against ${kal.length} Kalshi markets; printed ${printed} candidate lines`);
