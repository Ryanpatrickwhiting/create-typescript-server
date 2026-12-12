import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync,statSync} from "node:fs";
import {join} from "node:path";
import {out} from "./public.js";
import {fields,loadRows,lines} from "./r2-score.js";
import {information,take,restSummary,rest,type Observation} from "../../src/edgesearch/information.js";
import {groups,sec,stats,mid,day,type Bet} from "../../src/edgesearch/math.js";
import {compare,contentSignal} from "../../src/edgesearch/documents.js";
import {setStrength} from "../../src/edgesearch/pairedSports.js";
import {curve} from "../../src/edgesearch/relative.js";
import {orthant} from "../../src/edgesearch/race.js";
import {paired} from "../../src/edgesearch/pairedScore.js";

const read=(f:string)=>JSON.parse(readFileSync(fields(f,".json"),"utf8"));
const approx=(x:number,y:number)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+" vs "+y);
const equal=(a:unknown,b:unknown)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b);
const cap=(v:number,limit:number)=>Math.min(limit,Math.max(-limit,v));
const logs=["R4-http","R4-sources-http"].map(f=>loadRows<any>(f));
const {series,overrides}=read("R4-metadata");
assert.deepEqual(overrides.event_fee_changes,[]);
const fees=new Map<string,{fee_type:string;fee_multiplier:number}>(series.map((s:any)=>[s.ticker,s]));
const incomplete:string[]=[];
const starts=logs.flatMap((rows,idx)=>{
 const a=rows.filter(r=>r.url);
 const returned=new Set(rows.filter(r=>r.end).map(r=>r.id));
 for(const [i,r] of a.entries()){
  assert(i+1===r.id&&r.free>=10*1024**3&&r.used<300000000);
  if(!returned.has(r.id))incomplete.push((idx?"S":"K")+r.id);
 }
 return a;
}).sort((a,b)=>a.start.localeCompare(b.start));
let gap=Infinity;
const perHost=new Map<string,number>(),codes:Record<number,number>={};
for(const r of starts){
 const t=sec(r.start);
 assert(!/(?:bitnomial\.com|sec\.gov|yahoo\.com|KXNHL|api[_-]?key)/i.test(r.url));
 gap=Math.min(gap,t-(perHost.get(r.host)??-Infinity));perHost.set(r.host,t);
}
for(const r of logs.flat())if(r.status)codes[r.status]=(codes[r.status]??0)+1;
assert(gap>=1.3&&starts.length<=6000);
const sizes=readdirSync(out,{recursive:true,encoding:"utf8"});
const bytes=sizes.reduce((s,f)=>s+statSync(join(out,f)).size,0);
const temporary=sizes.filter(f=>f.endsWith(".tmp")).length;
console.log({requests:starts.length,codes,incomplete,first:starts[0].start,last:starts.at(-1)?.start,gap,minimum:Math.min(...starts.map(x=>x.free)),peak:Math.max(...starts.map(x=>x.used)),bytes,temporary});
if(!process.argv.includes("--partial"))assert.equal(temporary,0);
const fmt=(x:number,n=3)=>Number.isFinite(x)?x.toFixed(n):"—";
const table=[];
for(const id of ["E052","E053","E057","E058","E059","E060","E061","E062","E063","E068"]){
 if(!existsSync(fields(id,".json"))){assert(process.argv.includes("--partial"));continue}
 const s=read(id),cut=s.cut;
 const obs=loadRows<Observation>(id,"-signals.ndjson"),bets=loadRows<Bet>(id);
 const res=take(obs,cut);
 assert.equal(lines(res.bets),lines(bets));
 equal(res.early,s.early);equal(res.late,s.late);equal(information(obs,cut),s.info);
 assert.equal(new Set(obs.map(x=>x.event)).size,obs.length);
 const panel=existsSync(fields(id,"-panel.ndjson"))?loadRows<Observation>(id,"-panel.ndjson"):undefined;
 if(panel){
  equal(information(panel,cut),s.audit.panel);
  console.log(id,"panel",s.audit.panel,paired(panel,cut));
  const byDate=groups(panel,x=>x.date);
  for(const r of obs)assert(Math.abs(r.x)>=Math.max(...byDate.get(r.date)!.map(x=>Math.abs(x.x)))-1e-10);
  assert.equal(new Set(obs.map(r=>r.date)).size,obs.length);
 }
 for(const r of panel??obs){
  const fee=fees.get(r.ticker.split("-")[0]);
  assert(fee?.fee_type==="quadratic"&&fee.fee_multiplier===1);
  assert(r.open<=r.t&&r.t===r.at&&r.close>r.at&&r.at<r.paid&&r.b>0&&r.b<=r.a&&r.a<1);
  const z:any=r.signal;
  if(id==="E052"||id==="E057"){
   approx(r.x,contentSignal(z.n));assert.equal(r.at,z.t+600);assert(r.at<z.call);
  }
  if(id==="E058"){
   const seen=new Set();
   assert(r.at<z.call&&z.panel.length>=3);
   let n=1;
   for(const p of z.panel){
    const firm=p.ticker.split("-")[0];
    assert(!seen.has(firm)&&firm!==r.ticker.split("-")[0]&&p.paid<r.at&&p.paid>=r.at-60*day);
    n+=p.y;seen.add(firm);
   }
   approx(n/(2+seen.size)-mid(r),r.x);
  }
  if(id==="E059")approx(r.x,cap(.04*(z.beta*z.dz-z.dy),.12));
  if(id==="E060"){
   assert.equal(z.start,r.at-300);
   approx(r.x,cap(100*(Math.log(mid(z.g1)/mid(z.g0))-.5*Math.log(z.s1/z.s0)),.1));
  }
  if(id==="E053"){
   const hits=z.sample.filter((p:any)=>p.delta*z.days/p.days+z.total>Math.round(z.strike*100)+1+1e-9).length;
   assert(z.when<=r.at-3600&&z.sample.every((p:any)=>p.d<"2025-01-01"));
   approx(r.x,(1+hits)/(2+z.sample.length)-mid(r));
  }
  if(id==="E061"){
   assert(z.states>=20&&z.paid<r.at);
   assert.equal(z.cell,Number(z.own-z.med>=1)+2*Number(z.med<0));
   const cell=s.audit.cells[z.cell];
   assert.equal(z.n,cell.n);
   approx(z.p,(1+cell.hits)/(2+cell.n));
   approx(r.x,z.p-mid(r));
  }
  if(id==="E062"){assert(z.q.t===r.at&&z.r.t===r.at);approx(r.x,Math.max(0,mid(z.q)+mid(z.r)-1-mid(r)))}
  if(id==="E063"){assert(z.q.t===r.at);approx(r.x,setStrength(mid(z.q))-mid(r))}
  if(id==="E068"){assert(z.n>=900&&z.through===r.at-60&&r.open===r.at-360);approx(r.x,orthant(z.threshold,z.l)-mid(r))}
 }
 if(id==="E052"){
  const words=loadRows<any>(id,"-words.ndjson");
  equal(compare(words),s.audit.change);
  equal(compare(words.filter(w=>w.d>=cut)),s.audit.lateChange);
  // Post-screen availability audit only. Compare price movements in the
  // same terms at each horizon without using payouts or altering decisions.
  const common=words.filter(w=>w.d>=cut&&w.mids.slice(0,4).every(Number.isFinite))
    .map(w=>({...w,y:-1}));
  console.log(id,"matched quote changes",compare(common).slice(0,3).map(c=>[c.pairs,c.diff.n,c.diff.mean,c.diff.se]));
 }
 if(id==="E059")approx(curve(loadRows("E046","-signals.ndjson")).beta,s.audit.beta);
 const later=bets.filter(r=>r.date>=cut);
 const daily=stats([...groups(later,r=>r.date).values()].map(a=>a.reduce((v,b)=>v+100*b.net,0)));
 const maker=fields(id,"-maker.ndjson");
 if(["E052","E053","E061"].includes(id)&&s.info.gain.mean>0&&later.length&&!process.argv.includes("--partial"))assert(existsSync(maker));
 if(existsSync(maker)){
  const rows=loadRows<ReturnType<typeof rest>>(id,"-maker.ndjson");
  assert.equal(rows.length,later.length);
  for(const [i,row] of rows.entries()){
   const b=later[i];
   b.signal.close=Math.min(Number(b.signal.close),Number(b.signal.call??Infinity));
   const check=rest(b,row.hit?[row.hit]:[]);
   for(const [k,v] of Object.entries(check))assert.deepEqual(v,(row as any)[k]);
  }
  equal(restSummary(rows),read(id+"-maker"));
  console.log(id,"maker",restSummary(rows));
 }
 const {gain,fit,weight}=s.info;
 const g=paired(obs,cut);
 const {early,late}=s;
 console.log(id,JSON.stringify({first:obs[0]?.date,last:obs.at(-1)?.date,fit,weight,quoteDates:g.dates,dailyT:daily.t,peak:s.peak,drag:s.drag}));
 table.push([id,cut,gain.n,fmt(gain.mean,6),fmt(gain.se,6),fmt(g.se,6),early.n+" / "+fmt(early.mean),
  late.n+" / "+late.dates,fmt(s.drag),fmt(late.mean),fmt(late.se),fmt(late.t,2),fmt(daily.t,2)]);
}
for(const row of table)console.log("|"+row.join("|")+"|");
