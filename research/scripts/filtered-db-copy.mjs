// Copies book_snapshots from a start time onward into a new database, so that scans that write
// (scan.ts --db) can run without touching the collector's database or needing a full copy.
// The source is opened read-only. Usage:
//   node scripts/filtered-db-copy.mjs <source db> <dest db> <start ISO time> [end ISO time]
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";

const [srcPath, dstPath, startIso, endIso] = process.argv.slice(2);
if (!srcPath || !dstPath || !startIso) {
  console.error("usage: filtered-db-copy.mjs <source db> <dest db> <start ISO> [end ISO]");
  process.exit(2);
}
if (existsSync(dstPath)) {
  console.error(`refusing to overwrite ${dstPath}`);
  process.exit(2);
}
const start = Date.parse(startIso);
const end = endIso ? Date.parse(endIso) : Number.MAX_SAFE_INTEGER;
if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error("bad time");

const src = new DatabaseSync(srcPath, { readOnly: true });
src.exec("PRAGMA busy_timeout=30000");
const dst = new DatabaseSync(dstPath);
dst.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;");
dst.exec(`CREATE TABLE book_snapshots (
  venue TEXT NOT NULL, market_id TEXT NOT NULL, ts INTEGER NOT NULL,
  yes_bids TEXT NOT NULL, yes_asks TEXT NOT NULL,
  PRIMARY KEY (venue, market_id, ts)
)`);
const ins = dst.prepare("INSERT INTO book_snapshots VALUES (?,?,?,?,?)");
const it = src
  .prepare("SELECT venue, market_id, ts, yes_bids, yes_asks FROM book_snapshots WHERE ts >= ? AND ts <= ?")
  .iterate(start, end);
let n = 0;
dst.exec("BEGIN");
for (const r of it) {
  ins.run(r.venue, r.market_id, r.ts, r.yes_bids, r.yes_asks);
  if (++n % 100000 === 0) {
    dst.exec("COMMIT; BEGIN");
    console.log(n, "rows");
  }
}
dst.exec("COMMIT");
console.log("copied", n, "rows from", new Date(start).toISOString(), "to", endIso ?? "the end");
