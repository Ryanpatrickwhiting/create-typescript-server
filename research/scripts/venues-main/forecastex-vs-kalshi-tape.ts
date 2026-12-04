/**
 * Independent re-check of a lead from reports/venues-gemini.md: ForecastEx's "lowest price of Bitcoin in 2026"
 * contracts (YXLBT) printing below Kalshi's (KXBTCMINY) for the same threshold. Read-only: ForecastEx's public trade
 * file and Kalshi's public trade tape.
 *
 *   npx tsx scripts/venues-main/forecastex-vs-kalshi-tape.ts <forecastex-pairs.csv> [--windows 2,10,60]
 *
 * The agent matched each ForecastEx print with Kalshi trades up to 60 seconds either side. On a day when Bitcoin fell
 * through $50,000 that is far too loose, so this version asks the strict question at several window widths:
 * a ForecastEx YES print at price f at time T counts as crossed only if EVERY Kalshi trade within the window would
 * still have let a holder sell YES on Kalshi above f after both fees. Kalshi's bid is taken from its trades: a trade
 * whose taker sold YES happened at the bid; a trade whose taker bought YES happened at the ask, so the bid was at
 * least one tick lower (the tick is 1 cent on this series). Prints with no Kalshi trade in the window are not counted.
 * The other direction (ForecastEx NO cheaper than Kalshi's NO) is scored the same way.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { KALSHI_BASE, getEventMarkets } from "../../src/venues/kalshi.js";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { windows: { type: "string", default: "2,10,60" }, event: { type: "string", default: "KXBTCMINY-27JAN01" }, product: { type: "string", default: "YXLBT_123126" } } });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const windows = values.windows.split(",").map(Number);
const FX_FEE = 0.01;
const kFee = (p: number) => 0.07 * p * (1 - p);

interface Fx { t: number; qty: number; yes: number; no: number }
const fx = new Map<number, Fx[]>();
for (const line of readFileSync(positionals[0], "utf8").split("\n").slice(1)) {
  const [, contract, , qty, yes, no, time] = line.split(",");
  if (!contract?.startsWith(values.product + "_")) continue;
  const thr = Number(contract.split("_").at(-1));
  // Timestamps carry nanoseconds; Date.parse wants at most milliseconds.
  const t = Date.parse(time.replace(/(\.\d{3})\d+/, "$1"));
  (fx.get(thr) ?? fx.set(thr, []).get(thr)!).push({ t, qty: Number(qty), yes: Number(yes), no: Number(no) });
}

const markets = await getEventMarkets(values.event);
console.log(`Kalshi ${values.event}: ${markets.length} markets. Rule of the first: ${markets[0]?.rulesPrimary}\n  ${markets[0]?.rulesSecondary.slice(0, 700)}`);
for (const [thr, prints] of [...fx.entries()].sort((a, b) => a[0] - b[0])) {
  const m = markets.find((x) => Math.abs(Number(x.raw.floor_strike ?? x.raw.cap_strike ?? x.ticker.split("-").at(-1)) - thr) < 0.5 || Number(x.ticker.split("-").at(-1)) === thr);
  if (!m) {
    console.log(`\n${values.product}_${thr}: ${prints.length} ForecastEx prints; no Kalshi market with that threshold`);
    continue;
  }
  const from = Math.min(...prints.map((p) => p.t)) - 120_000;
  const to = Math.max(...prints.map((p) => p.t)) + 120_000;
  const trades: { t: number; p: number; n: number; taker: string }[] = [];
  let cursor = "";
  do {
    await pause(500);
    const r = await fetch(`${KALSHI_BASE}/markets/trades?ticker=${encodeURIComponent(m.ticker)}&limit=1000&min_ts=${Math.floor(from / 1000)}&max_ts=${Math.ceil(to / 1000)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers: { "User-Agent": "research-readonly/1.0" } });
    if (r.status === 429) {
      await pause(6000);
      continue;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { trades: { created_time: string; yes_price_dollars: string; count_fp: string; taker_side: string }[]; cursor?: string };
    for (const t of j.trades ?? []) trades.push({ t: Date.parse(t.created_time), p: Number(t.yes_price_dollars), n: Number(t.count_fp), taker: t.taker_side });
    cursor = j.trades?.length ? (j.cursor ?? "") : "";
  } while (cursor);
  trades.sort((a, b) => a.t - b.t);
  const fxQty = prints.reduce((s, p) => s + p.qty, 0);
  console.log(`\n${values.product}_${thr} vs ${m.ticker} (${m.status}, result "${m.result}"): ForecastEx ${prints.length} prints / ${fxQty} contracts, ${new Date(from + 120_000).toISOString()} .. ${new Date(to - 120_000).toISOString()}; Kalshi ${trades.length} trades / ${Math.round(trades.reduce((s, t) => s + t.n, 0))} contracts`);
  for (const w of windows) {
    let matched = 0;
    let yesCross = 0;
    let noCross = 0;
    let yesNet = 0;
    let noNet = 0;
    let yesQty = 0;
    let noQty = 0;
    const gaps: number[] = [];
    for (const p of prints) {
      const near = trades.filter((t) => Math.abs(t.t - p.t) <= w * 1000);
      if (!near.length) continue;
      matched++;
      // Kalshi bid no higher than, and ask no lower than, these across the window.
      const bid = Math.min(...near.map((t) => (t.taker === "no" ? t.p : t.p - 0.01)));
      const ask = Math.max(...near.map((t) => (t.taker === "yes" ? t.p : t.p + 0.01)));
      gaps.push((bid + ask) / 2 - p.yes);
      const sellYes = bid - p.yes - FX_FEE - kFee(bid); // bought YES on ForecastEx, sold YES (bought NO) on Kalshi
      const buyYes = p.yes - ask - FX_FEE - kFee(ask); // bought NO on ForecastEx at 1 − yes, bought YES on Kalshi
      if (sellYes > 0) {
        yesCross++;
        yesNet += sellYes * p.qty;
        yesQty += p.qty;
      }
      if (buyYes > 0) {
        noCross++;
        noNet += buyYes * p.qty;
        noQty += p.qty;
      }
    }
    gaps.sort((a, b) => a - b);
    const med = gaps.length ? gaps[gaps.length >> 1] : NaN;
    console.log(
      `  within ${String(w).padStart(2)} s: ${matched} prints had a Kalshi trade nearby; Kalshi mid − ForecastEx median ${(med * 100).toFixed(1)}c;` +
        ` ForecastEx YES cheaper after fees: ${yesCross} prints, ${yesQty} contracts, $${yesNet.toFixed(2)}; ForecastEx NO cheaper: ${noCross} prints, ${noQty} contracts, $${noNet.toFixed(2)}`,
    );
  }
}
