// Independent evidence reader for a primary fill. Does not call the replay, fee or hedge functions.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openBooks, kFile, pmFile, slices } from "./io.js";
import type { Fill } from "./replay.js";
const [dir, id] = process.argv.slice(2);
if (!dir || !id)
  throw Error("Usage: inspect.ts <data dir> <primary tradeId>");
const result = JSON.parse(readFileSync(join(dir, "score.json"), "utf8"));
const f: Fill = result.fills.find((v: Fill) => v.scenario === "primary" && v.tradeId === id);
if (!f)
  throw Error("No primary fill with this trade ID");
const p = result.coverage.find((c: {
  pair: string;
}) => c.pair === f.pair);
const start = Date.parse(f.joinTime), fill = Date.parse(f.fillTime);
const lower = fill + 2000 + Number(/[1-9]/.test((/\.(\d+)/.exec(f.fillTime)?.[1] ?? "").slice(3)));
const refs = [["kalshi", p.ticker], ["polymarket_us", p.slug]];
const [rest, hedge] = f.strategy === "A" ? refs : [refs[1], refs[0]];
const db = openBooks();
try {
  const select = "SELECT ts,yes_bids,yes_asks FROM book_snapshots WHERE venue=? AND market_id=? AND ts BETWEEN ? AND ?";
  const prev = db.prepare(select + " ORDER BY ts DESC LIMIT 1"), next = db.prepare(select + " ORDER BY ts LIMIT 1");
  const show = (row: ReturnType<typeof prev.get>) => row ? {
    time: new Date(Number(row.ts)).toISOString(), yesBids: JSON.parse(String(row.yes_bids)).slice(0, 6), yesAsks: JSON.parse(String(row.yes_asks)).slice(0, 6)
  } : null;
  console.log(JSON.stringify({ fill: f, restJoin: show(prev.get(...rest, start - 60000, start)), hedgeJoin: show(prev.get(...hedge, start - 60000, start)),
    hedgeBefore: show(prev.get(...hedge, Date.parse(result.first), lower - 1)),
    hedgeAfter: show(next.get(...hedge, lower, Date.parse(result.asOf))) }, null, 2));
  if (f.strategy === "A") {
    for (const { lo, hi } of slices(Date.parse(result.first), Date.parse(result.last)).filter(s => s.lo <= fill && s.hi >= start)) {
      const file = kFile(dir, p.ticker, lo, hi);
      const trades = JSON.parse(readFileSync(file, "utf8")).trades.filter((t: {
        created_time: string;
      }) => Date.parse(t.created_time) >= start && Date.parse(t.created_time) <= fill);
      console.log(JSON.stringify({ file, trades }, null, 2));
    }
  }
  else {
    const [date, index] = id.split("#");
    const file = pmFile(dir, date);
    const { header, rows } = JSON.parse(readFileSync(file, "utf8"));
    console.log(JSON.stringify({ file, header, rawRow: rows[Number(index) - 1] }, null, 2));
  }
}
finally {
  db.close();
}
