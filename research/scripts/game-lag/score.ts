// Read-only: score the game-lag test by the rules in src/gamelag/rules.ts.
// Usage: node --import tsx scripts/game-lag/score.ts <data dir>
// Reads games.json, playoff-markets.json and tapes/*.json under <data dir>; writes <data dir>/score.json.
import fs from "node:fs";
import path from "node:path";
import { HORIZON_MS, SAMPLE_FIRST, SAMPLE_LAST, SECONDARY_HORIZONS_MS, score, tStat, verdict, weekOf, type Trade } from "../../src/gamelag/rules.js";

const dir = process.argv[2]!;
interface GameMarket { ticker: string; event: string; team: string | null; result: string; close: string }
const games = (JSON.parse(fs.readFileSync(path.join(dir, "games.json"), "utf8")) as { markets: GameMarket[] }).markets;
const playoff = (JSON.parse(fs.readFileSync(path.join(dir, "playoff-markets.json"), "utf8")) as { markets: { ticker: string; team: string }[] }).markets;
const suffix = (ticker: string) => ticker.slice(ticker.lastIndexOf("-") + 1);
const playoffBySuffix = new Map(playoff.map((m) => [suffix(m.ticker), m.ticker]));
const tapes = new Map<string, Trade[]>();
for (const m of playoff) {
  const file = path.join(dir, "tapes", `${m.ticker}.json`);
  if (!fs.existsSync(file)) continue;
  const j = JSON.parse(fs.readFileSync(file, "utf8")) as { trades: { ts: number; yes: number; count: number }[] };
  tapes.set(m.ticker, j.trades.map((t) => ({ ts: t.ts, yes: t.yes, count: t.count })).sort((a, b) => a.ts - b.ts));
}

// one event = one game; the close time is the earlier of its markets' close times
const byEvent = new Map<string, GameMarket[]>();
for (const g of games) byEvent.set(g.event, [...(byEvent.get(g.event) ?? []), g]);
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const counts: Record<string, number> = { games: 0, outsideSample: 0, notDecided: 0, noPlayoffMarket: 0, noTape: 0 };
const unmatched = new Set<string>();
interface Row { event: string; team: string; direction: 1 | -1; closeMs: number; week: string; outcomes: Record<string, ReturnType<typeof score>> }
const rows: Row[] = [];
for (const [event, ms] of byEvent) {
  const closeMs = Math.min(...ms.map((m) => Date.parse(m.close)));
  const date = new Date(closeMs - 5 * 3_600_000).toISOString().slice(0, 10);
  if (date < SAMPLE_FIRST || date > SAMPLE_LAST) { counts.outsideSample!++; continue; }
  const yes = ms.filter((m) => m.result === "yes"), no = ms.filter((m) => m.result === "no");
  if (ms.length !== 2 || yes.length !== 1 || no.length !== 1) { counts.notDecided!++; continue; }
  counts.games!++;
  for (const m of ms) {
    const ticker = playoffBySuffix.get(suffix(m.ticker));
    if (!ticker) { counts.noPlayoffMarket!++; unmatched.add(suffix(m.ticker)); continue; }
    const trades = tapes.get(ticker);
    if (!trades) { counts.noTape!++; continue; }
    const direction = m.result === "yes" ? 1 : -1;
    const outcomes: Row["outcomes"] = {};
    for (const h of [HORIZON_MS, ...SECONDARY_HORIZONS_MS]) outcomes[String(h)] = score(trades, closeMs, direction, h);
    rows.push({ event, team: suffix(m.ticker), direction, closeMs, week: weekOf(closeMs), outcomes });
  }
}

function summarize(h: number) {
  const kinds: Record<string, number> = {};
  const scored: { week: string; drift: number; net: number; direction: number; pre: number; entry: number; exit: number; contracts: number; event: string; team: string }[] = [];
  for (const r of rows) {
    const o = r.outcomes[String(h)]!;
    kinds[o.kind] = (kinds[o.kind] ?? 0) + 1;
    if (o.kind === "scored") scored.push({ week: r.week, drift: o.drift, net: o.net, direction: r.direction, pre: o.pre, entry: o.entry.yes, exit: o.exit.yes, contracts: o.windowContracts, event: r.event, team: r.team });
  }
  const v = verdict(scored);
  const side = (d: number) => { const xs = scored.filter((s) => s.direction === d); return { n: xs.length, meanDrift: r4(mean(xs.map((s) => s.drift))), meanNet: r4(mean(xs.map((s) => s.net))) }; };
  // the move from the last trade before the close to the exit, and how much of it was in the entry price already
  const inGame = scored.map((s) => s.direction * (s.entry - s.pre));
  const total = scored.map((s) => s.direction * (s.exit - s.pre));
  const weeks = [...new Set(scored.map((s) => s.week))].sort();
  const byWeek = weeks.map((w) => { const xs = scored.filter((s) => s.week === w); return { week: w, n: xs.length, meanDrift: r4(mean(xs.map((s) => s.drift))), meanNet: r4(mean(xs.map((s) => s.net))) }; });
  const driftT = tStat(byWeek.map((w) => w.meanDrift));
  const contracts = scored.map((s) => s.contracts).sort((a, b) => a - b);
  return {
    horizonHours: h / 3_600_000, signals: rows.length, kinds, scored: scored.length,
    meanDrift: r4(v.meanDrift), meanNet: r4(v.meanNet), tNetByWeek: r4(v.t), tDriftByWeek: r4(driftT), weeks: v.weeks,
    driftPositive: scored.filter((s) => s.drift > 1e-9).length, driftZero: scored.filter((s) => Math.abs(s.drift) <= 1e-9).length, driftNegative: scored.filter((s) => s.drift < -1e-9).length,
    winners: side(1), losers: side(-1),
    meanMoveBeforeEntry: r4(mean(inGame)), meanMoveToExit: r4(mean(total)),
    medianContractsInEntryWindow: contracts.length ? contracts[Math.floor(contracts.length / 2)] : null,
    byWeek, verdict: { result: v.result, reasons: v.reasons },
    largest: [...scored].sort((a, b) => Math.abs(b.drift) - Math.abs(a.drift)).slice(0, 12).map((s) => ({ event: s.event, team: s.team, direction: s.direction, pre: s.pre, entry: s.entry, exit: s.exit, drift: r4(s.drift) })),
  };
}
const result = {
  scored: new Date().toISOString(), sample: { first: SAMPLE_FIRST, last: SAMPLE_LAST }, counts, unmatchedTeamCodes: [...unmatched],
  playoffMarkets: playoff.length, tapes: tapes.size, primary: summarize(HORIZON_MS), secondary: SECONDARY_HORIZONS_MS.map((h) => summarize(h)),
};
fs.writeFileSync(path.join(dir, "score.json"), JSON.stringify(result, null, 1));
console.log("counts", JSON.stringify(counts), "| unmatched team codes", JSON.stringify(result.unmatchedTeamCodes), "| tapes", tapes.size, "of", playoff.length);
for (const s of [result.primary, ...result.secondary]) {
  const { byWeek, largest, ...rest } = s;
  console.log(`\n== horizon ${s.horizonHours} h ==`);
  console.log(JSON.stringify(rest));
  if (s === result.primary) { for (const w of byWeek) console.log("  ", JSON.stringify(w)); for (const l of largest) console.log("  largest", JSON.stringify(l)); }
}
