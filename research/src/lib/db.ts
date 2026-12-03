/** Local SQLite store (node:sqlite, no native deps). */
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Bar, BinaryBook } from "../types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(here, "../../data");

let db: DatabaseSync | undefined;

/** The SQLite file in use: RESEARCH_DB if set, else data/research.db. */
export function dbFile(): string {
  return path.resolve(process.env.RESEARCH_DB ?? path.join(DATA_DIR, "research.db"));
}

export function getDb(file = dbFile()): DatabaseSync {
  if (db) return db;
  mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 30000;
    -- Bars for any series. series_id examples: "kalshi:KXFEDDECISION-26DEC-H25", "polymarket:<tokenId>", "yahoo:ZT=F", "coinbase:BTC-USD", "fred:DGS2"
    CREATE TABLE IF NOT EXISTS bars (
      series_id TEXT NOT NULL,
      interval_s INTEGER NOT NULL,
      ts INTEGER NOT NULL,
      open REAL, high REAL, low REAL, close REAL NOT NULL,
      bid_close REAL, ask_close REAL, volume REAL,
      PRIMARY KEY (series_id, interval_s, ts)
    );
    -- Order-book snapshots, normalized to the YES side. Levels stored as JSON [[price,size],...].
    CREATE TABLE IF NOT EXISTS book_snapshots (
      venue TEXT NOT NULL,
      market_id TEXT NOT NULL,
      ts INTEGER NOT NULL,
      yes_bids TEXT NOT NULL,
      yes_asks TEXT NOT NULL,
      PRIMARY KEY (venue, market_id, ts)
    );
    -- Venue trade prints (Polymarket data-api). side = taker side for token_id.
    CREATE TABLE IF NOT EXISTS trades (
      venue TEXT NOT NULL, tx TEXT NOT NULL, token_id TEXT NOT NULL, ts INTEGER NOT NULL,
      outcome TEXT, side TEXT, price REAL NOT NULL, size REAL NOT NULL,
      PRIMARY KEY (venue, tx, token_id, side, price, size)
    );
    CREATE INDEX IF NOT EXISTS trades_token_ts ON trades (token_id, ts);
    -- Executable-arbitrage observations produced by the scanner.
    CREATE TABLE IF NOT EXISTS arb_observations (
      pair_id TEXT NOT NULL,
      ts INTEGER NOT NULL,
      direction TEXT NOT NULL,
      contracts REAL NOT NULL,
      cost REAL NOT NULL,
      fees REAL NOT NULL,
      net_profit REAL NOT NULL,
      net_return REAL NOT NULL,
      annualized_return REAL,
      detail TEXT,
      PRIMARY KEY (pair_id, ts, direction)
    );
  `);
  return db;
}

export function upsertBars(seriesId: string, intervalS: number, bars: Bar[]): number {
  const d = getDb();
  const stmt = d.prepare(
    `INSERT OR REPLACE INTO bars (series_id, interval_s, ts, open, high, low, close, bid_close, ask_close, volume)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  d.exec("BEGIN");
  try {
    for (const b of bars) {
      stmt.run(seriesId, intervalS, b.ts, b.open ?? null, b.high ?? null, b.low ?? null, b.close, b.bidClose ?? null, b.askClose ?? null, b.volume ?? null);
    }
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
  return bars.length;
}

export function loadBars(seriesId: string, intervalS: number, fromTs = 0, toTs = Number.MAX_SAFE_INTEGER): Bar[] {
  const rows = getDb()
    .prepare(`SELECT * FROM bars WHERE series_id = ? AND interval_s = ? AND ts BETWEEN ? AND ? ORDER BY ts`)
    .all(seriesId, intervalS, fromTs, toTs) as Record<string, number | null>[];
  return rows.map((r) => ({
    ts: r.ts as number,
    open: r.open ?? undefined,
    high: r.high ?? undefined,
    low: r.low ?? undefined,
    close: r.close as number,
    bidClose: r.bid_close ?? undefined,
    askClose: r.ask_close ?? undefined,
    volume: r.volume ?? undefined,
  }));
}

export function insertBook(book: BinaryBook): void {
  getDb()
    .prepare(`INSERT OR REPLACE INTO book_snapshots (venue, market_id, ts, yes_bids, yes_asks) VALUES (?, ?, ?, ?, ?)`)
    .run(book.venue, book.marketId, book.ts, JSON.stringify(book.yesBids.map((l) => [l.price, l.size])), JSON.stringify(book.yesAsks.map((l) => [l.price, l.size])));
}

export function loadBooks(venue: string, marketId: string, fromTs = 0, toTs = Number.MAX_SAFE_INTEGER): BinaryBook[] {
  const rows = getDb()
    .prepare(`SELECT * FROM book_snapshots WHERE venue = ? AND market_id = ? AND ts BETWEEN ? AND ? ORDER BY ts`)
    .all(venue, marketId, fromTs, toTs) as { venue: string; market_id: string; ts: number; yes_bids: string; yes_asks: string }[];
  const lv = (s: string) => (JSON.parse(s) as [number, number][]).map(([price, size]) => ({ price, size }));
  return rows.map((r) => ({ venue: r.venue as BinaryBook["venue"], marketId: r.market_id, ts: r.ts, yesBids: lv(r.yes_bids), yesAsks: lv(r.yes_asks) }));
}
