import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { args, days, feeFile, iso, kFile, openBooks, pairs, pmFile, request, save, slices, tapeDir } from "./io.js";
const { dir, first, last } = args();
mkdirSync(tapeDir(dir), { recursive: true });
const errors: {
  file: string;
  message: string;
}[] = [];
const db = openBooks();
const hasBook = db.prepare("SELECT 1 FROM book_snapshots WHERE venue=? AND market_id=? AND ts BETWEEN ? AND ? LIMIT 1");

function active(venue: string, id: string, lo: number, hi: number) {
  return !!hasBook.get(venue, id, Math.max(first, lo - 60000), Math.min(last, hi + 60000));
}

async function cache(file: string, load: () => Promise<unknown>) {
  if (existsSync(file))
    return;
  try {
    const value = await load();
    save(file, value);
    console.log(iso(Date.now()), file.split(/[\\/]/).pop());
  }
  catch (e) {
    const message = String(e);
    console.error(message);
    errors.push({ file, message });
  }
}
const base = "https://api.elections.kalshi.com/trade-api/v2";
const symbols = new Set(pairs.map(p => p.u.marketId));

async function qcxtape(date: string) {
  const url = `https://www.polymarketexchange.com/files/time-and-sales/${date}-time-and-sales.csv`;
  const response = await request(url);
  const rows: string[] = [];
  const decoder = new TextDecoder();
  let tail = "", header = "", count = 0, firstRow = "", lastRow = "";
  function line(s: string) {
    s = s.trimEnd();
    if (!s)
      return;
    if (!header) {
      header = s;
      if (s !== "Transaction Time,Symbol,Last Price,Last Quantity")
        throw Error(`Unexpected tape header ${s}`);
      return;
    }
    count++;
    const a = s.indexOf(","), b = s.indexOf(",", a + 1);
    if (a < 0 || b < 0)
      throw Error(`Malformed ${date} row ${count}`);
    if (count === 1)
      firstRow = s;
    lastRow = s;
    if (symbols.has(s.slice(a + 1, b))) {
      const [time, , price, qty] = s.split(",");
      if (!Number.isFinite(Date.parse(time)) || !(+price >= 0 && +price <= 1 && +qty > 0) || s.split(",").length !== 4)
        throw Error(`Bad trade row ${date}:${count}`);
      rows.push(s);
    }
  }
  if (!response.body)
    throw Error("Empty HTTP body");
  for await (const chunk of response.body) {
    const lines = (tail + decoder.decode(chunk, { stream: true })).split("\n");
    tail = lines.pop()!;
    for (const s of lines)
      line(s);
  }
  line(tail + decoder.decode());
  if (!header)
    throw Error("Missing CSV header");
  return { url, etag: response.headers.get("etag"), header, count, firstRow, lastRow, symbols: [...symbols], rows };
}
type KTrade = {
  trade_id: string;
  created_time: string;
  ticker: string;
  yes_price_dollars: string;
  count_fp: string;
  taker_side: "yes" | "no";
  is_block_trade?: boolean;
};

async function kalshi(ticker: string, lo: number, hi: number) {
  const query = new URLSearchParams({ ticker, limit: "1000", min_ts: String(Math.floor(lo / 1000)), max_ts: String(Math.ceil(hi / 1000) + 1) });
  const seen = new Set<string>(), trades = new Map<string, KTrade>();
  for (;;) {
    const page = await (await request(`${base}/markets/trades?${query}`)).json() as {
      cursor: string;
      trades: KTrade[];
    };
    if (!Array.isArray(page.trades) || typeof page.cursor !== "string")
      throw Error(`Unusable trades response for ${ticker}`);
    for (const t of page.trades) {
      if (!t.trade_id || t.ticker !== ticker || !(+t.yes_price_dollars >= 0 && +t.yes_price_dollars <= 1 && +t.count_fp > 0) || !Number.isFinite(Date.parse(t.created_time)) || !["yes", "no"].includes(t.taker_side))
        throw Error(`Unusable Kalshi print for ${ticker}`);
      const time = Date.parse(t.created_time);
      if (time >= lo && time <= hi)
        trades.set(t.trade_id, t);
    }
    if (!page.cursor)
      break;
    if (seen.has(page.cursor))
      throw Error("Repeated Kalshi paging cursor");
    seen.add(page.cursor);
    query.set("cursor", page.cursor);
  }
  return { ticker, lo, hi, trades: [...trades.values()] };
}
try {
  for (const series of new Set(pairs.map(p => p.k.groupId!))) {
    await cache(feeFile(dir, series), async () => {
      const s = (await (await request(`${base}/series/${series}`)).json()).series;
      if (s?.ticker !== series || !["quadratic", "quadratic_with_maker_fees", "quadratic_with_combo_maker_fees"].includes(s.fee_type) || !Number.isFinite(s.fee_multiplier))
        throw Error(`Missing series fee for ${series}`);
      return { ticker: s.ticker, feeType: s.fee_type, feeMultiplier: s.fee_multiplier };
    });
  }
  for (const { lo, hi } of slices(first, last)) {
    if (hi > Date.now())
      continue; // never cache an unfinished Kalshi slice
    for (const p of pairs)
      if (active("kalshi", p.k.marketId, lo, hi))
        await cache(kFile(dir, p.k.marketId, lo, hi), () => kalshi(p.k.marketId, lo, hi));
  }
  // December QCX trade dates end at 17:00 Eastern (22:00 UTC).
  for (const d of days(first + 7200000, last + 7200000)) {
    const lo = d - 7200000, hi = lo + 86400000 - 1;
    if (!pairs.some(p => active("polymarket_us", p.u.marketId, lo, hi)))
      continue;
    const date = iso(d).slice(0, 10).replaceAll("-", "");
    await cache(pmFile(dir, date), () => qcxtape(date));
  }
}
finally {
  db.close();
  save(join(dir, "fetch-status.json"), { asOf: iso(Date.now()), first, last, errors });
}
console.log(`Fetch finished with ${errors.length} unavailable inputs`);
