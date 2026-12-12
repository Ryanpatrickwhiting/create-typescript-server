import {existsSync,readFileSync,readdirSync} from "node:fs";
import {strict as assert} from "node:assert";
import {out,check} from "./public.js";
import {loadRows,fields} from "./r2-score.js";
import {daily} from "../../src/edgesearch/confirmation.js";
import type {Observation} from "../../src/edgesearch/information.js";
import {sec,type Bet} from "../../src/edgesearch/math.js";

const tape=loadRows<Observation>("E043","-quotes.ndjson");
const bets=loadRows<Bet>("E043","-bets.ndjson");
const byTicker=new Map(bets.map(b=>[b.ticker,b]));
assert.equal(bets.length,byTicker.size);
const previous=new Set(loadRows<Bet>("E042").map(b=>b.ticker));
const seen=new Set<string>();
for(const r of tape){
 assert(!seen.has(r.ticker)&&!previous.has(r.ticker));
 seen.add(r.ticker);
 assert.equal(r.open%3600,1800);
 assert.equal(r.open+120,r.at);
 assert.equal(r.t,r.at);
 assert.equal(r.signal.through,r.open-60);
 assert.equal(r.close,r.open+900);
 assert(r.x===-Number(r.signal.burstX)); // JSON serializes signed zero as zero.
 assert(r.date>="2025-10-01"&&r.date<="2026-12-08");
 if(r.ticker.startsWith("KXBTC"))assert(![1,7,13,19].includes(new Date(r.open*1000).getUTCHours()));
 const yes=Number(r.signal.burstX)<0;
 const price=Math.round(1e4*(yes?r.a:1-r.b))+100;
 const b=byTicker.get(r.ticker);
 if(b)assert(Math.abs(r.x)>=.02);
 if(Math.abs(r.x)+1e-12<.02||price>=1e4){assert(!b);continue;}
 assert(b&&b.side===(yes?"YES":"NO")&&b.outcome===(yes?r.y:1-r.y));
 const entry=price/1e4;
 const fee=Math.ceil(7*price*(1e4-price)/1e6)/1e4;
 const cash=(entry+fee)*Math.max(86400,r.paid-r.at)/(20*365*86400);
 assert(b.entry===entry&&b.fee===fee&&Math.abs(b.net-(b.outcome-entry-fee-cash))<1e-10);
 byTicker.delete(r.ticker);
}
assert.equal(byTicker.size,0);
console.log("E043 timing, separation, direction, cash, fees and net",tape.length,bets.length);
// Brier attribution on the registered Treasury correction, without a new fit or entry.
for(const level of [.01,.06]){
 const rows=loadRows<Observation>("E046","-signals.ndjson").filter(r=>r.date>="2026-11-10"&&r.x===level);
 const residual=rows.reduce((s,r)=>s+r.y-(r.b+r.a)/2,0)/rows.length;
 console.log("E046",level,rows.length,residual,2*level*residual-level**2);
}
for(const id of ["E014","E030","E045","E046","E047","E048","E049","E050","E051"]){
 if(!existsSync(fields(id,".json")))continue;
 const meta=JSON.parse(readFileSync(fields(id,".json"),"utf8"));
 const a=loadRows<Bet>(id).filter(r=>r.date>=meta.cut);
 const rows=loadRows<Observation>(id,"-signals.ndjson");
 assert.equal(new Set(rows.map(r=>r.event)).size,rows.length);
 assert(rows.every(r=>r.at===r.t));
 console.log(id,"first/last",rows[0]?.date,rows.at(-1)?.date,"later YES",a.filter(r=>r.side==="YES").length,
  "wins",a.filter(r=>r.outcome===1).length,"daily sums",JSON.stringify(daily(a)));
 if(id==="E051"){
  assert(meta.audit.training.length===36&&meta.audit.training.every((r:any)=>r.a[2]===0));
 }
 if(id==="E047"){
  const pairs=loadRows<{h:string;q:string;s:number;t:number;hour:number;quarter:number;end:number}>(id,"-fixings.ndjson");
  const byH=new Map(pairs.map(p=>[p.h,p]));
  const eligible=pairs.filter(p=>p.hour>=0&&p.quarter>=0);
  const invalid=eligible.filter(p=>p.hour!==p.quarter&&
   (p.hour===1?Math.round(p.s*1000)>=Math.round(p.t*1000)-1:Math.round(p.s*1000)<Math.round(p.t*1000)));
  assert.equal(eligible.length,meta.audit.settled);
  assert.equal(invalid.length,meta.audit.failures);
  for(const r of rows){
   const pair=byH.get(r.ticker)!;
   assert.equal(pair.hour,r.y);
   assert.equal(pair.q,r.signal.ticker);
   assert.equal(pair.end,r.t+600);
   const q=r.signal.quarter as {a:number;b:number;t:number};
   assert.equal(q.t,r.at);
   const gap=(q.a+q.b-r.a-r.b)/2;
   const step=Math.round(pair.t*1000)-Math.round(pair.s*1000);
   const expected=step===1?gap:step>1?Math.max(gap,0):Math.min(gap,0);
   assert(Math.abs(expected-r.x)<1e-9);
  }
  console.log("E047 implications",eligible.length,"violations",invalid.length);
 }
}
const logs=loadRows<{id:number;url?:string;host:string;start:string;free:number;used:number;status:number}>("R3-http");
const requests=logs.filter(r=>r.url);
const perHost=new Map<string,number>();
let gap=Infinity;
for(const [i,r] of requests.entries()){
 assert(i<6000&&r.id===i+1&&r.free>=10*1024**3&&r.used<300000000);
 const now=sec(r.start);
 gap=Math.min(gap,now-(perHost.get(r.host)??-Infinity));
 perHost.set(r.host,now);
}
assert(gap>=1.3);
const codes:Record<number,number>={};
for(const r of logs)if(r.status)codes[r.status]=(codes[r.status]??0)+1;
const tmp=readdirSync(out).filter(f=>f.endsWith(".tmp"));
console.log({requests:requests.length,codes,first:requests[0].start,last:requests.at(-1)!.start,gap,min:Math.min(...requests.map(r=>r.free)),peak:Math.max(...requests.map(r=>r.used)),...check(),tmp:tmp.length});
