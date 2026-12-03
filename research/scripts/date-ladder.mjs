// Deadline ladders inside one venue, from the universe files written by scripts/universe.mjs. SCREEN ONLY, on listed
// best quotes: every hit has to be read (are the two markets really the same question with different deadlines?)
// and re-priced on order books.
//
// "Will X happen by March 31?" can never be worth more than "Will X happen by June 30?". If the earlier deadline's
// bid is above the later deadline's ask, buying YES on the later one and NO on the earlier one costs less than the
// $1 it pays at least (it pays $2 if X happens between the two deadlines).
//
//   node scripts/date-ladder.mjs [--dir data/universe] [--min 0.005] [--top 40] [--out file.json]
//
// Markets are grouped when their question text is identical once dates are removed and the text says "by",
// "before", "until" or "prior to". Kalshi lists deadlines as separate events of one series, so Kalshi groups span a
// series; the Polymarket venues group within an event.
import { createReadStream, writeFileSync } from "node:fs";
import { join } from "node:path";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const dir = arg("dir", "data/universe");
const minEdge = Number(arg("min", "0.005"));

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

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE_PARTS = [
  new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+20\\d\\d)?\\b`, "g"),
  new RegExp(`\\b(?:end of|the end of)\\s+${MONTH}\\b`, "g"),
  new RegExp(`\\b${MONTH}\\.?(?:\\s+20\\d\\d)?\\b`, "g"),
  /\bq[1-4]\b/g,
  /\b20\d\d\b/g,
  /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g,
];
// "by" must introduce a date ("by March 31", "before 2027", "by the end of Q1"), not an amount ("wins by over 5.5",
// "increase by more than 2.5%", "hike rates by 25bps"): those are separate periods, not deadlines.
const CUMULATIVE = new RegExp(`\\b(?:by|before|until|prior to)\\s+(?:the\\s+)?(?:end of\\s+)?(?:${MONTH}\\b|20\\d\\d\\b|q[1-4]\\b|\\d{1,2}\\/\\d)`);
/** The question with its dates removed; null unless the text reads as a cumulative deadline. */
function skeleton(text) {
  let s = String(text ?? "").toLowerCase();
  if (!CUMULATIVE.test(s) || /\bbetween\b/.test(s)) return null;
  for (const re of DATE_PARTS) s = s.replace(re, " ");
  return s.replace(/[^a-z0-9$%.]+/g, " ").replace(/\s+/g, " ").trim();
}

const kFee = (p) => 0.07 * p * (1 - p);
const pmusFee = (p) => 0.0695 * p * (1 - p);
/** venue -> group key -> markets */
const groups = { kalshi: new Map(), pmus: new Map(), pm: new Map() };
const add = (venue, key, m) => {
  if (!m.skel || !Number.isFinite(m.end)) return;
  const k = `${key}|${m.skel}`;
  if (!groups[venue].has(k)) groups[venue].set(k, []);
  groups[venue].get(k).push(m);
};

for await (const line of lines(join(dir, "kalshi.jsonl"))) {
  if (!line) continue;
  const e = JSON.parse(line);
  for (const m of e.markets ?? []) {
    if (m.status !== "active" || m.market_type !== "binary" || m.mve_collection_ticker) continue;
    const text = `${m.title ?? e.title} ${m.yes_sub_title ?? ""}`;
    add("kalshi", e.series_ticker, { id: m.ticker, text, skel: skeleton(text), end: Date.parse(m.close_time), bid: num(m.yes_bid_dollars), ask: num(m.yes_ask_dollars),
      bidSize: num(m.yes_bid_size_fp), askSize: num(m.yes_ask_size_fp), fee: kFee });
  }
}
for await (const line of lines(join(dir, "pmus.jsonl"))) {
  if (!line) continue;
  const e = JSON.parse(line);
  for (const m of e.markets ?? []) {
    if (!m.active || m.closed || m.status !== "MARKET_STATUS_OPEN") continue;
    const text = `${m.question ?? ""} ${m.title ?? ""}`;
    add("pmus", e.slug, { id: m.slug, text, skel: skeleton(text), end: Date.parse(m.endDate), bid: num(m.bestBidQuote?.value), ask: num(m.bestAskQuote?.value), fee: pmusFee });
  }
}
for await (const line of lines(join(dir, "pm.jsonl"))) {
  if (!line) continue;
  const e = JSON.parse(line);
  for (const m of e.markets ?? []) {
    if (!m.active || m.closed || m.acceptingOrders === false || !m.enableOrderBook) continue;
    const fs = m.feesEnabled && m.feeSchedule?.rate > 0 ? m.feeSchedule : null;
    add("pm", e.slug, { id: m.slug, text: m.question, skel: skeleton(m.question), end: Date.parse(m.endDate), bid: num(m.bestBid), ask: num(m.bestAsk),
      token: m.clobTokenIds ? JSON.parse(m.clobTokenIds)[0] : undefined, feesEnabled: !!fs, feeSchedule: fs, fee: fs ? (p) => fs.rate * Math.pow(p * (1 - p), fs.exponent ?? 1) : () => 0 });
  }
}

const out = [];
const summary = {};
for (const venue of ["kalshi", "pmus", "pm"]) {
  let ladders = 0, pairs = 0;
  for (const ms of groups[venue].values()) {
    const byEnd = [...new Map(ms.map((m) => [m.end, m])).values()].sort((a, b) => a.end - b.end);
    if (byEnd.length < 2 || byEnd.length !== ms.length) continue; // two markets with one deadline: not a clean ladder
    ladders++;
    for (let i = 0; i < byEnd.length; i++)
      for (let j = i + 1; j < byEnd.length; j++) {
        const early = byEnd[i], late = byEnd[j];
        if (late.end - early.end < 86_400_000) continue;
        pairs++;
        if (!ok(early.bid) || !ok(late.ask)) continue;
        const edge = early.bid - late.ask - late.fee(late.ask) - early.fee(1 - early.bid);
        if (edge > minEdge)
          out.push({ venue, edge: +edge.toFixed(4), early: early.id, late: late.id, earlyEnd: new Date(early.end).toISOString().slice(0, 10), lateEnd: new Date(late.end).toISOString().slice(0, 10),
            earlyBid: early.bid, lateAsk: late.ask, earlyBidSize: early.bidSize, lateAskSize: late.askSize, earlyText: early.text, lateText: late.text,
            earlyToken: early.token, lateToken: late.token, feesEnabled: late.feesEnabled, feeSchedule: late.feeSchedule });
      }
  }
  summary[venue] = { ladders, pairs, hits: out.filter((h) => h.venue === venue).length };
}
out.sort((a, b) => b.edge - a.edge);
console.log(JSON.stringify(summary));
for (const h of out.slice(0, Number(arg("top", "40"))))
  console.log(`${h.venue.padEnd(6)} edge ${h.edge.toFixed(4)} | NO ${h.early} (by ${h.earlyEnd}) bid ${h.earlyBid}${Number.isFinite(h.earlyBidSize) ? " x" + h.earlyBidSize : ""} | YES ${h.late} (by ${h.lateEnd}) ask ${h.lateAsk}${Number.isFinite(h.lateAskSize) ? " x" + h.lateAskSize : ""} | ${String(h.earlyText).slice(0, 80)}`);
if (arg("out", "")) writeFileSync(arg("out", ""), JSON.stringify(out, null, 1));
