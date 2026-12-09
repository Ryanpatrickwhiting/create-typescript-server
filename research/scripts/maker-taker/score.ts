import { existsSync } from "node:fs";
import { join } from "node:path";
import { args, bytes, feeFile, iso, openBooks, pairs, read, root, save } from "./io.js";
import { books, kTape, nextBook, usTapes } from "./inputs.js";
import { replay, type Fill, type Market } from "./replay.js";
import { feeModels, RULES, verdict } from "../../src/makertaker/rules.js";
const { dir, first, last } = args();
const asOf = Date.now();
const db = openBooks();
const us = usTapes(dir, first, last, pairs.map(p => p.u.marketId));

interface PairStats {
  pair: string;
  scenario: "primary" | "rebate";
  strategy: "A" | "B";
  placements: number;
  ambiguousPrints: number;
  ambiguousSize: number;
  missingMs: number;
  missingIntervals: number;
  conditionMs: ReturnType<typeof distribution>;
  fills: number;
  contracts: number;
  hedges: number;
  fullyHedged: number;
  late: number;
  fees: number;
  gross: number;
  net: number;
}
const fills: Fill[] = [], coverage = [], stats: PairStats[] = [];
const excluded: {
  pair: string;
  reason: string;
}[] = [];
const allEpisodes: Record<string, number[]> = {};

export function distribution(values: number[]) {
  if (!values.length)
    return { count: 0, min: null, p25: null, median: null, p75: null, p90: null, max: null, total: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (q: number) => { const pos = (sorted.length - 1) * q, lo = Math.floor(pos); return sorted[lo] + (sorted[Math.ceil(pos)] - sorted[lo]) * (pos - lo); };
  return { count: values.length, min: sorted[0], p25: quantile(0.25), median: quantile(0.5), p75: quantile(0.75), p90: quantile(0.9), max: sorted[sorted.length - 1], total: values.reduce((a, b) => a + b, 0) };
}

function loadMarket(venue: string, id: string): Market {
  const bounded = Math.min(last, asOf);
  return { books: books(db, venue, id, first, bounded), after: nextBook(db, venue, id, last + 1, asOf),
    beyond: (lower: number) => nextBook(db, venue, id, lower, asOf) };
}

function describe(m: Market) {
  return { n: m.books.length, first: m.books[0] ? iso(m.books[0].time) : null, last: m.books.length ? iso(m.books[m.books.length - 1].time) : null,
    firstAfter: m.after ? iso(m.after.time) : null };
}
try {
  for (const p of pairs) {
    const k = loadMarket("kalshi", p.k.marketId), u = loadMarket("polymarket_us", p.u.marketId);
    if (!k.books.length || !u.books.length) {
      excluded.push({ pair: p.id, reason: "missing book" });
      continue;
    }
    const kt = kTape(dir, p.k.marketId, first, last), ut = us.get(p.u.marketId)!;
    const series = existsSync(feeFile(dir, p.k.groupId!)) ? read<{
      feeType: string;
      feeMultiplier: number;
    }>(feeFile(dir, p.k.groupId!)) : null;
    coverage.push({ pair: p.id, ticker: p.k.marketId, slug: p.u.marketId, series, resolution: p.resolution, unsafeDirections: p.unsafeDirections,
      kalshi: describe(k), polymarketUs: describe(u), kalshiTrades: kt.trades.length, excludedBlockTrades: kt.blocks, usTrades: ut.trades.length,
      missingKalshi: kt.missing, missingUS: ut.missing });
    for (const scenario of ["primary", "rebate"] as const)
      for (const strategy of ["A", "B"] as const) {
        if (strategy === "A" && !series) {
          excluded.push({ pair: p.id, reason: "A needs series fee metadata" });
          continue;
        }
        const isA = strategy === "A", fees = feeModels(strategy, scenario, series ?? { feeType: "quadratic", feeMultiplier: 1 });
        const row = { pair: p.id, scenario, strategy, placements: 0, ambiguousPrints: 0, ambiguousSize: 0, missingMs: 0, missingIntervals: 0 };
        const episodes: number[] = [];
        const result: Fill[] = [];
        for (const side of ["YES", "NO"] as const) {
          const run = replay({ pair: p.id, scenario, strategy, side, inverted: p.inverted, rest: isA ? k : u, hedge: isA ? u : k,
            trades: isA ? kt.trades : ut.trades, missing: isA ? kt.missing : ut.missing, fees, first, last });
          row.placements += run.placements;
          row.ambiguousPrints += run.ambiguousPrints;
          row.ambiguousSize += run.ambiguousSize;
          row.missingMs += run.missingMs;
          row.missingIntervals += run.missingIntervals;
          episodes.push(...run.episodes);
          result.push(...run.fills);
        }
        (allEpisodes[scenario + strategy] ??= []).push(...episodes);
        stats.push({ ...row, conditionMs: distribution(episodes), fills: result.length, contracts: result.reduce((a, f) => a + f.size, 0),
          hedges: result.filter(f => f.hedgedSize > 0).length, fullyHedged: result.filter(f => f.net !== null).length,
          late: result.filter(f => f.late === true && f.hedgedSize > 0).length, fees: result.reduce((a, f) => a + f.fees, 0),
          gross: result.reduce((a, f) => a + (f.net === null ? 0 : f.net + f.fees), 0), net: result.reduce((a, f) => a + (f.net ?? 0), 0) });
        fills.push(...result);
      }
  }
}
finally {
  db.close();
}
fills.sort((a, b) => Date.parse(a.fillTime) - Date.parse(b.fillTime) || a.pair.localeCompare(b.pair));
const summaries = Object.fromEntries((["primary", "rebate"] as const).map(scenario => {
  const subset = fills.filter(f => f.scenario === scenario);
  const strategies = Object.fromEntries((["A", "B"] as const).map(strategy => {
    const s = subset.filter(f => f.strategy === strategy), rows = stats.filter(r => r.scenario === scenario && r.strategy === strategy);
    return [strategy, { ...verdict(s), placements: rows.reduce((n, r) => n + r.placements, 0),
        hedges: s.filter(f => f.hedgedSize > 0).length, late: s.filter(f => f.late === true && f.hedgedSize > 0).length,
        conditionMs: distribution(allEpisodes[scenario + strategy] ?? []),
        fillDollars: distribution(s.flatMap(f => f.net === null ? [] : [f.net])),
        centsPerContract: distribution(s.flatMap(f => f.net === null ? [] : [100 * f.net / f.size])) }];
  }));
  return [scenario, { ...verdict(subset), strategies,
      fillDollars: distribution(subset.flatMap(f => f.net === null ? [] : [f.net])),
      centsPerContract: distribution(subset.flatMap(f => f.net === null ? [] : [100 * f.net / f.size])) }];
}));
save(join(dir, "score.json"), { rules: RULES, first: iso(first), last: iso(last), asOf: iso(asOf), coverage, excluded, stats, summaries, fills });
console.log(JSON.stringify({ first: iso(first), last: iso(last), asOf: iso(asOf), primary: summaries.primary, rebate: summaries.rebate, bytes: bytes(root) }, null, 2));
