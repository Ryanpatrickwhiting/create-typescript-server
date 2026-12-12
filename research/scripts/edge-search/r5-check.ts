// Offline, without imports from collection code that can trigger a fetch.
import {existsSync,readFileSync,readdirSync,statSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
import {out} from "./public.js";
import {loadRows,fields,lines} from "./r2-score.js";
import {calibration,racing,insurance,protection,selectOne} from "../../src/edgesearch/calibration.js";
import {groups,sec,mid,type Bet} from "../../src/edgesearch/math.js";
import {joint,roundBin} from "../../src/edgesearch/demand.js";
import {hazard} from "../../src/edgesearch/seismic.js";
import {take,information,rest,restSummary,type Observation} from "../../src/edgesearch/information.js";
import {slope,settleFlows,cut as metalCut,type flows} from "../../src/edgesearch/metalFlow.js";
const partial=process.argv.includes("--partial");
const approx=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-9,a+" "+b);
const same=(x:unknown,y:unknown)=>assert.deepEqual(JSON.parse(JSON.stringify(x)),y);
const meta=(id:string)=>JSON.parse(readFileSync(fields(id,".json"),"utf8"));
const logs=["R5-http","R5-events-http","R5-metal-http","R5-usgs-http"].map(id=>loadRows<any>(id));
const calls=logs.flatMap(a=>a.filter(r=>r.url)).sort((a,b)=>a.start.localeCompare(b.start));
const host=new Map<string,number>();
let min=Infinity;
for(const r of calls){
 const t=sec(r.start);
 assert(!/yahoo\.com|bitnomial\.com|sec\.gov|KXNHL|api[_-]?key/i.test(r.url));
 assert.ok(["api.elections.kalshi.com","external-api.kalshi.com","docs.kalshi.com","earthquake.usgs.gov","www.usgs.gov"].includes(r.host));
 min=Math.min(min,t-(host.get(r.host)??0));host.set(r.host,t);
}
const sizes=readdirSync(out,{recursive:true,encoding:"utf8"});
const temp=sizes.filter(f=>f.startsWith("R5-")&&f.endsWith(".tmp"));
const used=sizes.reduce((s,f)=>s+(statSync(join(out,f),{throwIfNoEntry:false})?.size??0),0);
const guard={requests:calls.length,sources:logs.map(a=>a.filter(r=>r.url).length),minGap:min,
 first:calls[0].start,last:calls.at(-1).start,free:Math.min(...calls.map(r=>r.free)),max:Math.max(...calls.map(r=>r.used)),used,temporary:temp.length};
assert(min>=1.3&&guard.free>=10*1024**3&&Math.max(used,guard.max)<300000000&&calls.length<=6000);
if(!partial)assert.equal(temp.length,0);
console.log(guard);
for(const a of logs){
 const end=new Map(a.filter(r=>r.end).map(r=>[r.id,r.status]));
 const req=a.filter(r=>r.url);
 req.forEach((r,i)=>assert.equal(i+1,r.id));
 console.log("missing",req.filter(r=>!end.has(r.id)).map(r=>r.id),"non-200",[...end].filter(([_,s])=>s!==200));
}
for(const id of ["E069","E070","E071","E072","E073","E074","E075","E079"]){
 if(!existsSync(fields(id,".json"))){assert(partial);continue}
 const s=meta(id),a=loadRows<Observation>(id,"-signals.ndjson");
 const bets=loadRows<Bet>(id),result=take(a,s.cut);
 same(information(a,s.cut),s.info);same(result.early,s.early);same(result.late,s.late);
 assert.equal(lines(result.bets),lines(bets));
 assert.equal(groups(a,r=>r.event).size,a.length);
 for(const r of a){
  assert(r.at===r.t&&r.open<=r.at&&r.at<r.close&&r.paid>r.at);
  const v:any=r.signal;
  if(id==="E071"){
   assert(v.paid<r.at&&r.at-v.paid<=14*86400&&v.prior.split("-")[2]===r.ticker.split("-")[2]);
   approx(r.x,v.prev?-.04:0);
  }
  if(id==="E070")approx(r.x,joint(mid(v.a.q),mid(v.b.q),v.correction)-mid(r));
 }
 if(id==="E069"||id==="E072"||id==="E079"){
  const p=loadRows<Observation>(id,"-panel.ndjson");
  if(id==="E069"){
   const c=calibration(p,s.cut);
   same(c.audit,s.audit.calibration);same(c.selected,a);same(c.panel,p);
   for(const g of groups(p,r=>r.date<s.cut?"early":"late").values()){
    console.log("words",g[0].date,[...groups(g,r=>r.ticker.split("-")[0].replace(/^KXEARNINGSMENTION.*$/,"Earnings"))]
     .map(([k,u])=>[k,u.length,groups(u,r=>r.event).size]));
   }
  }else{
   same(selectOne(p,r=>r.date),a);same(information(p,s.cut),s.audit.panel);
   if(id==="E072")for(const r of p)approx(r.x,roundBin(Number(r.signal.low),Number(r.signal.high))?-.04:0);
   if(id==="E079"){
    const cells=meta("E079-maxima").intervals[10].cells;
    for(const r of p)same(hazard(cells,Number(r.signal.threshold),Boolean(r.signal.inclusive),r),r.signal);
   }
  }
 }
 if(id==="E073")same(racing(loadRows("E068","-signals.ndjson")),a);
 if(id==="E074")same(insurance(loadRows("E047","-signals.ndjson")),a);
 if(id==="E075")same(protection(a),a);
 if(existsSync(fields(id,"-maker.json"))){
  const {daily,...r}=meta(id+"-maker");
  const z=loadRows<ReturnType<typeof rest>>(id,"-maker.ndjson");
  const active=bets.filter(b=>b.date>=s.cut);
  assert.equal(active.length,z.length);
  same(restSummary(z),r);
  for(const [i,row] of z.entries()){
   const fill=rest(active[i],row.hit?[row.hit]:[]);
   for(const k of ["size","fee","cash","net","dollars"] as const)approx(fill[k],row[k]);
  }
  console.log(id,"rest",r,daily);
 }
 console.log(id,s.info.gain,s.late,s.days);
}
for(const id of ["E076","E077","E078"] as const){
 if(!existsSync(fields(id,".json"))){assert(partial);continue}
 const r=loadRows<ReturnType<typeof flows>["rows"][number]>(id,"-perp.ndjson");
 const s=meta(id),z=settleFlows(id,r);
 same(slope(r.filter(r=>r.date>=metalCut)),s.info);
 same(z.early,s.early);same(z.late,s.late);
 assert.equal(lines(z.bets),readFileSync(fields(id,"-bets.ndjson"),"utf8"));
 for(const b of r){
  const v:any=b.signal;
  const ret=(a:any,c:any)=>1e4*Math.log(mid(c)/mid(a));
  approx(b.x,id==="E076"?v.rate*1e4:id==="E077"?ret(v.pre2,v.end2)-ret(v.before,v.end):ret(v.before,v.end));
  for(const l of b.legs)assert(l.q.t===b.at&&l.z.t===b.until);
  approx(b.outcome,b.legs.reduce((z,l,i)=>z+(i?-1:1)*ret(l.q,l.z),0));
  if(id==="E078"){
   const w=v.widths.slice(0,30).sort((x:number,y:number)=>x-y);
   approx(v.base,(w[14]+w[15])/2);
   approx(v.peak,Math.max(...v.widths.slice(30)));
  }
 }
 console.log(id,s.info,s.late);
}
