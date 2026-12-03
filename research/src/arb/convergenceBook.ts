/** Replay depth from an immutable RESEARCH_DB copy. From research/:
 * node --import tsx src/arb/convergenceBook.ts [--pairs regex] [--fill same|next] [--max-open 1]
 * [--theta 0] [--max 1000] [--skew 5000]. --matrix runs both fill timings at caps 1 and 5.
 * Writes JSON to stdout. Only the scanner's public fee metadata lookup uses the network.
 */
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ALL_PAIRS } from "../pairs/all.js";
import type { BinaryBook, ContractPair, ContractRef, FeeModel, Level } from "../types.js";
import { orderFee } from "../venues/fees.js";
import { evaluateDirection, findArb, round6, type ArbFill, type Direction } from "./engine.js";
import { feeModelFor, polymarketUsScenario } from "./scan.js";

const DAY = 86_400_000;
const EPS = 1e-9;
export interface MatchedBooks { a: BinaryBook; b: BinaryBook; ts: number }
export interface Strategy { fill: "same" | "next"; maxOpen: number; target: "hold" | 1 | 0.5 | 0 }
export interface EntryOptions { theta: number; maxContracts: number; maxSkewMs: number }
type Side = ArbFill["legA"]["side"];
type Ladder = "yesBids" | "yesAsks";

/** Ordered input, one nearest B per A as in scanDb, including its later-B tie break. */
export function matchBooks(aBooks: readonly BinaryBook[], bBooks: readonly BinaryBook[], skew: number): MatchedBooks[] {
  const matches: MatchedBooks[] = [];
  let j = 0;
  for (const a of aBooks) {
    while (j + 1 < bBooks.length && Math.abs(bBooks[j + 1].ts - a.ts) <= Math.abs(bBooks[j].ts - a.ts)) j++;
    const b = bBooks[j];
    if (b && Math.abs(a.ts - b.ts) <= skew) matches.push({ a, b, ts: Math.max(a.ts, b.ts) });
  }
  return matches;
}

export function coverage(books: readonly MatchedBooks[]) {
  let gaps = 0;
  for (let i = 1; i < books.length; i++) if (books[i].ts - books[i - 1].ts > 300_000) gaps++;
  return { first: books[0]?.ts ?? null, last: books.at(-1)?.ts ?? null, matched: books.length, gaps };
}

function sale(book: BinaryBook, side: Side, contracts: number, fee: FeeModel) {
  const levels = side === "YES" ? book.yesBids : book.yesAsks;
  let left = contracts;
  let proceeds = 0;
  const fills: Level[] = [];
  for (const level of levels) {
    if (level.size <= 0) continue;
    const price = side === "YES" ? level.price : round6(1 - level.price);
    const size = Math.min(left, level.size);
    proceeds += price * size;
    fills.push({ price, size });
    left -= size;
    if (left <= EPS) return { proceeds, fees: orderFee(fee, fills) };
  }
  return null;
}

export function quoteExit(entry: ArbFill, a: BinaryBook, b: BinaryBook, feeA: FeeModel, feeB: FeeModel) {
  const legA = sale(a, entry.legA.side, entry.contracts, feeA);
  if (!legA) return null;
  const legB = sale(b, entry.legB.side, entry.contracts, feeB);
  if (!legB) return null;
  const proceeds = legA.proceeds + legB.proceeds;
  const fees = legA.fees + legB.fees;
  return { proceeds, fees, pnl: proceeds - fees - entry.cost - entry.fees };
}

/** Commit a successful order against the best-first native YES ladder. The input stays reusable by other policies. */
function consume(book: BinaryBook, key: Ladder, contracts: number): BinaryBook {
  const levels = book[key];
  let i = 0;
  let left = contracts;
  while (i < levels.length && left > EPS) {
    const level = levels[i++];
    if (level.size <= 0) continue;
    if (level.size > left + EPS) {
      return { ...book, [key]: [{ price: level.price, size: level.size - left }, ...levels.slice(i)] };
    }
    left -= level.size;
  }
  if (left > EPS) throw new Error("fill exceeds displayed depth");
  return { ...book, [key]: levels.slice(i) };
}

interface OpenPosition { entry: ArbFill; entryTs: number }
export interface Trade extends OpenPosition { endTs: number; early: boolean; pnl: number }
interface Observation extends MatchedBooks { signals: ArbFill[] }

const buySide = (side: Side): Ladder => side === "YES" ? "yesAsks" : "yesBids";
const sellSide = (side: Side): Ladder => side === "YES" ? "yesBids" : "yesAsks";
// Dollar tolerance only for floating-point equality at a threshold (never admits a zero-profit engine fill).
const meetsTheta = (fill: ArbFill, theta: number) => fill.netProfit + EPS >= theta * fill.contracts;

function replayStrategy(pair: ContractPair, observations: readonly Observation[], feeA: FeeModel, feeB: FeeModel,
  options: EntryOptions, strategy: Strategy): Trade[] {
  const blocked = new Set<Direction>();
  const trades: Trade[] = [];
  let open: OpenPosition[] = [];
  let pending: Direction | undefined;
  let remainingB: BinaryBook | undefined;
  for (const obs of observations) {
    let a = obs.a;
    // A is unique per match. scanDb can match the same B to adjacent A rows.
    let b: BinaryBook = remainingB?.ts === obs.b.ts ? remainingB : obs.b;
    for (const d of blocked) if (!obs.signals.some(f => f.direction === d)) blocked.delete(d);

    if (strategy.target !== "hold" && open.length) {
      const keep: OpenPosition[] = [];
      for (const position of open) {
        const { entry } = position;
        const exit = quoteExit(entry, a, b, feeA, feeB);
        if (exit && exit.pnl + EPS >= strategy.target * entry.netProfit) {
          trades.push({ ...position, endTs: obs.ts, early: true, pnl: exit.pnl });
          a = consume(a, sellSide(entry.legA.side), entry.contracts);
          b = consume(b, sellSide(entry.legB.side), entry.contracts);
        } else keep.push(position);
      }
      open = keep;
    }

    // A signal always comes from the observed market. Actual orders share remaining depth with earlier fills.
    const best = obs.signals[0];
    const signal = () => best && open.length < strategy.maxOpen && !blocked.has(best.direction) && meetsTheta(best, options.theta)
      ? best.direction : undefined;
    const direction = strategy.fill === "next" ? pending : signal();
    if (direction !== undefined) {
      const fill = strategy.fill === "same" && a === obs.a && b === obs.b
        ? best : evaluateDirection(direction, pair, a, b, feeA, feeB, options);
      if (fill && meetsTheta(fill, options.theta)) {
        open.push({ entry: fill, entryTs: obs.ts });
        blocked.add(direction);
        // Only B can be reused by another match. This snapshot has no further executable entries or exits.
        b = consume(b, buySide(fill.legB.side), fill.contracts);
      }
    }
    pending = strategy.fill === "next" ? signal() : undefined;
    remainingB = b;
  }
  for (const position of open) trades.push({ ...position, endTs: pair.settlesAt, early: false, pnl: position.entry.netProfit });
  return trades;
}

/** Independent policies share only the observed signals. Inputs are chronological, normalized, matched books. */
export function replayPair(pair: ContractPair, books: readonly MatchedBooks[], feeA: FeeModel, feeB: FeeModel,
  options: EntryOptions, strategies: readonly Strategy[]) {
  const observations: Observation[] = [];
  for (const match of books) {
    if (match.ts >= pair.settlesAt) break;
    if (Math.abs(match.a.ts - match.b.ts) > options.maxSkewMs) continue;
    const signals = findArb(pair, match.a, match.b, feeA, feeB, options).sort((x, y) => y.netProfit - x.netProfit);
    observations.push({ ...match, signals });
  }
  return strategies.map(strategy => ({ strategy, trades: replayStrategy(pair, observations, feeA, feeB, options, strategy) }));
}

export function summarize(trades: readonly Trade[]) {
  let pnl = 0, earlyPnl = 0, capitalDays = 0, contracts = 0;
  const earlyHours: number[] = [];
  for (const trade of trades) {
    const days = (trade.endTs - trade.entryTs) / DAY;
    const capital = trade.entry.cost + trade.entry.fees;
    pnl += trade.pnl;
    capitalDays += capital * days;
    contracts += trade.entry.contracts;
    if (trade.early) {
      earlyPnl += trade.pnl;
      earlyHours.push(days * 24);
    }
  }
  earlyHours.sort((x, y) => x - y);
  const n = earlyHours.length;
  return { entries: trades.length, early: n, held: trades.length - n, contracts, pnl, earlyPnl, capitalDays,
    annualized: capitalDays > 0 ? pnl / capitalDays * 365 : null,
    medianEarlyHours: n ? (earlyHours[Math.floor((n - 1) / 2)] + earlyHours[Math.floor(n / 2)]) / 2 : null };
}

// loadBooks opens a writable connection and initializes schema. Read the same columns on our own immutable connection.
function load(db: DatabaseSync, ref: ContractRef): BinaryBook[] {
  const stmt = db.prepare("SELECT ts, yes_bids, yes_asks FROM book_snapshots WHERE venue = ? AND market_id = ? ORDER BY ts");
  const levels = (json: string) => (JSON.parse(json) as [number, number][]).map(([price, size]) => ({ price, size }));
  const books: BinaryBook[] = [];
  for (const row of stmt.iterate(ref.venue, ref.marketId)) {
    books.push({ venue: ref.venue, marketId: ref.marketId, ts: Number(row.ts),
      yesBids: levels(row.yes_bids as string), yesAsks: levels(row.yes_asks as string) });
  }
  return books;
}

function cliOptions() {
  const { values: v } = parseArgs({ options: {
    pairs: { type: "string", default: ".*" }, fill: { type: "string", default: "same" },
    "max-open": { type: "string", default: "1" }, matrix: { type: "boolean" },
    max: { type: "string", default: "1000" }, theta: { type: "string", default: "0" }, skew: { type: "string", default: "5000" },
  } });
  const options = { maxContracts: Number(v.max), theta: Number(v.theta), maxSkewMs: Number(v.skew) };
  const maxOpen = Number(v["max-open"]);
  if (!Number.isFinite(options.maxContracts) || options.maxContracts <= 0) throw new Error("--max must be positive");
  if (!Number.isFinite(options.theta) || options.theta < 0) throw new Error("--theta must be nonnegative");
  if (!Number.isFinite(options.maxSkewMs) || options.maxSkewMs < 0) throw new Error("--skew must be nonnegative");
  if (!Number.isSafeInteger(maxOpen) || maxOpen <= 0) throw new Error("--max-open must be a positive integer");
  if (v.fill !== "same" && v.fill !== "next") throw new Error("--fill must be same or next");
  const strategies: Strategy[] = [];
  for (const fill of v.matrix ? ["same", "next"] as const : [v.fill] as const)
    for (const cap of v.matrix ? [1, 5] : [maxOpen])
      for (const target of ["hold", 1, 0.5, 0] as const) strategies.push({ fill, maxOpen: cap, target });
  return { options, strategies, pairs: new RegExp(v.pairs) };
}

async function main() {
  const { pairs, options, strategies } = cliOptions();
  const scenario = polymarketUsScenario();
  const file = process.env.RESEARCH_DB;
  if (!file) throw new Error("Set RESEARCH_DB to the immutable research database copy");
  const db = new DatabaseSync(pathToFileURL(file).href + "?immutable=1", { readOnly: true });
  const results: {
    id: string; group: string; coverage: ReturnType<typeof coverage>; runs: (Strategy & ReturnType<typeof summarize>)[];
  }[] = [];
  const excluded = [];
  const totals = ["International", "US", "All"].map(group => ({ group, pools: strategies.map((): Trade[] => []) }));
  try {
    for (const pair of ALL_PAIRS.filter(p => pairs.test(p.id))) {
      // Same default eligibility as scan.ts. Keep exclusions explicit when reporting the US catalog.
      if (pair.resolution === "materially_different" || [pair.a, pair.b].some(ref => ref.venue === "predictit")) {
        excluded.push({ id: pair.id, reason: pair.resolution === "materially_different" ? "materially different rules" : "no PredictIt fee model" });
        continue;
      }
      const books = matchBooks(load(db, pair.a), load(db, pair.b), options.maxSkewMs);
      if (!books.length) {
        excluded.push({ id: pair.id, reason: "no matched snapshots" });
        continue;
      }
      const [feeA, feeB] = await Promise.all([feeModelFor(pair.a), feeModelFor(pair.b)]);
      const group = pair.id.startsWith("us-") ? "US" : "International";
      const runs = replayPair(pair, books, feeA, feeB, options, strategies).map(({ strategy, trades }, i) => {
        for (const total of totals) if (total.group === group || total.group === "All") {
          for (const trade of trades) total.pools[i].push(trade);
        }
        return { ...strategy, ...summarize(trades) };
      });
      results.push({ id: pair.id, group, coverage: coverage(books), runs });
    }
  } finally {
    db.close();
  }
  console.log(JSON.stringify({ scenario, options, results, excluded, totals: totals.map(({ group, pools }) => {
    const spans = results.filter(row => group === "All" || row.group === group).map(row => row.coverage);
    return { group, coverage: { first: spans.length ? Math.min(...spans.map(s => s.first!)) : null,
      last: spans.length ? Math.max(...spans.map(s => s.last!)) : null,
      matched: spans.reduce((n, s) => n + s.matched, 0), gaps: spans.reduce((n, s) => n + s.gaps, 0) },
      runs: pools.map((trades, i) => ({ ...strategies[i], ...summarize(trades) })) };
  }) }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
