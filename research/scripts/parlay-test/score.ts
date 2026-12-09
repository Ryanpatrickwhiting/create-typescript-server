import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  add, cuts, dayTotals, decide, fee, largest, MAKER, ratio, scope, SECOND_HALF, selectWindows,
  settlement, TAKER, totals, tradeTotals, unitValue, CUTOFF, FIRST_DAY, LAST_DAY,
  type Market, type Totals, type Trade,
} from "../../src/parlay/rules.js";
import type { Request, ResponseLog } from "./public.js";
import { cachedMarkets } from "./records.js";
import { file, lines, log, progressFile, read, save, size } from "./store.js";
import { loadTape } from "./tape.js";

const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const dates = selectWindows();
if (JSON.stringify(dates) !== JSON.stringify(read("windows.json"))) throw Error("Unexpected manifest");
const frozen = read<{sha256:string}>("rules.json").sha256;
if (digest(readFileSync(new URL("../../src/parlay/rules.ts",import.meta.url))) !== frozen) throw Error("Frozen rule mismatch");
const tape = loadTape(dates), markets = cachedMarkets();
const state = read<{total:number;complete:number;missing:number;error:string|null}>("stage-b.json");
if (state.error || state.missing || state.total !== state.complete || state.total !== markets.size ||
    markets.size !== tape.tickers.length || tape.tickers.some(t => !markets.has(t))) throw Error("Incomplete market join");
const sampleNames = ["all","inScope","outOfScope","unknownScope","unfinalized","missingSettlement","scored"] as const;
type Bucket = typeof sampleNames[number];
const sample = new Map(sampleNames.map(k => [k,{trades:0,contracts:0,premium:0,tickers:new Set<string>()}]));
function count(k: Bucket, ticker: string, q: number, premium: number) {
  const s = sample.get(k)!;
  s.trades++; s.contracts += q; s.premium += premium; s.tickers.add(ticker);
}
function accumulate(group: Map<string,Totals>, key: string, row: Totals) {
  if (!group.has(key)) group.set(key,totals());
  add(group.get(key)!,row);
}
interface Row { day: string; ticker: string; amounts: Totals; trade: Trade; market: Market; cash: number }
function withMargin(a: Totals) { return {...a,margin:a.premium > 0 ? a.net/a.premium : null}; }
const rows: Row[] = [], byMarket = new Map<string,Totals>();
const makerDays = new Map<string,Totals>(), freeDays = new Map<string,Totals>();
const groups = new Map<string,Map<string,Totals>>();
const scopes = {expected:0,fallback:0,unknown:0};
for (const market of markets.values()) {
  if (scope(market) === "unknown") scopes.unknown++;
  else if (market.expected_expiration_time) scopes.expected++;
  else scopes.fallback++;
}
for (const trade of tape.trades) {
  const ticker = trade.ticker, m = markets.get(ticker)!, q = Number(trade.count_fp), p = unitValue(trade.yes_price_dollars);
  if (!(q > 0 && Number.isFinite(q))) throw Error("Invalid quantity " + trade.trade_id);
  const premium = q*p, s = scope(m);
  count("all",ticker,q,premium);
  count(s === "in" ? "inScope" : s === "out" ? "outOfScope" : "unknownScope",ticker,q,premium);
  if (s !== "in") continue;
  if (m.status !== "finalized") { count("unfinalized",ticker,q,premium); continue; }
  const cash = settlement(m);
  if (cash === null) { count("missingSettlement",ticker,q,premium); continue; }
  count("scored",ticker,q,premium);
  const day = new Date(trade.created_time).toISOString().slice(0,10), amounts = tradeTotals(q,p,cash);
  rows.push({day,ticker,amounts,trade,market:m,cash});
  accumulate(byMarket,ticker,amounts);
  accumulate(makerDays,day,tradeTotals(q,p,cash,MAKER));
  accumulate(freeDays,day,tradeTotals(q,p,cash,0));
  for (const [key,val] of Object.entries(cuts(trade,m))) {
    if (!groups.has(key)) groups.set(key,new Map());
    accumulate(groups.get(key)!,val,amounts);
  }
}
const days = dayTotals(rows), primary = ratio(days.values());
const first = ratio([...days].filter(([d]) => d < SECOND_HALF).map(([,v]) => v));
const second = ratio([...days].filter(([d]) => d >= SECOND_HALF).map(([,v]) => v));
const scheduleDays = [...new Set(dates.map(w => w.day))];
const premiumIn = sample.get("inScope")!.premium;
const pendingFraction = premiumIn > 0 ? sample.get("unfinalized")!.premium / premiumIn : null;
const decision = decide(primary,first.margin,second.margin,pendingFraction,
  !sample.get("unknownScope")!.trades && !sample.get("missingSettlement")!.trades,scheduleDays.length);
function summarize(selected: Row[]) { return ratio(dayTotals(selected).values()); }
function exclusions(field: "net" | "premium") {
  const day = largest(days,field), market = largest(byMarket,field);
  return {day,market,dayAlone:summarize(rows.filter(x => x.day === day)),
    marketAlone:summarize(rows.filter(x => x.ticker === market)),withoutDay:summarize(rows.filter(x => x.day !== day)),
    withoutMarket:summarize(rows.filter(x => x.ticker !== market)),
    withoutBoth:summarize(rows.filter(x => x.ticker !== market && x.day !== day))};
}
const checks: Row[] = [];
// Illustrations only: earliest zero, full and fractional settlement, then fill
// any missing examples in chronological order. Never used for the decision.
const chronological = rows.slice().sort((a,b) => a.trade.created_time.localeCompare(b.trade.created_time) ||
  a.trade.trade_id.localeCompare(b.trade.trade_id));
for (const matches of [(v:number) => v === 0,(v:number) => v === 1,(v:number) => v > 0 && v < 1]) {
  const one = chronological.find(row => matches(row.cash));
  if (one) checks.push(one);
}
for (const row of chronological) {
  if (checks.length === 3) break;
  if (!checks.includes(row)) checks.push(row);
}
const requests = lines<Request>("requests.jsonl"), responses = lines<ResponseLog>("responses.jsonl");
if (requests.length !== responses.length || requests.some((r,i) => r.n !== i+1 || responses[i].n !== r.n))
  throw Error("Unpaired HTTP ledger");
const statuses: Record<string,number> = {};
for (const r of responses) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
const tapeRequests = requests.filter(r => r.path === "/markets/trades").length;
const diskChecks = [...readFileSync(progressFile,"utf8").matchAll(/requests-(\d+) free_bytes=(\d+)/g)]
  .map(m => ({request:Number(m[1]),bytes:Number(m[2])}));
const minSpacingMs = requests.slice(1).reduce((v,r,i) => Math.min(v,r.time-requests[i].time),Infinity);
const score = {
  decision, design:{firstDay:FIRST_DAY,secondHalf:SECOND_HALF,lastDay:LAST_DAY,cutoff:CUTOFF,days:scheduleDays.length,
    seed:"test-p-v1",blockHours:6,blocksPerDay:4,candidatesPerBlock:1080,widthSeconds:20,
    takerRate:TAKER,makerRate:MAKER,requestCap:8000,minSpacingMs:1100,retry429Ms:6000,
    byteLimit:200_000_000,diskFloorGiB:10,rulesSha256:frozen,windowsSha256:digest(readFileSync(file("windows.json")))},
  coverage:{windows:dates.length,completedWindows:tape.perWindow.length,markets:markets.size,
    pages:tape.pages,rawTapeRows:tape.raw,outside:tape.outside,duplicateTradeIds:tape.duplicateTrades,
    marketScopeField:scopes,probe:read("batch-probe.json"),stages:{A:tape.pages,B:state}},
  sample:Object.fromEntries([...sample].map(([k,{tickers,...v}]) => [k,{...v,markets:tickers.size}])),
  primary, halves:{first,second}, daily:Object.fromEntries(scheduleDays.map(d => [d,withMargin(days.get(d) ?? totals())])),
  fees:{taker:primary,maker:ratio(makerDays.values()),before:ratio(freeDays.values())},
  cuts:Object.fromEntries([...groups].map(([k,bins]) => [k,Object.fromEntries([...bins].sort(([a],[b]) => a.localeCompare(b))
    .map(([v,aggregate]) => [v,withMargin(aggregate)]))])),
  concentration:{byNet:exclusions("net"),byPremium:exclusions("premium")},
  handChecks:checks.map(({trade,market,cash,amounts}) => ({trade,market,cash,feePerContract:fee(Number(trade.yes_price_dollars)),amounts})),
  acquisition:{total:requests.length,tape:tapeRequests,markets:requests.length-tapeRequests,statuses,
    errors:responses.filter(r => r.error || r.status !== 200),minSpacingMs,
    startUtc:new Date(requests[0].time).toISOString(),endUtc:new Date(responses.at(-1)!.time).toISOString(),
    diskChecks,minCheckedBytes:Math.min(...diskChecks.map(c => c.bytes)),fetchedBytes:size()},
  windows:tape.perWindow,
};
save("score.json",score);
console.log(JSON.stringify(score));
log("score","complete verdict=" + decision.verdict);
