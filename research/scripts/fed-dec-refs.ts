import { getEventBySlug } from "../src/venues/polymarket.js";
import { getEventMarkets } from "../src/venues/kalshi.js";
const k = await getEventMarkets("KXFEDDECISION-26DEC");
const p = await getEventBySlug("fed-decision-in-december-20260729232808632");
console.log([...k.map((m) => "kalshi:" + m.ticker), ...p!.markets.map((m) => "polymarket:" + m.yesTokenId)].join(","));
