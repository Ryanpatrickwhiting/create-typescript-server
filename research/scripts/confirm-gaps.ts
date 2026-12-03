/**
 * Trade-confirmed cross-venue edges.
 * For every Polymarket taker trade on a matched bucket, infer which side of the YES book it proves existed
 * (taker SELL YES / BUY NO ⇒ a YES bid at that price; taker BUY YES / SELL NO ⇒ a YES ask), then compare it with the
 * Kalshi top of book around the same moment: the close of the last 1-minute candle ending at or before the trade AND
 * the close of the candle ending right after it. The edge must hold under both. That removes a one-way Kalshi quote
 * change inside the minute, but not a move that reverses within the minute: only candle closes are stored.
 * An edge counts only if it clears both venues' taker fees AT THE TIME OF THE TRADE (Polymarket's coefficients changed
 * on 2026-11-20 23:59 UTC; see polymarketTakerRateAt). "Contracts" is the Polymarket print's size. Kalshi's displayed
 * size at the quote is not known historically and several prints can fall on the same Kalshi quote, so the contract
 * and dollar columns are an UPPER bound on what the Kalshi side could have absorbed.
 *
 *   npx tsx scripts/confirm-gaps.ts [--event KXFEDDECISION-26DEC] [--days 60] [--strict] [--max-stale-min 5] [--fetch]
 *
 * Trades at or after the pair's settlement time are ignored (Kalshi has stopped quoting by then). In the default
 * mode a Kalshi quote older than --max-stale-min is not used; --strict requires a candle close within 60 s on each
 * side of the trade (or exactly at it).
 */
import { getDb, loadBars } from "../src/lib/db.js";
import { PAIRS } from "../src/pairs/catalog.js";
import { getTrades, GAMMA_BASE, parseMarket } from "../src/venues/polymarket.js";
import * as kalshi from "../src/venues/kalshi.js";
import { kalshiRawFee, polymarketTakerRateAt, POLYMARKET_FEE_CHANGE_TS } from "../src/venues/fees.js";
import { fetchJson } from "../src/lib/http.js";
import { writeFileSync } from "node:fs";

const has = (f: string) => process.argv.includes(`--${f}`);
const arg = (f: string, d: string) => {
  const i = process.argv.indexOf(`--${f}`);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : d;
};
const days = Number(arg("days", "60"));
const maxStaleMin = Number(arg("max-stale-min", "5"));
if (!(days > 0) || !(maxStaleMin > 0)) throw new Error("--days and --max-stale-min must be positive numbers");
const doFetch = has("fetch");
const strict = has("strict");
const EVENT = arg("event", "KXFEDDECISION-26DEC");
const since = Date.now() - days * 86_400_000;
const db = getDb();

const all = PAIRS.filter((p) => p.a.marketId.startsWith(EVENT) && p.b.venue === "polymarket");
const pairs = all.filter((p) => p.resolution !== "materially_different");
const lines: string[] = [];
const out = (s = "") => (lines.push(s), console.log(s));
out(`# Trade-confirmed Kalshi ↔ Polymarket edges, ${EVENT} buckets (last ${days} days)`);
out();
out(`Generated ${new Date().toISOString()}. Fees are those in force at each trade: Kalshi taker multiplier × 0.07·p(1−p) per contract (before per-order cent rounding); Polymarket taker rate·p(1−p), with the category rate that applied before ${new Date(POLYMARKET_FEE_CHANGE_TS).toISOString()} and the market's live rate after (rates per bucket below the table).`);
out();
out(`Mode: ${strict ? "STRICT (a Kalshi candle close within 60 s on each side of the trade)" : `as-of (last Kalshi candle close, at most ${maxStaleMin} min old, and the next close when it is within 60 s)`}. "Ann. return" = net edge ÷ capital (both legs' premium + fees) × 365 ÷ days to settlement, i.e. holding to settlement with no early exit; contract-weighted; trades within an hour of settlement are left out of the annualized columns.`);
out();
out(`| bucket | Poly trades | trades with net edge > 0 | contracts | $ net edge (sum) | max edge (¢) | median edge when > 0 (¢) | days with any | median ann. return | share of edge contracts ≥ 10% ann. |`);
out(`|---|---|---|---|---|---|---|---|---|---|`);

const notes: string[] = [];
const coverage = { first: Infinity, last: -Infinity };
const split = { beforeChange: { trades: 0, hits: 0, contracts: 0, dollars: 0 }, afterChange: { trades: 0, hits: 0, contracts: 0, dollars: 0 } };
for (const p of pairs) {
  const rows = await fetchJson<Record<string, unknown>[]>(`${GAMMA_BASE}/markets?clob_token_ids=${p.b.marketId}`);
  const m = parseMarket(rows[0]);
  const series = await kalshi.getSeries(p.a.groupId ?? (await kalshi.getMarket(p.a.marketId)).eventTicker.split("-")[0]);
  const kFee = (price: number) => kalshiRawFee(price, 1, "taker", series.feeType, series.feeMultiplier);
  const pFee = (price: number, ts: number) => polymarketTakerRateAt(m, ts) * price * (1 - price);
  if (doFetch) {
    const tr = await getTrades(m.conditionId!, since);
    const ins = db.prepare(`INSERT OR IGNORE INTO trades (venue, tx, token_id, ts, outcome, side, price, size) VALUES ('polymarket',?,?,?,?,?,?,?)`);
    db.exec("BEGIN");
    for (const t of tr) ins.run(t.txHash, t.tokenId, t.ts, t.outcome, t.side, t.price, t.size);
    db.exec("COMMIT");
    console.error(`${p.a.marketId}: fetched ${tr.length} trades back to ${tr.at(-1) ? new Date(tr.at(-1)!.ts).toISOString() : "—"}`);
  }
  // "yes" is the Polymarket token that pays when Kalshi YES pays: the NO token when exactly one leg is inverted.
  const inverted = Boolean(p.a.inverted) !== Boolean(p.b.inverted);
  const yes = inverted ? m.noTokenId! : m.yesTokenId!;
  const no = inverted ? m.yesTokenId! : m.noTokenId!;
  const trades = db
    .prepare(`SELECT ts, token_id, side, price, size FROM trades WHERE venue='polymarket' AND token_id IN (?, ?) AND ts >= ? ORDER BY ts`)
    .all(yes, no, since) as { ts: number; token_id: string; side: string; price: number; size: number }[];
  if (trades.length) {
    coverage.first = Math.min(coverage.first, trades[0].ts);
    coverage.last = Math.max(coverage.last, trades.at(-1)!.ts);
  }
  const kb = loadBars(`kalshi:${p.a.marketId}`, 60, since - 86_400_000).filter((b) => b.bidClose !== undefined && b.askClose !== undefined);
  let j = 0;
  let hits = 0;
  let contracts = 0;
  let dollars = 0;
  let maxEdge = 0;
  let skippedStale = 0;
  let skippedSettled = 0;
  let skippedUnsafe = 0;
  let noAnnualized = 0;
  const edges: number[] = [];
  const ann: { r: number; w: number }[] = [];
  const hitDays = new Set<string>();
  for (const t of trades) {
    const part = t.ts < POLYMARKET_FEE_CHANGE_TS ? split.beforeChange : split.afterChange;
    part.trades++;
    if (t.ts >= p.settlesAt) { skippedSettled++; continue; }
    while (j + 1 < kb.length && kb[j + 1].ts <= t.ts) j++;
    const before = kb[j];
    const after = kb[j + 1];
    if (!before || before.ts > t.ts) continue;
    const age = t.ts - before.ts;
    const hasAfter = after !== undefined && after.ts - t.ts <= 60_000;
    if (strict ? age > 60_000 || (!hasAfter && age > 0) : age > maxStaleMin * 60_000) { skippedStale++; continue; }
    // YES-equivalent price and which side of the YES book the trade proves
    const isYes = t.token_id === yes;
    const yesPx = isYes ? t.price : 1 - t.price;
    const provesBid = (isYes && t.side === "SELL") || (!isYes && t.side === "BUY");
    // provesBid ⇒ buy Kalshi YES and sell the Polymarket YES-equivalent (engine direction yesA_noB); else noA_yesB.
    if (p.unsafeDirections?.includes(provesBid ? "yesA_noB" : "noA_yesB")) { skippedUnsafe++; continue; }
    const quotes = [before, ...(hasAfter ? [after] : [])];
    let edge = Infinity;
    for (const q of quotes) {
      const e = provesBid
        ? yesPx - q.askClose! - kFee(q.askClose!) - pFee(yesPx, t.ts) // buy Kalshi YES at ask, sell YES to the Poly bid
        : q.bidClose! - yesPx - kFee(1 - q.bidClose!) - pFee(yesPx, t.ts); // buy Poly YES at the ask, sell Kalshi YES at bid
      edge = Math.min(edge, e);
    }
    if (edge > 0 && Number.isFinite(edge)) {
      hits++;
      contracts += t.size;
      dollars += edge * t.size;
      part.hits++;
      part.contracts += t.size;
      part.dollars += edge * t.size;
      maxEdge = Math.max(maxEdge, edge);
      edges.push(edge);
      const capital = 1 - edge; // premium on both legs + fees = $1 payout − net edge
      const daysLeft = (p.settlesAt - t.ts) / 86_400_000;
      if (daysLeft > 1 / 24) ann.push({ r: (edge / capital) * (365 / daysLeft), w: t.size });
      else noAnnualized++;
      hitDays.add(new Date(t.ts).toISOString().slice(0, 10));
    }
  }
  edges.sort((a, b) => a - b);
  ann.sort((a, b) => a.r - b.r);
  const W = ann.reduce((s, x) => s + x.w, 0);
  let acc = 0;
  let medAnn = NaN;
  for (const x of ann) { acc += x.w; if (acc >= W / 2) { medAnn = x.r; break; } }
  const share10 = W ? ann.filter((x) => x.r >= 0.1).reduce((s, x) => s + x.w, 0) / W : NaN;
  const label = p.a.marketId.split("-").pop();
  out(`| ${label} | ${trades.length} | ${hits} (${trades.length ? ((hits / trades.length) * 100).toFixed(1) : "—"}%) | ${contracts.toFixed(0)} | $${dollars.toFixed(0)} | ${(maxEdge * 100).toFixed(2)} | ${edges.length ? (edges[Math.floor(edges.length / 2)] * 100).toFixed(2) : "—"} | ${hitDays.size} | ${Number.isFinite(medAnn) ? (medAnn * 100).toFixed(1) + "%" : "—"} | ${Number.isFinite(share10) ? (share10 * 100).toFixed(1) + "%" : "—"} |`);
  const first = trades[0]?.ts;
  notes.push(`${label}: Polymarket rate ${first !== undefined && first < POLYMARKET_FEE_CHANGE_TS ? `${polymarketTakerRateAt(m, first)} before the change, ` : ""}${polymarketTakerRateAt(m, Date.now())} now (feeType ${m.feeType ?? "unknown"}); Kalshi ${series.feeType} × ${series.feeMultiplier}; ` +
    `trades skipped: ${skippedStale} without a fresh enough Kalshi quote, ${skippedSettled} at or after settlement, ${skippedUnsafe} in a direction the pair marks unsafe; ${noAnnualized} counted trades within an hour of settlement left out of the annualized columns.`);
}
out();
const fmt = (x: typeof split.beforeChange) => `${x.hits} of ${x.trades} trades, ${x.contracts.toFixed(0)} contracts, $${x.dollars.toFixed(0)}`;
out(Number.isFinite(coverage.first)
  ? `Polymarket trades stored for these buckets in the window run from ${new Date(coverage.first).toISOString()} to ${new Date(coverage.last).toISOString()}; nothing outside that range is covered.`
  : "No Polymarket trades are stored for these buckets in the window.");
out();
out(`Net edge > 0 before the Polymarket fee change: ${fmt(split.beforeChange)}. After it: ${fmt(split.afterChange)}.`);
out();
for (const n of notes) out(`- ${n}`);
if (all.length !== pairs.length) out(`- Left out (resolution materially different): ${all.filter((p) => !pairs.includes(p)).map((p) => p.id).join(", ")}.`);
out();
out(`Caveats: Kalshi quotes are 1-minute candle closes (the edge must hold at both neighbouring closes; a quote move that reverses inside the minute is not seen). Kalshi displayed size at the quote is not known historically, so "contracts" and "$ net edge" are capped only by the Polymarket prints and are an upper bound on the Kalshi side. Every edge here was taken by someone on Polymarket: it shows the dislocation was real, not that it would be available to a new entrant at that size. Polymarket rates before 2026-11-20 come from the archived fee page of 2026-11-03.`);
writeFileSync(new URL(`../reports/trade-confirmed-edges-${EVENT}${strict ? "-strict" : ""}.md`, import.meta.url), lines.join("\n") + "\n");
