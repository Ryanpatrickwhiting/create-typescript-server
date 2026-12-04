// Pre-sample check of the first early extreme price in each market. No order-book sizes.
// From research/: node --import tsx scripts/ideas-codex/maker-history.mts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import jStat from "jstat";
import { feeSchedule, writeOutput } from "./maker.mjs";

const archive = process.env.IDEAS_CANDLES ?? "C:/Users/Ryanp/Projects/create-typescript-server/research/data/kalshi-15m";
const cutoff = Date.parse("2026-12-01T22:00:00Z") / 1000;
const size = 1000; // Quote-size sensitivity only; the candle archive contains no depth.
type Candle = [endSeconds: number, bid: number, ask: number];
type Row = {ticker: string; open: number; close: number; result: string; candles: Candle[]};
type Entry = {price: number; fee: number; win: boolean; day: string; close: number};

function usable(c: Candle | undefined): c is Candle {
  return !!c && c[1] > 0 && c[2] < 1 && c[1] < c[2];
}
function summarize(entries: Entry[]) {
  const days = new Map<string, {markets: number; pnl: number}>();
  let wins = 0, premium = 0, fee = 0, sumPnl = 0, atLeast20 = 0, lostAtLeast20 = 0, bothOneDay = 0;
  for (const e of entries) {
    const pnl = size * (Number(e.win) - e.price) - e.fee;
    wins += Number(e.win);
    premium += e.price * size;
    fee += e.fee;
    sumPnl += pnl;
    if (pnl >= 20 - 1e-9) {
      atLeast20++;
      if (365 * pnl >= .15 * (size * e.price + e.fee)) bothOneDay++;
    }
    if (pnl <= -20 + 1e-9) lostAtLeast20++;
    const d = days.get(e.day) ?? {markets: 0, pnl: 0};
    d.markets++;
    d.pnl += pnl;
    days.set(e.day, d);
  }
  const n = entries.length, k = days.size, rate = wins / n, z = 1.96;
  const avg = sumPnl / n;
  const scoreVariance = [...days.values()].reduce((s,d) => s + (d.pnl - avg * d.markets) ** 2, 0);
  const se = Math.sqrt(k / (k - 1) * scoreVariance) / n;
  const margin = k > 1 && se > 1e-12 ? jStat.studentt.inv(.975, k - 1) * se : NaN;
  const center = rate + z*z/(2*n), offset = z*Math.sqrt(rate*(1-rate)/n + z*z/(4*n*n)), divisor = 1 + z*z/n;
  return {
    markets: n, days: k, winningMarkets: wins, losingMarkets: n - wins,
    positiveDays: [...days.values()].filter(d => d.pnl > 0).length, winRate: rate,
    marketWilson95: [(center - offset)/divisor, (center + offset)/divisor],
    meanPremium: premium / (n * size), meanFeePerContract: fee / (n * size),
    breakEven: (premium + fee) / (n * size), netCentsPerContract: 100 * avg / size,
    meanDollarsIf1000: avg, dayCluster95DollarsIf1000: [avg - margin, avg + margin],
    atLeast20, lostAtLeast20, bothIfFundsTiedOneDay: bothOneDay,
    annualizedPctIfFundsTiedOneDay: 36500 * sumPnl / (premium + fee),
    earliestClose: n ? new Date(entries[0].close * 1000).toISOString() : null,
    latestClose: n ? new Date(entries[n - 1].close * 1000).toISOString() : null,
  };
}

function run(series: string) {
  const {fees} = feeSchedule(series);
  const rows = new Map<string, Row>();
  for (const line of readFileSync(join(archive, series + ".jsonl"), "utf8").split(/\r?\n/)) {
    if (!line) continue;
    const r: Row = JSON.parse(line);
    if (r.close >= cutoff) continue;
    if (r.close - r.open !== 900 || !["yes", "no"].includes(r.result)) throw new Error("Unexpected " + r.ticker);
    if (rows.has(r.ticker)) throw new Error("Duplicate historical market " + r.ticker);
    rows.set(r.ticker, r);
  }
  const sorted = [...rows.values()].sort((a,b) => a.close - b.close);
  const posted: Entry[] = [], nextAsk: Entry[] = [], movedThrough: Entry[] = [], throughNextAsk: Entry[] = [];
  let noSignal = 0, unavailableNext = 0, completePreSignal = 0;
  for (const r of sorted) {
    const byEnd = new Map(r.candles.map(c => [c[0], c]));
    let chosen = false, complete = true;
    for (let minute = 1; minute <= 9; minute++) {
      const end = r.open + minute * 60;
      const quote = byEnd.get(end);
      if (!usable(quote)) { complete = false; continue; }
      const yes = quote[1] >= .80;
      if (!yes && quote[2] >= .20) continue;
      chosen = true;
      if (complete) completePreSignal++;
      const bid = yes ? quote[1] : 1 - quote[2];
      const e = {price: bid, fee: fees.fee(bid, size, "maker"), win: yes === (r.result === "yes"),
        day: new Date(r.open * 1000).toISOString().slice(0, 10), close: r.close};
      posted.push(e);
      const next = byEnd.get(end + 60);
      if (usable(next)) {
        // Keep the original side even if the other outcome is favored a minute later.
        const ask = yes ? next[2] : 1 - next[1];
        const taker = {...e, price: ask, fee: fees.fee(ask, size, "taker")};
        nextAsk.push(taker);
        if (ask < bid - 1e-10) {
          movedThrough.push(e);
          throughNextAsk.push(taker);
        }
      } else unavailableNext++;
      break; // Exactly one first signal per market, even when its next quote is missing.
    }
    if (!chosen) noSignal++;
  }
  return {
    series, archiveMarketsBeforeCutoff: sorted.length, closeBeforeUTC: new Date(cutoff * 1000).toISOString(),
    firstMarketOpen: new Date(sorted[0].open * 1000).toISOString(), lastMarketClose: new Date(sorted.at(-1)!.close * 1000).toISOString(),
    noSignal, signalsWithoutNextQuote: unavailableNext, signalsWithAllPriorMinutesUsable: completePreSignal,
    firstFavoriteAtIndicativeBid: summarize(posted), nextMinuteTakerOnOriginalSide: summarize(nextAsk),
    originalBidIfNextAskBelowIt: summarize(movedThrough), nextMinuteTakerIfAskBelowOriginalBid: summarize(throughNextAsk),
  };
}
writeOutput("maker-history-output.json", false, ["KXBTC15M", "KXETH15M"].map(run));
