import { existsSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { portfolio, eligible } from "./selection.ts";

const destination = new URL("./live.json", import.meta.url);
if (existsSync(destination)) throw Error("This collection already exists.");
const base = "https://api.elections.kalshi.com/trade-api/v2";
let requests = 0;
let lastEnd = 0;
async function get(path: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(Math.max(0, lastEnd + 1600 - Date.now()));
    if (requests >= 100) throw Error("Local request budget exhausted");
    requests++;
    const response = await fetch(base + path, { headers: { "User-Agent": "research-readonly/1.0" },
      redirect: "error", signal: AbortSignal.timeout(30_000) });
    const body = await response.text();
    lastEnd = Date.now();
    console.log(requests, new Date(lastEnd).toISOString(), path.split("?")[0], response.status);
    if (response.status === 429) { await sleep(6100); continue; }
    if (!response.ok) throw Error("HTTP " + response.status + " " + body.slice(0, 120));
    return JSON.parse(body);
  }
  throw Error("Request retries exhausted");
}
const wanted = new Set([...portfolio, ...eligible.slice(0, 20)].map(r => r.ticker));
const query = new URLSearchParams([...wanted].map(t => ["tickers", t]));
const books = (await get("/markets/orderbooks?" + query)).orderbooks;
const bookTime = new Date().toISOString();
const markets = (await get("/markets?limit=1000&tickers=" + [...wanted].map(encodeURIComponent).join(","))).markets;
const programs = [];
const cursors = new Set<string>();
let cursor = "";
let activeListingRows = 0;
do {
  const page = await get("/incentive_programs?status=active&limit=1000" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
  if (!Array.isArray(page.incentive_programs)) throw Error("Unexpected listing");
  activeListingRows += page.incentive_programs.length;
  programs.push(...page.incentive_programs.filter((p: {market_ticker:string}) => wanted.has(p.market_ticker)));
  cursor = page.next_cursor ?? page.cursor ?? "";
  if (cursor && cursors.has(cursor)) throw Error("Repeated cursor");
  cursors.add(cursor);
} while (cursor);
const paidExample = (await get("/incentive_programs?status=paid_out&limit=1")).incentive_programs;
const event = (await get("/events/KXSEXYMAN-27")).event;
writeFileSync(destination, JSON.stringify({bookTime, endedAt:new Date().toISOString(), requests,
  activeListingRows, books, markets, programs, paidExample, event}), {flag:"wx"});
console.log({requests, activeListingRows, books:books.length, markets:markets.length, programs:programs.length});
