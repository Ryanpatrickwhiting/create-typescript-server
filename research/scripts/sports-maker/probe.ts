// Independent public endpoint controls. Excluded fixtures never enter the study recorder or the scorer.
import { PublicData, ROOT, K, EX, HttpFailure, iso } from "../../src/sportsmaker/public.js";
import { kalshiBooks, usBook } from "../../src/sportsmaker/books.js";
import { save } from "../../src/sportsmaker/matcher.js";
import { tradeDate, usTape } from "../../src/sportsmaker/tape.js";
import { parseArgs } from "node:util";
const { values } = parseArgs({ options: { ticker: { type: "string" }, slug: { type: "string" }, ledger: { type: "string" } } });
const h = new PublicData(values.ledger ?? ROOT + "/proof-requests.log"), ticker = values.ticker!, slug = values.slug!;
if (!ticker || !slug)
  throw Error("Supply one listed ticker and slug");
const now = Date.now();
const { body: manifest } = await h.json<{
  generated: string;
  files: {
    filename: string;
    lastModified: string;
  }[];
}>(EX + "/files/time-and-sales/manifest.json");
const latest = manifest.files.map(f => f.filename).sort().at(-1)!.slice(0, 8);
const current = tradeDate(now);
const files = [];
for (const date of new Set([current, latest])) {
  try {
    const { body, t0, t1 } = await usTape(h, date, new Set([slug]), now - 7 * 86400000, now);
    const { prints, ...meta } = body;
    files.push({ ...meta, t0, t1, status: 200, controlPrints: prints.length, latestControl: prints.length ? Math.max(...prints.map(p => p.trade.time)) : null,
      lastModified: manifest.files.find(f => f.filename.startsWith(date))?.lastModified });
  }
  catch (e) {
    if (!(e instanceof HttpFailure))
      throw e;
    files.push({ date, status: e.status, observed: iso(Date.now()) });
  }
}
const books = [], trades = [];
for (let i = 0; i < 6; i++) {
  books.push(...await kalshiBooks(h, [ticker], i));
  books.push(await usBook(h, slug, i));
  const { body, t0, t1 } = await h.json<{
    trades: {
      trade_id: string;
      created_time: string;
      taker_side: string;
    }[];
  }>(K + "/markets/trades?" + new URLSearchParams({ ticker, limit: "1" }));
  const t = body.trades[0];
  trades.push({ t0, t1, id: t?.trade_id, created: t?.created_time, taker: t?.taker_side, printAgeMs: t ? t1 - Date.parse(t.created_time) : null });
}
save(ROOT + "/endpoint-controls.json", { asOf: iso(now), ticker, slug, manifestGenerated: manifest.generated, files, books, trades });
console.log(JSON.stringify({ files, books: books.map(b => [b.venue, b.t0, b.t1, b.time, b.YES.length, b.NO.length]), trades }, null, 1));
