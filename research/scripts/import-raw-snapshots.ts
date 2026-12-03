/**
 * Imports raw order-book recordings (hourly ob-YYYYMMDDHH.ndjson[.gz] files of verbatim venue responses, written by
 * the stand-alone stopgap recorder that ran before this project's collector was available locally) into
 * book_snapshots. Only markets referenced by a catalogued pair are imported. Existing rows are never replaced.
 *
 *   npx tsx scripts/import-raw-snapshots.ts <dataDir> [<dataDir> ...] [--from <ISO time>] [--to <ISO time>]
 *
 * Record shape: { type: "snap", t0, venues: { kalshi: { tRecv, http, body: { orderbooks: [{ ticker, orderbook_fp }] } },
 *   pm: { tRecv, http, body: [<CLOB book>] }, pmus: { books: [{ slug, tRecv, http, body: { marketData } }] } } }
 * Each book is stamped with the receive time of the response that carried it.
 * Stop the collector first: only one process should write the database.
 */
import { createReadStream, readdirSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import zlib from "node:zlib";
import { getDb } from "../src/lib/db.js";
import { ALL_PAIRS } from "../src/pairs/all.js";
import type { BinaryBook } from "../src/types.js";
import { normalizeKalshiBook, type KalshiOrderbookResponse } from "../src/venues/kalshi.js";
import { normalizePolymarketBook, type ClobBookResponse } from "../src/venues/polymarket.js";
import { normalizePolymarketUsBook, quoteTs, type PolymarketUsBookResponse } from "../src/venues/polymarketUs.js";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const from = Date.parse(opt("from") ?? "1970-01-01T00:00:00Z");
const to = Date.parse(opt("to") ?? "2100-01-01T00:00:00Z");
const dirs = args;
if (!dirs.length || !Number.isFinite(from) || !Number.isFinite(to)) {
  console.error("usage: import-raw-snapshots.ts <dataDir> [<dataDir> ...] [--from ISO] [--to ISO]");
  process.exit(1);
}

const wanted = { kalshi: new Set<string>(), polymarket: new Set<string>(), polymarket_us: new Set<string>() };
for (const ref of ALL_PAIRS.flatMap((p) => [p.a, p.b])) if (ref.venue in wanted) wanted[ref.venue as keyof typeof wanted].add(ref.marketId);

interface Snap {
  type: string;
  t0: number;
  venues?: {
    kalshi?: { tRecv?: number; http?: number; body?: { orderbooks?: ({ ticker: string } & KalshiOrderbookResponse)[] } };
    pm?: { tRecv?: number; http?: number; body?: ClobBookResponse[] };
    pmus?: { books?: { slug: string; tRecv?: number; http?: number; lastModified?: string; body?: PolymarketUsBookResponse }[] };
  };
}

const db = getDb();
const ins = db.prepare(`INSERT OR IGNORE INTO book_snapshots (venue, market_id, ts, yes_bids, yes_asks) VALUES (?, ?, ?, ?, ?)`);
const counts: Record<string, { seen: number; inserted: number }> = { kalshi: { seen: 0, inserted: 0 }, polymarket: { seen: 0, inserted: 0 }, polymarket_us: { seen: 0, inserted: 0 } };
let snaps = 0;
let badLines = 0;

function store(b: BinaryBook): void {
  const c = counts[b.venue];
  c.seen++;
  const r = ins.run(b.venue, b.marketId, b.ts, JSON.stringify(b.yesBids.map((l) => [l.price, l.size])), JSON.stringify(b.yesAsks.map((l) => [l.price, l.size])));
  c.inserted += Number(r.changes);
}

for (const dir of dirs) {
  const files = readdirSync(dir).filter((f) => /^ob-\d{10}\.ndjson(\.gz)?$/.test(f)).sort();
  for (const f of files) {
    const raw = createReadStream(path.join(dir, f));
    const rl = readline.createInterface({ input: f.endsWith(".gz") ? raw.pipe(zlib.createGunzip()) : raw, crlfDelay: Infinity });
    db.exec("BEGIN");
    try {
      for await (const line of rl) {
        if (!line.startsWith('{"type":"snap"')) continue;
        let rec: Snap;
        try {
          rec = JSON.parse(line) as Snap;
        } catch {
          badLines++; // a partially written last line
          continue;
        }
        if (!(rec.t0 >= from && rec.t0 <= to)) continue;
        snaps++;
        const v = rec.venues ?? {};
        if (v.kalshi?.http === 200 && v.kalshi.tRecv) {
          for (const ob of v.kalshi.body?.orderbooks ?? []) if (wanted.kalshi.has(ob.ticker)) store(normalizeKalshiBook(ob.ticker, ob, v.kalshi.tRecv));
        }
        if (v.pm?.http === 200 && v.pm.tRecv && Array.isArray(v.pm.body)) {
          for (const b of v.pm.body) if (wanted.polymarket.has(String(b.asset_id))) store(normalizePolymarketBook(b, v.pm.tRecv));
        }
        for (const b of v.pmus?.books ?? []) {
          if (b.http === 200 && b.tRecv && b.body?.marketData && wanted.polymarket_us.has(b.slug)) {
            // Records written since 2026-12-03 18:53 UTC carry the CDN's Last-Modified stamp: the time of the quotes
            // (the copy is cached for 30 s). Older records only have the receive time.
            const stored = Date.parse(b.lastModified ?? "");
            store(normalizePolymarketUsBook(b.slug, b.body, quoteTs(b.tRecv, { ageS: null, storedTs: Number.isFinite(stored) ? stored : null })));
          }
        }
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  console.log(`${dir}: ${files.length} files`);
}
console.log(`snapshots read: ${snaps}; unparseable lines skipped: ${badLines}`);
for (const [venue, c] of Object.entries(counts)) console.log(`${venue}: ${c.seen} catalogued books read, ${c.inserted} new rows inserted`);
