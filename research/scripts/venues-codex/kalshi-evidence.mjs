// Public Kalshi evidence for cross-venue comparisons. Run a single reader at a time.
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { capture, kalshi, root } from "./capture.mjs";

const [label, endpoint, ...args] = process.argv.slice(2);
const dir = path.join(root, label);
if (!label || !args.length || !["books", "markets", "events", "series", "candles", "trades"].includes(endpoint)) {
  throw new Error("Usage: node kalshi-evidence.mjs <folder> <books|markets|events|series|candles|trades> <ids...>");
}
if (process.env.CAPTURE_AT) {
  const ms = Date.parse(process.env.CAPTURE_AT);
  if (!Number.isFinite(ms)) throw new Error("Invalid UTC timestamp");
  await delay(Math.max(0, ms - Date.now()));
}
if (endpoint === "books") {
  const q = new URLSearchParams();
  for (const ticker of args) q.append("tickers", ticker);
  const { body, meta } = await capture(dir, "books", kalshi + "/markets/orderbooks?" + q);
  for (const b of body.orderbooks) console.log(meta.received, b.ticker, b.orderbook_fp.yes_dollars?.at(-1), b.orderbook_fp.no_dollars?.at(-1));
} else if (endpoint === "trades") {
  const [id, start, end] = args;
  const q = new URLSearchParams({ ticker: id, min_ts: String(Date.parse(start) / 1000),
    max_ts: String(Date.parse(end) / 1000), limit: "1000" });
  let page = 0;
  do {
    const { body } = await capture(dir, "k-trades-" + id + "-" + ++page, kalshi + "/markets/trades?" + q);
    console.log("Page", page, body.trades.length);
    if (!body.cursor) break;
    q.set("cursor", body.cursor);
  } while (true);
} else if (endpoint === "candles") {
  const [start, end, ...tickers] = args;
  const q = new URLSearchParams({ market_tickers: tickers.join(","), start_ts: String(Date.parse(start) / 1000),
    end_ts: String(Date.parse(end) / 1000), period_interval: process.env.CANDLE_MINUTES ?? "1" });
  const { meta } = await capture(dir, q.get("period_interval") === "60" ? "hourly" : "candles", kalshi + "/markets/candlesticks?" + q);
  console.log(meta);
} else {
  for (const id of args) {
    const route = endpoint === "events" ? "/markets?limit=1000&event_ticker=" : "/" + endpoint + "/";
    const { body, meta } = await capture(dir, endpoint + "-" + id, kalshi + route + encodeURIComponent(id));
    console.log(meta.received, id, body.markets?.length ?? body.market?.status ?? body.series?.fee_multiplier);
  }
}
