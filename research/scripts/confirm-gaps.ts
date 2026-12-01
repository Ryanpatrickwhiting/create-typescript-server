/**
 * Trade-confirmed cross-venue edges.
 * For every Polymarket taker trade on a matched Fed bucket, infer which side of the YES book it proves existed
 * (taker SELL YES / BUY NO ⇒ a YES bid at that price; taker BUY YES / SELL NO ⇒ a YES ask), then compare it with the
 * Kalshi top of book at the same moment (as-of the last 1-minute candle ending at or before the trade AND the candle
 * ending right after it — the edge must hold under both, so a Kalshi quote change inside the minute can't create it).
 * An edge counts only if it clears both venues' taker fees. Size is capped at the Polymarket trade size: this is a
 * lower bound on what was takeable at that instant, and somebody else did take it.
 *
 *   npx tsx scripts/confirm-gaps.ts [--days 60] [--fetch]
 */
import { getDb, loadBars } from "../src/lib/db.js";
import { PAIRS } from "../src/pairs/catalog.js";
import { getTrades, GAMMA_BASE, parseMarket } from "../src/venues/polymarket.js";
import { fetchJson } from "../src/lib/http.js";
import { writeFileSync } from "node:fs";

const days = Number(process.argv[process.argv.indexOf("--days") + 1] || 60);
const doFetch = process.argv.includes("--fetch");
// --strict: require a Kalshi candle ending within 60s AFTER the trade (i.e. Kalshi printed in that very minute),
// so the as-of quote can never be a stale forward-fill.
const strict = process.argv.includes("--strict");
const EVENT = process.argv.includes("--event") ? process.argv[process.argv.indexOf("--event") + 1] : "KXFEDDECISION-26DEC";
const since = Date.now() - days * 86_400_000;
const db = getDb();
const kFee = (p: number) => 0.07 * p * (1 - p); // per contract, before cent rounding (large orders: rounding negligible)
const pFee = (p: number) => 0.01 * p * (1 - p); // economics markets since 2026-11-20 (conservative for earlier dates)

const pairs = PAIRS.filter((p) => p.a.marketId.startsWith(EVENT) && p.b.venue === "polymarket");
const lines: string[] = [];
const out = (s = "") => (lines.push(s), console.log(s));
out(`# Trade-confirmed Kalshi ↔ Polymarket edges, ${EVENT} buckets (last ${days} days)`);
out();
out(`Generated ${new Date().toISOString()}. Fees: Kalshi taker 0.07·p(1−p), Polymarket taker 0.01·p(1−p) per contract.`);
out();
out(`Mode: ${strict ? "STRICT (Kalshi candle must exist in the trade's minute)" : "as-of (Kalshi quote forward-filled)"}. "Ann. return" = net edge ÷ capital (both legs' premium + fees) × 365 ÷ days to settlement, i.e. holding to settlement with no early exit; contract-weighted.`);
out();
out(`| bucket | Poly trades | trades with net edge > 0 | contracts | $ net edge (sum) | max edge (¢) | median edge when > 0 (¢) | days with any | median ann. return | share of edge contracts ≥ 10% ann. |`);
out(`|---|---|---|---|---|---|---|---|---|---|`);

for (const p of pairs) {
  const rows = await fetchJson<Record<string, unknown>[]>(`${GAMMA_BASE}/markets?clob_token_ids=${p.b.marketId}`);
  const m = parseMarket(rows[0]);
  if (doFetch) {
    const tr = await getTrades(m.conditionId!, since);
    const ins = db.prepare(`INSERT OR IGNORE INTO trades (venue, tx, token_id, ts, outcome, side, price, size) VALUES ('polymarket',?,?,?,?,?,?,?)`);
    db.exec("BEGIN");
    for (const t of tr) ins.run(t.txHash, t.tokenId, t.ts, t.outcome, t.side, t.price, t.size);
    db.exec("COMMIT");
    console.error(`${p.a.marketId}: fetched ${tr.length} trades back to ${tr.at(-1) ? new Date(tr.at(-1)!.ts).toISOString() : "—"}`);
  }
  const yes = m.yesTokenId!;
  const no = m.noTokenId!;
  const trades = db
    .prepare(`SELECT ts, token_id, side, price, size FROM trades WHERE venue='polymarket' AND token_id IN (?, ?) AND ts >= ? ORDER BY ts`)
    .all(yes, no, since) as { ts: number; token_id: string; side: string; price: number; size: number }[];
  const kb = loadBars(`kalshi:${p.a.marketId}`, 60, since - 86_400_000).filter((b) => b.bidClose !== undefined && b.askClose !== undefined);
  let j = 0;
  let hits = 0;
  let contracts = 0;
  let dollars = 0;
  let maxEdge = 0;
  const edges: number[] = [];
  const ann: { r: number; w: number }[] = [];
  const hitDays = new Set<string>();
  for (const t of trades) {
    while (j + 1 < kb.length && kb[j + 1].ts <= t.ts) j++;
    const before = kb[j];
    const after = kb[j + 1];
    if (!before || before.ts > t.ts) continue;
    // YES-equivalent price and which side of the YES book the trade proves
    const isYes = t.token_id === yes;
    const yesPx = isYes ? t.price : 1 - t.price;
    const provesBid = (isYes && t.side === "SELL") || (!isYes && t.side === "BUY");
    const hasAfter = after && after.ts - t.ts <= 60_000;
    if (strict && !hasAfter) continue;
    const quotes = [before, ...(hasAfter ? [after] : [])];
    let edge = Infinity;
    for (const q of quotes) {
      const e = provesBid
        ? yesPx - q.askClose! - kFee(q.askClose!) - pFee(yesPx) // buy Kalshi YES at ask, sell YES to the Poly bid
        : q.bidClose! - yesPx - kFee(1 - q.bidClose!) - pFee(yesPx); // buy Poly YES at the ask, sell Kalshi YES at bid
      edge = Math.min(edge, e);
    }
    if (edge > 0 && Number.isFinite(edge)) {
      hits++;
      contracts += t.size;
      dollars += edge * t.size;
      maxEdge = Math.max(maxEdge, edge);
      edges.push(edge);
      const capital = 1 - edge; // premium on both legs + fees = $1 payout − net edge
      const daysLeft = (p.settlesAt - t.ts) / 86_400_000;
      ann.push({ r: (edge / capital) * (365 / daysLeft), w: t.size });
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
}
out();
out(`Caveats: Kalshi quotes are 1-minute candle closes (edge must hold at both neighbouring closes); Kalshi displayed size at the ask is not known historically, so "contracts" is capped only by the Polymarket print. Every edge here was taken by someone — it shows the dislocation was real and takeable, not that it would be available to a new entrant at that size.`);
writeFileSync(new URL(`../reports/trade-confirmed-edges-${EVENT}${strict ? "-strict" : ""}.md`, import.meta.url), lines.join("\n") + "\n");
