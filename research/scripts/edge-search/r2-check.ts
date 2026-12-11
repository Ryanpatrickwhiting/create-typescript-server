import {readFileSync,readdirSync,statSync} from "node:fs";
import {join} from "node:path";
import {strict as assert} from "node:assert";
import {out} from "./public.js";
import {loadRows,fields,lines} from "./r2-score.js";
import {take,information,rest,restSummary,type Observation} from "../../src/edgesearch/information.js";
import {sec} from "../../src/edgesearch/math.js";

for(const f of readdirSync(out).filter(f=>/^E\d{3}-signals\.ndjson$/.test(f))){
 const id=f.slice(0,4);
 const rows=loadRows<Observation>(id,"-signals.ndjson");
 const s=JSON.parse(readFileSync(fields(id,".json"),"utf8"));
 const info=information(rows,s.cut);
 const {bets,...numbers}=take(rows,s.cut);
 assert.equal(lines(bets),readFileSync(fields(id,".jsonl"),"utf8"));
 assert.deepEqual(JSON.parse(JSON.stringify(info)),s.info);
 for(const [k,v] of Object.entries(numbers))assert.deepEqual(JSON.parse(JSON.stringify(v)),s[k]);
 for(const r of rows){
  assert(r.t<=r.at&&r.paid>=r.at&&r.open<=r.t&&r.at<r.close);
  assert(r.at-r.t<3600&&r.b>0&&r.a<1&&r.b<=r.a);
  assert(r.y===0||r.y===1);
 }
 if(readdirSync(out).includes(id+"-maker.ndjson")){
  const filled=loadRows<ReturnType<typeof rest>>(id,"-maker.ndjson");
  const late=bets.filter(b=>b.date>=s.cut);
  assert.equal(filled.length,late.length);
  for(const [i,r] of filled.entries()){
   const check=rest(late[i],r.hit?[r.hit]:[]);
   for(const [k,v] of Object.entries(check))assert.deepEqual(r[k as keyof typeof r],v);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(restSummary(filled))),JSON.parse(readFileSync(fields(id,"-maker.json"),"utf8")));
 }
 console.log(id,JSON.stringify([info.fit,info.weight,info.gain.n,info.raw,info.adjusted,info.gain.mean,info.gain.se,s.early.n,s.early.mean,
  s.late.n,s.late.dates,s.late.mean,s.late.se,s.late.t,s.late.clusterT,s.late.width,s.drag,s.late.netUSD,s.peak,s.maxAge]));
}
const logs=loadRows<{id:number;url?:string;host:string;start:string;free:number;used:number;status:number}>("R2-http");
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
const n=readdirSync(out).reduce((sum,f)=>sum+statSync(join(out,f)).size,0);
console.log({requests:requests.length,codes,first:requests[0].start,last:requests.at(-1)!.start,gap,min:Math.min(...requests.map(r=>r.free)),peak:Math.max(...requests.map(r=>r.used)),n});
