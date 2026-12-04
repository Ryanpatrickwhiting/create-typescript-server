// One simultaneous chain / Kalshi snapshot and (optionally) individual depth checks.
import path from "node:path";
import { readFile } from "node:fs/promises";
import { capture, root, kalshi, deribit } from "./capture.mjs";

const [label, mode = "chain"] = process.argv.slice(2);
if (!label) throw new Error("Supply a new observation label");
const dir = path.join(root, label);
const events = ["KXBTCD-26DEC0517", "KXBTCD-26DEC1117", "KXBTCMINY-27JAN01"];
const tickers = [];
for (const event of events) {
  const { markets } = JSON.parse(await readFile(path.join(root, "discovery", "events-" + event + ".json")));
  for (const m of markets) {
    if (m.status !== "active") continue;
    if (event.startsWith("KXBTCD") && (m.floor_strike < 43999 || m.floor_strike > 55000)) continue;
    tickers.push(m.ticker);
  }
}
const q = new URLSearchParams();
for (const t of tickers) q.append("tickers", t);
const chain = deribit + "/get_book_summary_by_currency?currency=USDC&kind=option";
const kBooks = kalshi + "/markets/orderbooks?" + q;
async function pair(suffix) {
  const [d, k] = await Promise.all([capture(dir, "chain" + suffix, chain), capture(dir, "kalshi" + suffix, kBooks)]);
  console.log(d.meta.received, d.body.result.length, k.meta.received, k.body.orderbooks.length);
}
await pair("");
if (mode === "depth") {
  for (const exp of ["5DEC26", "6DEC26"]) {
    for (const strike of [50000, 50500, 51000]) {
      const instrument = "BTC_USDC-" + exp + "-" + strike + "-C";
      const { body } = await capture(dir, instrument, deribit + "/get_order_book?depth=10&instrument_name=" + instrument);
      console.log(instrument, body.result.bids[0], body.result.asks[0]);
    }
  }
  await pair("-end");
}
