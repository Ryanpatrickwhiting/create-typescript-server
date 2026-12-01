/**
 * Is "2y T-note futures lead Kalshi" tradable?
 * Signal: the 5-minute ZT=F log return ending at t (only when ZT quotes are fresh). If it is a large move
 * (|r| > k·σ, σ estimated on the PREVIOUS 5 trading days only — no look-ahead), trade the Kalshi Dec-2026 contract
 * whose price should react:
 *   ZT down (yields up, hawkish)  ⇒ buy  YES on "Hike 25bp"   / buy NO on "Fed maintains rate"
 *   ZT up   (yields down, dovish) ⇒ buy  NO  on "Hike 25bp"   / buy YES on "Fed maintains rate"
 * Entry 1 minute after the signal at the Kalshi ask of the side bought (from 1-minute candle closes), exit h minutes
 * later at that side's bid. P&L per contract = exit bid − entry ask − Kalshi taker fee on both trades.
 * Non-overlapping: after an entry, no new entry on that contract until its exit. A control is reported: the same trade
 * taken at every eligible time regardless of signal (unconditional drift + cost).
 *
 *   npx tsx src/leadlag/ztSignal.ts → reports/zt-signal.md
 */
import { writeFileSync } from "node:fs";
import { loadBars } from "../lib/db.js";
import type { Bar } from "../types.js";

const MIN = 60_000;
const kFee = (p: number) => 0.07 * p * (1 - p);

function quoteAt(bars: Bar[], t: number): { bid: number; ask: number } | null {
  // last candle with ts <= t, and it must be recent (Kalshi candles are sparse but emitted on change; allow 6h)
  let lo = 0, hi = bars.length - 1, ans = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (bars[m].ts <= t) { ans = m; lo = m + 1; } else hi = m - 1;
  }
  if (ans < 0 || t - bars[ans].ts > 6 * 3600_000) return null;
  const b = bars[ans];
  if (b.bidClose === undefined || b.askClose === undefined || b.bidClose <= 0 || b.askClose >= 1) return null;
  return { bid: b.bidClose, ask: b.askClose };
}

function main() {
  const now = Date.now();
  const from = now - 60 * 86_400_000;
  const zt = loadBars("yahoo:ZT=F", 300, from);
  const contracts = {
    "Hike 25bp": { bars: loadBars("kalshi:KXFEDDECISION-26DEC-H25", 60, from), hawkishYes: true },
    "Fed maintains": { bars: loadBars("kalshi:KXFEDDECISION-26DEC-H0", 60, from), hawkishYes: false },
  };
  // 5-minute returns only between consecutive bars exactly 5 minutes apart (fresh quotes, no session gaps)
  const sig: { ts: number; r: number }[] = [];
  for (let i = 1; i < zt.length; i++) if (zt[i].ts - zt[i - 1].ts === 5 * MIN) sig.push({ ts: zt[i].ts, r: Math.log(zt[i].close / zt[i - 1].close) });
  // trailing σ from the previous 5 days of returns
  const sd: number[] = [];
  let a = 0;
  let s1 = 0, s2 = 0, cnt = 0;
  for (let i = 0; i < sig.length; i++) {
    while (a < i && sig[a].ts < sig[i].ts - 5 * 86_400_000) { s1 -= sig[a].r; s2 -= sig[a].r ** 2; cnt--; a++; }
    sd.push(cnt > 200 ? Math.sqrt(Math.max(s2 / cnt - (s1 / cnt) ** 2, 0)) : NaN);
    s1 += sig[i].r; s2 += sig[i].r ** 2; cnt++;
  }
  const lines: string[] = [];
  const log = (s = "") => (lines.push(s), console.log(s));
  log(`# Is "ZT leads Kalshi" tradable? (Dec-2026 FOMC contracts, last 60 days)`);
  log();
  log(`Generated ${new Date(now).toISOString()}. Signal = 5-min ZT=F log return vs trailing 5-day σ (no look-ahead). Entry 1 min after the signal at Kalshi ask, exit at bid h min later, Kalshi taker fee both ways. Non-overlapping per contract. "Control" = same round trip at every eligible 5-min bar regardless of signal. Split = first vs second half of the window (by time).`);
  log();
  log(`| contract | k (σ) | h (min) | trades | mean P&L/contract (¢) | t-stat | hit rate | mean gross move in our favour (¢) | control mean P&L (¢) | 1st half mean (¢) | 2nd half mean (¢) |`);
  log(`|---|---|---|---|---|---|---|---|---|---|---|`);
  const mid = from + (now - from) / 2;
  for (const [name, c] of Object.entries(contracts)) {
    for (const k of [2, 3, 4]) {
      for (const h of [5, 15, 30, 60]) {
        const run = (pred: (i: number) => 0 | 1 | -1) => {
          const pnl: number[] = [];
          const gross: number[] = [];
          const halves: [number[], number[]] = [[], []];
          let busyUntil = 0;
          for (let i = 0; i < sig.length; i++) {
            const dir = pred(i); // +1 hawkish, −1 dovish
            if (!dir) continue;
            const tIn = sig[i].ts + MIN;
            if (tIn < busyUntil) continue;
            const qIn = quoteAt(c.bars, tIn);
            const qOut = quoteAt(c.bars, tIn + h * MIN);
            if (!qIn || !qOut) continue;
            const buyYes = (dir > 0) === c.hawkishYes;
            // buying NO at 1−bid and selling NO at 1−ask
            const entry = buyYes ? qIn.ask : 1 - qIn.bid;
            const exit = buyYes ? qOut.bid : 1 - qOut.ask;
            const p = exit - entry - kFee(entry) - kFee(exit);
            pnl.push(p);
            const midIn = (qIn.bid + qIn.ask) / 2, midOut = (qOut.bid + qOut.ask) / 2;
            gross.push(buyYes ? midOut - midIn : midIn - midOut);
            halves[tIn < mid ? 0 : 1].push(p);
            busyUntil = tIn + h * MIN;
          }
          const n = pnl.length;
          const m = n ? pnl.reduce((x, y) => x + y, 0) / n : NaN;
          const v = n > 1 ? pnl.reduce((x, y) => x + (y - m) ** 2, 0) / (n - 1) : NaN;
          const avg = (xs: number[]) => (xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : NaN);
          return { n, m, t: m / Math.sqrt(v / n), hit: n ? pnl.filter((x) => x > 0).length / n : NaN, g: avg(gross), h1: avg(halves[0]), h2: avg(halves[1]) };
        };
        const s = run((i) => (Number.isFinite(sd[i]) && Math.abs(sig[i].r) > k * sd[i] ? (sig[i].r < 0 ? 1 : -1) : 0));
        const ctl = run((i) => (Number.isFinite(sd[i]) ? (sig[i].r < 0 ? 1 : -1) : 0));
        const f = (x: number) => (Number.isFinite(x) ? (x * 100).toFixed(2) : "—");
        log(`| ${name} | ${k} | ${h} | ${s.n} | ${f(s.m)} | ${Number.isFinite(s.t) ? s.t.toFixed(2) : "—"} | ${Number.isFinite(s.hit) ? (s.hit * 100).toFixed(0) + "%" : "—"} | ${f(s.g)} | ${f(ctl.m)} | ${f(s.h1)} | ${f(s.h2)} |`);
      }
    }
  }
  log();
  log(`A tradable signal needs a mean P&L clearly > 0 with |t| ≳ 2 in both halves. The gross-move column shows whether the predicted direction is right before costs: Kalshi's 1¢ tick means the round-trip spread is ≥ 1¢, plus 2 × 0.07·p(1−p) in fees.`);
  writeFileSync(new URL("../../reports/zt-signal.md", import.meta.url), lines.join("\n") + "\n");
}

main();
