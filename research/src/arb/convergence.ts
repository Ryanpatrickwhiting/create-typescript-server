/**
 * Convergence-trade backtest for matched Kalshi ↔ Polymarket binaries, using only prices proven executable:
 *  - Kalshi: 1-minute candle bid/ask closes; a quote is used only if candles exist at both the minute close before and
 *    after the decision time and the condition holds against BOTH (no stale forward-fill, no intra-minute optimism).
 *  - Polymarket: taker trade prints. A taker SELL YES / BUY NO at p proves a YES bid ≥ p; a taker BUY YES / SELL NO
 *    proves a YES ask ≤ p. We assume we could have traded at that print's price for up to its size (a lower bound
 *    on depth, but someone else took it — this is an upper bound on what *we* would have gotten).
 *
 * Strategy (one open position per pair at a time, no overlap):
 *  ENTRY when a Polymarket print proves a price through Kalshi's quote by ≥ entry fees + θ:
 *    print proves YES bid pb > Kalshi ask ka  ⇒ buy Kalshi YES @ka, sell Poly YES @pb (= buy Poly NO @1−pb)
 *    print proves YES ask pa < Kalshi bid kb  ⇒ sell Kalshi YES @kb (= buy NO @1−kb), buy Poly YES @pa
 *  EXIT at the first later Polymarket print on the opposite side where unwinding both legs (paying fees again) locks a
 *  P&L ≥ target; otherwise HOLD to settlement (the pair pays exactly $1, no exit fees; resolution-mismatch risk ignored).
 *
 *   npx tsx src/arb/convergence.ts [--event KXFEDDECISION-26DEC] [--days 60] [--theta 0] [--max 1000]
 */
import { writeFileSync } from "node:fs";
import { getDb, loadBars } from "../lib/db.js";
import { PAIRS } from "../pairs/catalog.js";
import { GAMMA_BASE, parseMarket } from "../venues/polymarket.js";
import { fetchJson } from "../lib/http.js";
import { polymarketTakerRateAt, POLYMARKET_FEE_CHANGE_TS } from "../venues/fees.js";
import type { Bar } from "../types.js";

const argv = process.argv;
const arg = (n: string, d: string) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const EVENT = arg("event", "KXFEDDECISION-26DEC");
const DAYS = Number(arg("days", "60"));
const THETA = Number(arg("theta", "0"));
const MAX = Number(arg("max", "1000"));
const MAX_OPEN = Number(arg("maxOpen", "50"));

const kFee = (p: number) => 0.07 * p * (1 - p);
/** Polymarket taker fee per contract at price p for a trade at time ts (the coefficient changed on 2026-11-20). */
type PFee = (p: number, ts: number) => number;

interface Print { ts: number; yesPx: number; provesBid: boolean; size: number }

/** Kalshi quote usable at time t: both neighbouring minute candles must exist; returns the pessimistic side values. */
function kalshiQuote(bars: Bar[], idx: { j: number }, t: number): { bidLo: number; askHi: number } | null {
  while (idx.j + 1 < bars.length && bars[idx.j + 1].ts <= t) idx.j++;
  const a = bars[idx.j];
  const b = bars[idx.j + 1];
  if (!a || a.ts > t || !b || b.ts - t > 60_000 || t - a.ts > 60_000) return null;
  return { bidLo: Math.min(a.bidClose!, b.bidClose!), askHi: Math.max(a.askClose!, b.askClose!) };
}

interface Trade {
  entryTs: number;
  exitTs: number | null;
  longKalshi: boolean;
  size: number;
  entryEdge: number; // per contract, net of entry fees, if held to settlement
  pnl: number; // per contract realized (early exit) or entryEdge (held)
  capital: number; // per contract
  days: number;
}

function simulate(prints: Print[], bars: Bar[], settle: number, target: (entryEdge: number) => number, allowExit: boolean, maxOpen: number, pFee: PFee): Trade[] {
  // Up to `maxOpen` concurrent positions. Each print's size is a shared budget: exits consume it first (oldest
  // position first), then a new entry may use what is left. Positions still open at the end are held to settlement.
  type Open = Trade & { kPx: number; pPx: number };
  const out: Trade[] = [];
  const idx = { j: 0 };
  let open: Open[] = [];
  for (const pr of prints) {
    const q = kalshiQuote(bars, idx, pr.ts);
    if (!q) continue;
    let budget = pr.size;
    if (allowExit && open.length) {
      const keep: Open[] = [];
      for (const o of open) {
        let pnl = -Infinity;
        if (o.longKalshi && !pr.provesBid)
          pnl = q.bidLo - o.kPx + (o.pPx - pr.yesPx) - kFee(o.kPx) - pFee(o.pPx, o.entryTs) - kFee(q.bidLo) - pFee(pr.yesPx, pr.ts);
        else if (!o.longKalshi && pr.provesBid)
          pnl = o.kPx - q.askHi + (pr.yesPx - o.pPx) - kFee(o.kPx) - pFee(o.pPx, o.entryTs) - kFee(q.askHi) - pFee(pr.yesPx, pr.ts);
        if (budget > 0 && pnl >= target(o.entryEdge)) {
          const qty = Math.min(o.size, budget);
          budget -= qty;
          out.push({ ...o, size: qty, exitTs: pr.ts, pnl, days: (pr.ts - o.entryTs) / 86_400_000 });
          if (o.size - qty > 1e-9) keep.push({ ...o, size: o.size - qty });
        } else keep.push(o);
      }
      open = keep;
    }
    if (open.length >= maxOpen || budget <= 0) continue;
    const size = Math.min(budget, MAX);
    if (pr.provesBid) {
      const e = pr.yesPx - q.askHi - kFee(q.askHi) - pFee(pr.yesPx, pr.ts);
      if (e > THETA) open.push({ entryTs: pr.ts, exitTs: null, longKalshi: true, size, entryEdge: e, pnl: e, capital: 1 - e, days: (settle - pr.ts) / 86_400_000, kPx: q.askHi, pPx: pr.yesPx });
    } else {
      const e = q.bidLo - pr.yesPx - kFee(q.bidLo) - pFee(pr.yesPx, pr.ts);
      if (e > THETA) open.push({ entryTs: pr.ts, exitTs: null, longKalshi: false, size, entryEdge: e, pnl: e, capital: 1 - e, days: (settle - pr.ts) / 86_400_000, kPx: q.bidLo, pPx: pr.yesPx });
    }
  }
  out.push(...open); // held to settlement
  return out;
}

function summarize(ts: Trade[]) {
  const dollars = ts.reduce((s, t) => s + t.pnl * t.size, 0);
  const capDays = ts.reduce((s, t) => s + t.capital * t.size * Math.max(t.days, 1 / 1440), 0);
  const early = ts.filter((t) => t.exitTs !== null);
  const hold = [...early.map((t) => t.days * 24)].sort((a, b) => a - b);
  return {
    n: ts.length,
    early: early.length,
    contracts: ts.reduce((s, t) => s + t.size, 0),
    dollars,
    capDays,
    annualized: capDays > 0 ? (dollars / capDays) * 365 : NaN,
    medHoldH: hold.length ? hold[Math.floor(hold.length / 2)] : NaN,
    medEdgeC: [...ts.map((t) => t.pnl)].sort((a, b) => a - b)[Math.floor(ts.length / 2)] * 100,
  };
}

async function main() {
  const since = Date.now() - DAYS * 86_400_000;
  const db = getDb();
  const lines: string[] = [];
  const log = (s = "") => (lines.push(s), console.log(s));
  log(`# Convergence backtest — ${EVENT} (θ = ${(THETA * 100).toFixed(2)}¢, max ${MAX} contracts/entry, <= ${MAX_OPEN} concurrent positions, last ${DAYS} days)`);
  log();
  log(`Generated ${new Date().toISOString()}. Entries and exits only at prices proven by real Polymarket taker prints and Kalshi minute-candle quotes (pessimistic side of the two neighbouring closes). Up to N concurrent positions per bucket; each print's size is shared between exits and a new entry. Annualized = Σ P&L ÷ Σ (capital × days held) × 365.`);
  log();
  log(`| bucket | policy | round trips | exited early | contracts | Σ P&L | median P&L/contract (¢) | median hold (h, early exits) | annualized on capital |`);
  log(`|---|---|---|---|---|---|---|---|---|`);
  const pairs = PAIRS.filter((p) => p.a.marketId.startsWith(EVENT) && p.b.venue === "polymarket");
  const coverage = { first: Infinity, last: -Infinity };
  for (const p of pairs) {
    const rows = await fetchJson<Record<string, unknown>[]>(`${GAMMA_BASE}/markets?clob_token_ids=${p.b.marketId}`);
    const m = parseMarket(rows[0]);
    const settle = p.settlesAt;
    const pFee: PFee = (price, ts) => polymarketTakerRateAt(m, ts) * price * (1 - price);
    const raw = db
      .prepare(`SELECT ts, token_id, side, price, size FROM trades WHERE venue='polymarket' AND token_id IN (?, ?) AND ts >= ? ORDER BY ts`)
      .all(m.yesTokenId!, m.noTokenId!, since) as { ts: number; token_id: string; side: string; price: number; size: number }[];
    if (raw.length) {
      coverage.first = Math.min(coverage.first, raw[0].ts);
      coverage.last = Math.max(coverage.last, raw.at(-1)!.ts);
    }
    if (!raw.length) {
      log(`| ${p.a.marketId.split("-").pop()} | — | no Polymarket trades stored (run scripts/confirm-gaps.ts --fetch) | | | | | | |`);
      continue;
    }
    const prints: Print[] = raw.map((t) => {
      const isYes = t.token_id === m.yesTokenId;
      return { ts: t.ts, yesPx: isYes ? t.price : 1 - t.price, provesBid: (isYes && t.side === "SELL") || (!isYes && t.side === "BUY"), size: t.size };
    });
    const bars = loadBars(`kalshi:${p.a.marketId}`, 60, since - 86_400_000).filter((b) => b.bidClose !== undefined && b.askClose !== undefined && b.bidClose > 0 && b.askClose < 1);
    const label = p.a.marketId.split("-").pop();
    for (const [name, allow, tgt] of [
      ["hold to settlement", false, () => Infinity],
      ["exit when P&L ≥ entry edge", true, (e: number) => e],
      ["exit when P&L ≥ ½ entry edge", true, (e: number) => e / 2],
      ["exit when P&L ≥ 0", true, () => 0],
    ] as const) {
      const s = summarize(simulate(prints, bars, settle, tgt, allow, MAX_OPEN, pFee));
      log(`| ${label} | ${name} | ${s.n} | ${s.early} | ${s.contracts.toFixed(0)} | $${s.dollars.toFixed(0)} | ${Number.isFinite(s.medEdgeC) ? s.medEdgeC.toFixed(2) : "—"} | ${Number.isFinite(s.medHoldH) ? s.medHoldH.toFixed(1) : "—"} | ${Number.isFinite(s.annualized) ? (s.annualized * 100).toFixed(0) + "%" : "—"} |`);
    }
  }
  log();
  if (Number.isFinite(coverage.first)) log(`Polymarket trades stored for these buckets in the window run from ${new Date(coverage.first).toISOString()} to ${new Date(coverage.last).toISOString()}; nothing outside that range is covered.`);
  log();
  log(`Caveats: assumes our order would have filled at the print's price instead of the actual taker (capacity is shared with competitors); Kalshi depth at the quote is unknown historically; legging risk inside the minute is not modelled; fees are those in force at each trade (Polymarket's category rate before ${new Date(POLYMARKET_FEE_CHANGE_TS).toISOString()}, from the fee page archived 2026-11-03, and the market's live rate after; Kalshi 0.07·p(1−p) before cent rounding); capital needs funding on both venues simultaneously.`);
  writeFileSync(new URL(`../../reports/convergence-${EVENT}-open${MAX_OPEN}.md`, import.meta.url), lines.join("\n") + "\n");
}

await main();
