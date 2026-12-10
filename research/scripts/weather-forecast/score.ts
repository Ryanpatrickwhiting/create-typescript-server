/** Offline Test W scorer. Run with node --import tsx scripts/weather-forecast/score.ts [data-directory]. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DOLLAR_UNITS, inDecisionWindow, MIN_POOL, netUnits, poolAtDecision, priceUnits, probabilityFromPool,
  satisfiesStrike, spread, standardizedError, tradeRule, yesSettlementUnits,
  type CalibrationRow, type Percentiles, type Probability, type Signal, type Strike,
} from "../../src/weatherforecast/rules.js";
import {
  compareForecasts, summarizeDays, type Comparison, type Settlement,
} from "../../src/weatherforecast/statistics.js";

const dir = process.argv[2] ?? "C:/Users/Ryanp/Projects/research-ideas-data/weather-forecast/test-w";
const start = "2026-09-01";
const firstScore = "2026-10-01";
const end = "2026-12-09";
const city: Record<string, string> = {
  KATL: "Atlanta", KAUS: "Austin", KBOS: "Boston", KMDW: "Chicago", KDFW: "Dallas", KDEN: "Denver",
  KHOU: "Houston", KLAS: "Las Vegas", KLAX: "Los Angeles", KSDF: "Louisville", KMIA: "Miami",
  KMSP: "Minneapolis", KMSY: "New Orleans", KNYC: "New York City", KEWR: "Newark",
  KOKC: "Oklahoma City", KPHL: "Philadelphia", KPHX: "Phoenix", KSAT: "San Antonio",
  KSAN: "San Diego", KSFO: "San Francisco", KSEA: "Seattle", KTTN: "Trenton", KDCA: "Washington, DC",
};
const stations = Object.keys(city).sort();
type Cycle = "07" | "19";
const cycles: Cycle[] = ["07", "19"];
interface CardRow {
  date: string; station: string; cycle: Cycle; status: "ok" | "missing" | "late";
  p10: number | null; p50: number | null; p90: number | null;
  run: string | null; last_modified: string | null; url: string;
}
type Card = CardRow & Percentiles;
interface Market extends Strike {
  date: string; station: string; series: string; event_ticker: string; ticker: string; result: string | null;
  settlement_value_dollars?: string | number | null;
}
interface Quote { end_ts: number; bid: number; ask: number }
interface ClimateEdition { station: string; date: string; high: number; issued: string }
interface QuoteRow { ticker: string; date: string; morning: Quote | null; midnight: Quote | null }
interface Trade extends Settlement {
  ticker: string; station: string; side: Signal["side"]; entryUnits: number; feeUnits: number;
  result: string | null; yesPayoffUnits: number;
}

function readRows<T>(name: string): T[] {
  const data = readFileSync(join(dir, name + ".jsonl"), "utf8").trim();
  return data ? data.split(/\r?\n/).map(line => JSON.parse(line) as T) : [];
}

function byUniqueKey<T>(rows: T[], key: (row: T) => string): Map<string, T> {
  const index = new Map<string, T>();
  for (const row of rows) {
    const k = key(row);
    if (index.has(k)) throw new Error(`Duplicate input key: ${k}`);
    index.set(k, row);
  }
  return index;
}
function midnight(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 1000;
}
function offsetDate(date: string, offset: number): string {
  return new Date((midnight(date) + offset * 86400) * 1000).toISOString().slice(0, 10);
}
const dates: string[] = [];
for (let date = start; date <= end; date = offsetDate(date, 1)) dates.push(date);
const scoredDates = dates.filter(date => date >= firstScore);
function decision(date: string, cycle: Cycle): number {
  return midnight(date) + (cycle === "07" ? 10 * 3600 : 0);
}
function validateCityDate(station: string, date: string, earliest: string): void {
  if (!Object.hasOwn(city, station) || date < earliest || !dates.includes(date)) {
    throw new Error(`Unexpected station or date: ${station} ${date}`);
  }
}
const cityDay = (row: { station: string; date: string }) => `${row.station}/${row.date}`;
const cardKey = (row: { station: string; date: string; cycle: Cycle }) => `${cityDay(row)}/${row.cycle}`;
const cardRows = readRows<CardRow>("cards");
const highs = byUniqueKey(readRows<ClimateEdition>("highs"), cityDay);
const earlierEditions = readRows<ClimateEdition>("highs-earlier");
const editions = [...highs.values(), ...earlierEditions];
const quotes = byUniqueKey(readRows<QuoteRow>("quotes"), row => row.ticker);
const markets = [...byUniqueKey(readRows<Market>("markets"), row => row.ticker).values()]
  .sort((a, b) => a.date.localeCompare(b.date) || a.station.localeCompare(b.station) || a.ticker.localeCompare(b.ticker));
const marketDays = new Map<string, Market[]>();
const events = new Map<string, Market[]>();
for (const row of editions) {
  validateCityDate(row.station, row.date, start);
  if (!Number.isSafeInteger(row.high) || !Number.isFinite(Date.parse(row.issued))) {
    throw new Error(`Invalid full-day CLI high or issue timestamp: ${cityDay(row)}`);
  }
}

const cards = byUniqueKey(cardRows, cardKey);
const timely = new Map<string, Card>();
const cardCounts = { "07": { ok: 0, late: 0, missing: 0 }, "19": { ok: 0, late: 0, missing: 0 } };
for (const row of cards.values()) {
  validateCityDate(row.station, row.date, start);
  if (!cycles.includes(row.cycle) || !["ok", "late", "missing"].includes(row.status)) {
    throw new Error(`Unknown card status or cycle: ${cardKey(row)}`);
  }
  cardCounts[row.cycle][row.status]++;
  if (row.status === "missing") continue;
  const expectedRun = row.cycle === "07" ? midnight(row.date) + 7 * 3600 : midnight(row.date) - 5 * 3600;
  const published = Date.parse(row.last_modified ?? "") / 1000;
  if (Date.parse(row.run ?? "") / 1000 !== expectedRun || !Number.isFinite(published) ||
      ![row.p10, row.p50, row.p90].every(Number.isSafeInteger)) {
    throw new Error(`Invalid card timestamp or percentile: ${cardKey(row)}`);
  }
  if ((published < decision(row.date, row.cycle)) !== (row.status === "ok")) {
    throw new Error(`Card status disagrees with object publication time: ${cardKey(row)}`);
  }
  if (row.status === "ok") timely.set(cardKey(row), row as Card);
}
if (cards.size !== stations.length * dates.length * 2) throw new Error("Missing card coverage records");
for (const m of markets) {
  validateCityDate(m.station, m.date, firstScore);
  satisfiesStrike(0, m); // Detect unsupported strike types even on an unpriced market.
  const quoted = quotes.get(m.ticker);
  if (!quoted || quoted.date !== m.date) throw new Error(`Missing or mismatched quote record: ${m.ticker}`);
  for (const cycle of cycles) {
    const quote = cycle === "07" ? quoted.morning : quoted.midnight;
    if (quote === null) continue;
    if (!inDecisionWindow(quote.end_ts, decision(m.date, cycle))) throw new Error(`Quote outside window: ${m.ticker}`);
    priceUnits(quote.bid);
    priceUnits(quote.ask);
  }
  const day = marketDays.get(m.date) ?? [];
  day.push(m);
  marketDays.set(m.date, day);
  const key = cityDay(m);
  const event = events.get(key) ?? [];
  if (event.length && event[0].event_ticker !== m.event_ticker) throw new Error(`Multiple events: ${key}`);
  event.push(m);
  events.set(key, event);
}
if (quotes.size !== markets.length) throw new Error("Quote inventory differs from market inventory");

function compareHighs() {
  const mismatches: { date: string; station: string; high: number; winner: string }[] = [];
  const excludedCityDays: { date: string; station: string; missingHigh: boolean; yesWinners: number }[] = [];
  let comparable = 0, missingHigh = 0, nonuniqueWinner = 0;
  for (const [key, event] of events) {
    const high = highs.get(key)?.high;
    const winners = event.filter(m => m.result === "yes");
    if (high == null) missingHigh++;
    if (winners.length !== 1) nonuniqueWinner++;
    if (high == null || winners.length !== 1) {
      excludedCityDays.push({ date: event[0].date, station: event[0].station, missingHigh: high == null, yesWinners: winners.length });
      continue;
    }
    comparable++;
    if (!satisfiesStrike(high, winners[0])) {
      mismatches.push({ date: event[0].date, station: event[0].station, high, winner: winners[0].ticker });
    }
  }
  return { comparable, mismatches: mismatches.length, missingHigh, nonuniqueWinner, details: mismatches, excludedCityDays };
}

function examplesInputs(m: Market, card: Card, prob: Probability, quote: Quote, trade: Trade) {
  return {
    station: m.station, date: m.date, ticker: m.ticker, strike_type: m.strike_type,
    floor_strike: m.floor_strike, cap_strike: m.cap_strike, p10: card.p10, p50: card.p50,
    p90: card.p90, spread: spread(card), poolSize: prob.poolSize, hits: prob.hits,
    modelProbability: prob.hits / prob.poolSize, candleEnd: new Date(quote.end_ts * 1000).toISOString(),
    bid: quote.bid, ask: quote.ask, price: trade.entryUnits / DOLLAR_UNITS, fee: trade.feeUnits / DOLLAR_UNITS,
    side: trade.side, result: m.result, yesSettlementDollars: trade.yesPayoffUnits / DOLLAR_UNITS,
    netDollars: trade.netUnits / DOLLAR_UNITS,
  };
}

function scoreCycle(cycle: Cycle, thresholds: number[]) {
  const history: CalibrationRow[] = [];
  for (const edition of editions) {
    const card = timely.get(cardKey({ ...edition, cycle }));
    if (!card) continue;
    history.push({ date: edition.date, station: edition.station, issuedSeconds: Date.parse(edition.issued) / 1000,
      error: standardizedError(edition.high, card) });
  }
  let priced = 0, exact = 0, unsettled = 0, noTimelyCard = 0, smallPool = 0, crossed = 0;
  let scalarOmittedFromBinaryDiagnostics = 0;
  const poolSizes: Record<string, number> = {};
  const conflictingEditions: Record<string, number> = {};
  const comparisons: Comparison[] = [];
  const trades = new Map(thresholds.map(threshold => [threshold, [] as Trade[]]));
  const signalsWithoutPayoff = Object.fromEntries(thresholds.map(t => [t.toFixed(2), 0]));
  const exactTrades: Trade[] = [];
  const examples: ReturnType<typeof examplesInputs>[] = [];
  for (const date of scoredDates) {
    const { pool, conflictingCityDays } = poolAtDecision(history, decision(date, cycle));
    if (conflictingCityDays) conflictingEditions[date] = conflictingCityDays;
    poolSizes[date] = pool.length;
    for (const m of marketDays.get(date) ?? []) {
      const bar = quotes.get(m.ticker)!;
      const q = cycle === "07" ? bar.morning : bar.midnight;
      if (!q) continue;
      priced++;
      const atDecision = q.end_ts === decision(date, cycle);
      if (atDecision) exact++;
      if (q.bid > q.ask) crossed++;
      const payoff = yesSettlementUnits(m.result, m.settlement_value_dollars);
      if (payoff === null) unsettled++;
      const card = timely.get(cardKey({ ...m, cycle }));
      if (!card) { noTimelyCard++; continue; }
      if (pool.length < MIN_POOL) { smallPool++; continue; }
      const probability = probabilityFromPool(card, pool, m)!;
      if (m.result === "yes" || m.result === "no") {
        comparisons.push({ date, model: probability.hits / probability.poolSize, mid: (q.bid + q.ask) / 2,
          outcome: m.result === "yes" ? 1 : 0 });
      } else if (m.result === "scalar") {
        scalarOmittedFromBinaryDiagnostics++;
      }
      for (const threshold of thresholds) {
        for (const signal of tradeRule(probability, q.bid, q.ask, threshold)) {
          if (payoff === null) { signalsWithoutPayoff[threshold.toFixed(2)]++; continue; }
          const trade = { date, station: m.station, ticker: m.ticker, ...signal, result: m.result, yesPayoffUnits: payoff,
            netUnits: netUnits(signal, payoff) };
          trades.get(threshold)!.push(trade);
          if (threshold === 0.03 && atDecision) exactTrades.push(trade);
          if (threshold === 0.03 && examples.length < 10) examples.push(examplesInputs(m, card, probability, q, trade));
        }
      }
    }
  }
  return { trades, exactTrades, comparisons, poolSizes, examples, coverage: {
    priced, exact, crossed, missingCandle: markets.length - priced, unsettled, noTimelyCard, smallPool,
    comparableMarkets: comparisons.length, conflictingEditions, scalarOmittedFromBinaryDiagnostics, signalsWithoutPayoff,
  } };
}

function breakdown(trades: Trade[], labels: string[], key: (trade: Trade) => string) {
  return Object.fromEntries(labels.map(label => {
    const group = trades.filter(trade => key(trade) === label);
    const totalNetDollars = group.reduce((sum, trade) => sum + trade.netUnits, 0) / DOLLAR_UNITS;
    return [label, { trades: group.length, totalNetDollars, meanNetDollars: group.length ? totalNetDollars / group.length : null }];
  }));
}
const bands = ["under 0.15", "0.15 to 0.85", "over 0.85"];
const morning = scoreCycle("07", [0.03, 0, 0.05, 0.10]);
const evening = scoreCycle("19", [0.03]);
const primaryTrades = morning.trades.get(0.03)!;
const primary = summarizeDays(primaryTrades);
const result = {
  verdict: primary.verdict,
  primary,
  nonDeciding: {
    midnight: summarizeDays(evening.trades.get(0.03)!),
    forecasts: compareForecasts(morning.comparisons),
    bySide: breakdown(primaryTrades, ["YES", "NO"], t => t.side),
    byPrice: breakdown(primaryTrades, bands, t => t.entryUnits < 1500 ? bands[0] : t.entryUnits > 8500 ? bands[2] : bands[1]),
    byCity: breakdown(primaryTrades, Object.values(city).sort(), t => city[t.station]),
    thresholds: Object.fromEntries([0, 0.05, 0.10].map(t => [t.toFixed(2), summarizeDays(morning.trades.get(t)!)])),
    exactly10: summarizeDays(morning.exactTrades),
    settlementHigh: compareHighs(),
  },
  coverage: {
    stations: stations.length, calibrationAndScoreDates: dates.length, scoreDates: scoredDates.length,
    cards: cardCounts, highs: highs.size, missingHighs: stations.length * dates.length - highs.size,
    earlierFullDayEditions: earlierEditions.length,
    markets: markets.length, cityDaysWithMarkets: events.size, missingEventCityDays: stations.length * scoredDates.length - events.size,
    scalarMarkets: markets.filter(m => m.result === "scalar").length,
    unknownPayoffMarkets: markets.filter(m => yesSettlementUnits(m.result, m.settlement_value_dollars) === null).length,
    scalarTrades: primaryTrades.filter(t => t.result === "scalar").length,
    morning: morning.coverage, midnight: evening.coverage, poolSizes: { morning: morning.poolSizes, midnight: evening.poolSizes },
  },
  examples: morning.examples,
};
const json = JSON.stringify(result, null, 2) + "\n";
writeFileSync(join(dir, "score.json"), json);
writeFileSync(join(dir, "trades.jsonl"), primaryTrades.map(t => JSON.stringify(t)).join("\n") + (primaryTrades.length ? "\n" : ""));
process.stdout.write(json);
