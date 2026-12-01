/**
 * Order-book snapshot collector (read-only).
 *
 *   npx tsx src/collector.ts --interval 30 --duration 3600 [--extra kalshi:TICKER,polymarket:TOKENID] [--depth N]
 *
 * Every --interval seconds, snapshots the books of every ContractRef in PAIRS (sides a and b) plus --extra refs and
 * stores them via insertBook. Kalshi and Polymarket are fetched in parallel; Polymarket uses the batched POST /books.
 * Each book is stamped with its own local receive time (Kalshi responses carry no timestamp; Polymarket's
 * `timestamp` is the book's last-change time, not the observation time). Individual fetch errors are logged and
 * skipped. --duration 0 runs until interrupted. Set RESEARCH_DB to write to a different SQLite file.
 */
import { parseArgs } from "node:util";
import { insertBook } from "./lib/db.js";
import { PAIRS } from "./pairs/catalog.js";
import type { BinaryBook, ContractRef } from "./types.js";
import * as kalshi from "./venues/kalshi.js";
import * as polymarket from "./venues/polymarket.js";

function parseExtra(s: string | undefined): ContractRef[] {
  if (!s) return [];
  return s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const i = x.indexOf(":");
      const venue = x.slice(0, i);
      const marketId = x.slice(i + 1);
      if (i < 0 || !marketId || (venue !== "kalshi" && venue !== "polymarket")) throw new Error(`bad --extra entry '${x}' (want kalshi:TICKER or polymarket:TOKENID)`);
      return { venue, marketId, label: `extra ${x}` } as ContractRef;
    });
}

export function collectRefs(extra: ContractRef[]): { kalshi: string[]; polymarket: string[]; skipped: ContractRef[] } {
  const k = new Set<string>();
  const p = new Set<string>();
  const skipped: ContractRef[] = [];
  for (const ref of [...PAIRS.flatMap((pr) => [pr.a, pr.b]), ...extra]) {
    if (ref.venue === "kalshi") k.add(ref.marketId);
    else if (ref.venue === "polymarket") p.add(ref.marketId);
    else skipped.push(ref);
  }
  return { kalshi: [...k], polymarket: [...p], skipped };
}

interface CycleResult {
  books: BinaryBook[];
  errors: string[];
  kalshiMs: number;
  polyMs: number;
}

async function snapshotOnce(kTickers: string[], pTokens: string[], depth: number | undefined): Promise<CycleResult> {
  const errors: string[] = [];
  const t0 = Date.now();
  let kalshiMs = 0;
  let polyMs = 0;
  // Kalshi batch endpoint (one request per 50 books) keeps all Kalshi books within ~1 s of each other and of the
  // Polymarket batch; fall back to single-book requests if the batch fails. --depth only applies to the fallback.
  const kalshiP = (async () => {
    if (!kTickers.length) return [];
    try {
      const books = await kalshi.getBooks(kTickers);
      const got = new Set(books.map((b) => b.marketId));
      for (const t of kTickers) if (!got.has(t)) errors.push(`kalshi:${t} missing from batch orderbooks`);
      return books;
    } catch (e) {
      errors.push(`kalshi batch failed: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}; falling back`);
      return Promise.all(
        kTickers.map((t) =>
          kalshi.getBook(t, depth).catch((err: unknown) => {
            errors.push(`kalshi:${t} ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
            return undefined;
          }),
        ),
      );
    } finally {
      kalshiMs = Date.now() - t0;
    }
  })();
  const polyP = (async () => {
    if (!pTokens.length) return [];
    try {
      const books = await polymarket.getBooks(pTokens);
      const got = new Set(books.map((b) => b.marketId));
      for (const t of pTokens) if (!got.has(t)) errors.push(`polymarket:${t.slice(0, 12)}… missing from /books (closed or unknown token)`);
      return books;
    } catch (e) {
      // Batch failed: fall back to individual requests.
      errors.push(`polymarket /books batch failed: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}; falling back`);
      return Promise.all(
        pTokens.map((t) =>
          polymarket.getBook(t).catch((err: unknown) => {
            errors.push(`polymarket:${t.slice(0, 12)}… ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
            return undefined;
          }),
        ),
      );
    } finally {
      polyMs = Date.now() - t0;
    }
  })();
  const [kb, pb] = await Promise.all([kalshiP, polyP]);
  const books = [...kb, ...pb].filter((b): b is NonNullable<typeof b> => !!b);
  return { books, errors, kalshiMs, polyMs };
}

async function main() {
  const { values } = parseArgs({
    options: {
      interval: { type: "string", default: "30" },
      duration: { type: "string", default: "3600" },
      extra: { type: "string" },
      depth: { type: "string" },
    },
  });
  const intervalMs = Number(values.interval) * 1000;
  const durationMs = Number(values.duration) * 1000;
  const depth = values.depth ? Number(values.depth) : undefined;
  if (!(intervalMs > 0)) throw new Error("--interval must be > 0 seconds");
  const refs = collectRefs(parseExtra(values.extra));
  if (refs.skipped.length) console.warn(`skipping ${refs.skipped.length} refs on unsupported venues: ${refs.skipped.map((r) => `${r.venue}:${r.marketId}`).join(", ")}`);
  // Kalshi's orderbook endpoint returns 200 with an empty book for UNKNOWN tickers, so validate tickers once.
  const validKalshi: string[] = [];
  for (const t of refs.kalshi) {
    try {
      const m = await kalshi.getMarket(t);
      if (m.historical || !["active", "open", "initialized"].includes(m.status)) console.warn(`warning: kalshi:${t} status=${m.status}${m.historical ? " (historical)" : ""}; book will likely be empty`);
      validKalshi.push(t);
    } catch (e) {
      if (e instanceof Error && /HTTP 404/.test(e.message)) console.warn(`dropping kalshi:${t}: market not found`);
      else {
        console.warn(`could not validate kalshi:${t} (${e instanceof Error ? e.message.slice(0, 100) : e}); keeping it`);
        validKalshi.push(t);
      }
    }
  }
  refs.kalshi = validKalshi;
  if (!refs.kalshi.length && !refs.polymarket.length) {
    console.error("nothing to collect: PAIRS is empty and no --extra given");
    process.exit(1);
  }
  console.log(`collecting ${refs.kalshi.length} kalshi + ${refs.polymarket.length} polymarket books every ${intervalMs / 1000}s for ${durationMs ? durationMs / 1000 + "s" : "ever"}; db=${process.env.RESEARCH_DB ?? "data/research.db"}`);

  let stop = false;
  process.on("SIGINT", () => {
    stop = true;
    console.log("SIGINT: finishing current cycle");
  });
  const start = Date.now();
  let cycle = 0;
  let totalRows = 0;
  while (!stop) {
    const cycleStart = Date.now();
    cycle++;
    const { books, errors, kalshiMs, polyMs } = await snapshotOnce(refs.kalshi, refs.polymarket, depth);
    let stored = 0;
    for (const b of books) {
      try {
        // Strip non-BinaryBook fields (e.g. polymarket venueTs) before storing.
        insertBook({ venue: b.venue, marketId: b.marketId, ts: b.ts, yesBids: b.yesBids, yesAsks: b.yesAsks });
        stored++;
      } catch (e) {
        errors.push(`db ${b.venue}:${b.marketId} ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    totalRows += stored;
    const kCount = books.filter((b) => b.venue === "kalshi").length;
    const pCount = books.length - kCount;
    const tsSpread = books.length ? Math.max(...books.map((b) => b.ts)) - Math.min(...books.map((b) => b.ts)) : 0;
    console.log(
      `${new Date(cycleStart).toISOString()} cycle=${cycle} kalshi=${kCount}/${refs.kalshi.length} (${kalshiMs}ms) ` +
        `polymarket=${pCount}/${refs.polymarket.length} (${polyMs}ms) stored=${stored} total=${totalRows} ts_spread=${tsSpread}ms errors=${errors.length}`,
    );
    for (const e of errors.slice(0, 5)) console.log(`  ! ${e}`);
    if (durationMs > 0 && Date.now() - start + intervalMs > durationMs) break;
    const wait = cycleStart + intervalMs - Date.now();
    if (wait > 0 && !stop) await new Promise((r) => setTimeout(r, wait));
  }
  console.log(`done: ${cycle} cycles, ${totalRows} rows`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
