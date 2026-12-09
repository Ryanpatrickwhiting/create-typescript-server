import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dayMs, eligible, snapshot } from "./selection.ts";

interface Program {
  id:string; market_ticker:string; incentive_type:string; period_reward:number; start_date:string; end_date:string;
  target_size_fp:string; discount_factor_bps:number; max_reward_per_account?:number;
}
const file = new URL("./periods.json", import.meta.url);
const tickers = new Set(eligible.map(r=>r.ticker));
async function collect() {
  const programs:Program[] = [];
  const cursors = new Set<string>();
  let cursor = "";
  let requests = 0;
  for (;;) {
    await sleep(1600);
    if (++requests>30) throw Error("Request budget exhausted");
    const path = "https://api.elections.kalshi.com/trade-api/v2/incentive_programs?status=active&limit=1000";
    const response = await fetch(path+(cursor?"&cursor="+encodeURIComponent(cursor):""), {
      headers:{"User-Agent":"research-readonly/1.0"}, redirect:"error", signal:AbortSignal.timeout(25_000)});
    const body = await response.text();
    if (response.status===429) {await sleep(6100);continue}
    if (!response.ok) throw Error("HTTP "+response.status);
    const page = JSON.parse(body);
    programs.push(...page.incentive_programs.filter((p:Program)=>tickers.has(p.market_ticker)&&p.incentive_type==="liquidity"));
    cursor = page.next_cursor??page.cursor??"";
    if (!cursor) break;
    if (cursors.has(cursor)) throw Error("Repeated cursor");
    cursors.add(cursor);
  }
  const data = {at:new Date().toISOString(),requests,programs};
  writeFileSync(file,JSON.stringify(data),{flag:"wx"});
  return data;
}
const data: {requests:number;programs:Program[]} = existsSync(file) ? JSON.parse(readFileSync(file,"utf8")) : await collect();
const taken = Date.parse(snapshot.takenAt);
let matched = 0, belowFull = 0, belowRemaining = 0, fullDaily = 0, omittedDaily = 0, caps = 0;
for (const r of eligible) {
  const ps = data.programs.filter(p=>p.market_ticker===r.ticker && Date.parse(p.start_date)<=taken && taken<Date.parse(p.end_date));
  const p = ps[0];
  const days = p ? (Date.parse(p.end_date)-Date.parse(p.start_date))/dayMs : 0;
  if (ps.length!==1 || Math.abs(p.period_reward/10_000/days-r.perDay)>1e-8) { omittedDaily+=r.rewardDay; continue }
  matched++;
  if (p.max_reward_per_account!==undefined) caps++;
  const full = days*r.rewardDay;
  if (full<1) belowFull++;
  if ((Date.parse(p.end_date)-taken)/dayMs*r.rewardDay<1) belowRemaining++;
  fullDaily += full<1?0:Math.floor(full*100)/100/days;
}
console.log({requests:data.requests,matched,belowFull,belowRemaining,fullDaily,omittedDaily,caps});
