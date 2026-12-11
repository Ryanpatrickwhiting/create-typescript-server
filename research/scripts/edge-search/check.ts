// Offline. Recompute from the side quotes alone before relying on the stored net.
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {out,check} from "./public.js";
import {verify} from "./run.js";
import type {Bet} from "../../src/edgesearch/math.js";

const lines=(s:string)=>readFileSync(join(out,s),"utf8").split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x));
const ledger=lines("R1-http.jsonl");
const starts=ledger.filter(x=>x.url);
const last=new Map<string,number>();
let gap=Infinity;
const codes:Record<string,number>={};
for(const [i,r] of starts.entries()){
 assert.equal(r.id,i+1);
 const t=Date.parse(r.start),prev=last.get(r.host);
 if(prev!==undefined)gap=Math.min(gap,t-prev);
 last.set(r.host,t);
}
for(const r of ledger)if(r.status)codes[r.status]=(codes[r.status]??0)+1;
assert(starts.length<=6000&&gap>=1300&&starts.every(r=>r.free>=10*1024**3));
console.log({requests:starts.length,codes,first:starts[0].start,last:starts.at(-1).start,
 minIntervalMs:gap,minFree:Math.min(...starts.map(r=>r.free)),maxAtStart:Math.max(...starts.map(r=>r.used)),...check()});
for(const file of readdirSync(out).filter(x=>/^E00[1-9]\.jsonl$/.test(x)).sort()){
 const id=file.slice(0,4),bets:Bet[]=lines(file);
 const s=verify(id,bets),report=JSON.parse(readFileSync(join(out,id+".json"),"utf8"));
 assert.deepEqual(JSON.parse(JSON.stringify(s)),{early:report.early,late:report.late});
 const moves:[number,number][]=[];
 let maxDelay=0;
 for(const b of bets){
  const units=Math.round(10000*(b.side==="YES"?b.a:1-b.b))+100;
  const price=units/10000;
  const fee=Number((7n*BigInt(units)*BigInt(10000-units)+999999n)/1000000n)/10000;
  const cash=(price+fee)*Math.max(86400,b.paid-b.at)/(365*86400*20);
  assert.equal(price,b.entry);
  assert.equal(fee,b.fee);
  assert(Math.abs(cash-b.cash)<1e-10);
  assert(Math.abs(b.net-(b.outcome-price-fee-cash))<1e-10);
  assert(b.at>=b.t&&b.at<=b.paid);
  maxDelay=Math.max(maxDelay,(b.at-b.t)/60);
  moves.push([b.at,100*(price+fee)],[b.paid,-100*(price+fee)]);
 }
 let locked=0,peak=0;
 for(const [,change] of moves.sort(([a,v],[b,w])=>a-b||w-v)){
  locked+=change;
  peak=Math.max(peak,locked);
 }
 console.log(id,bets.length,"rows",s.late.n,"later. Mean, SE, t, clustered t, peak USD, oldest quote min",
  ...[s.late.mean,s.late.se,s.late.t,s.late.clusterT,peak,maxDelay].map(x=>x.toFixed(4)));
}
