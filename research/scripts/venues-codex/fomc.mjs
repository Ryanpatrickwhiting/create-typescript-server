import path from "node:path";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { capture, kalshi, root } from "./capture.mjs";

const sides = { HIKE25: "H25", MAINTAIN: "H0", HIKEGT25: "H26", CUT25: "C25", CUTGT25: "C26" };
const [label = "fed", flag] = process.argv.slice(2);
const dir = path.join(root, label);
const kTicker = s => "KXFEDDECISION-26DEC-" + s;
if (flag === "--fetch") {
  if (process.env.CAPTURE_AT) await delay(Math.max(0, Date.parse(process.env.CAPTURE_AT) - Date.now()));
  const query = new URLSearchParams();
  for (const s of Object.values(sides)) query.append("tickers", kTicker(s));
  await Promise.all([capture(dir, "books", kalshi + "/markets/orderbooks?" + query),
    capture(dir, "gemini", "https://api.gemini.com/v1/prediction-markets/events/FED261211")]);
}
const read = async n => JSON.parse(await readFile(path.join(dir, n + ".json")));
const gem = await read("gemini");
const kal = (await read("books")).orderbooks;
console.log("received", (await read("gemini.meta")).received, (await read("books.meta")).received,
  "Gemini event volume USD", gem.volume, "24h", gem.volume24h);
for (const c of gem.contracts) {
  const b = kal.find(b => b.ticker === kTicker(sides[c.ticker])).orderbook_fp;
  const y = b.yes_dollars?.at(-1), n = b.no_dollars?.at(-1);
  const kg = n && c.prices.buy?.no ? [1 - Number(n[0]), Number(c.prices.buy.no)] : null;
  const gk = y && c.prices.buy?.yes ? [Number(c.prices.buy.yes), 1 - Number(y[0])] : null;
  // One hundred pairs, indicative only until sizes on both venues are established.
  const net = pair => pair && (100 * (1 - pair[0] - pair[1]) - pair.reduce((s, p) => s + Math.ceil(700 * p * (1 - p) - 1e-9) / 100, 0));
  console.log(c.ticker, c.prices, "Kalshi YES/NO bids", y, n, "display-only net per 100", net(kg), net(gk));
}
console.log("Gemini depth", JSON.stringify(gem.contractOrderbooks ?? {}).slice(0, 900));
