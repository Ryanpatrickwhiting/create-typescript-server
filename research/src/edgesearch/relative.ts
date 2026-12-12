import {sec,date,type Market,type Plan,type Quote} from "./math.js";
import type {Observation} from "./information.js";

type Point={time:number;paid:number;v:number;ticker:string};
const cap=(x:number,limit:number)=>Math.min(limit,Math.max(-limit,x));
export const spreadCut="2026-11-10";
export function source(r:Observation):Plan{
 const {ticker,event,y,open,paid,close}=r;
 const m={ticker,event,y,open,paid,close,expected:0,rules:"",kind:"",x:NaN,value:""};
 return {at:r.at,d:r.date,m,signal:{}};
}
export function matched(r:Observation){
 const [a,b]=r.signal.two as Point[],[c,d]=r.signal.five as Point[];
 if(a.time!==c.time||b.time!==d.time||a.time-b.time!==900||
   [a,b,c,d].some(p=>!(p.paid<r.at&&p.time<=p.paid&&p.v>0)))return;
 return {dy:100*(a.v-b.v),dz:100*(c.v-d.v),two:[a,b],five:[c,d]};
}
export function curve(rows:Observation[]){
 const panel=rows.flatMap(r=>{
  const data=matched(r);
  return data?[{r,...data}]:[];
 });
 const early=panel.filter(({r})=>r.at<sec(spreadCut));
 const denom=early.reduce((s,p)=>s+p.dz*p.dz,0);
 if(!denom)throw Error("no slope");
 const beta=early.reduce((s,p)=>s+p.dy*p.dz,0)/denom;
 const plans=panel.map(({r,dy,dz,two,five})=>({...source(r),signal:{two,five,dy,dz,beta,x:cap(.04*(beta*dz-dy),.12)}}));
 return {plans,beta,training:early.length};
}
export function metals(rows:Observation[],silver:Market[],gold:Map<number,{a:number;b:number}>){
 const index=new Map(silver.filter(m=>m.kind==="greater_or_equal"&&m.x>0&&m.close-m.open===900).map(m=>[m.open,m]));
 const plans:Plan[]=[];
 for(const r of rows){
  if(date(r.at)>"2026-12-08")continue;
  const start=r.at-300;
  const s0=index.get(start-1800),s1=index.get(start);
  const g0=gold.get(start-1800),g1=gold.get(start);
  if(!s0||!s1||!g0||!g1)continue;
  if(s1.x!==r.signal.target||s1.ticker!==r.signal.ticker||start%3600!==2700)throw Error("target mismatch");
  if(![g0,g1].every(q=>q.b>0&&q.a>=q.b))continue;
  const goldBp=10000*Math.log((g1.a+g1.b)/(g0.a+g0.b)),silverBp=10000*Math.log(s1.x/s0.x);
  const x=cap(.01*(goldBp-silverBp/2),.10);
  plans.push({...source(r),signal:{start,s0:s0.x,s1:s1.x,prior:s0.ticker,current:s1.ticker,g0,g1,goldBp,silverBp,x,strike:r.signal.strike}});
 }
 return plans;
}
export function reused(rows:Observation[],plans:Plan[]){
 const ticks=new Set(plans.map(p=>p.m.ticker));
 const q=new Map<string,Quote>();
 for(const {t,a,b,ticker,at} of rows)if(ticks.has(ticker)){
  if(t!==at)throw Error("missing close");
  q.set(ticker,{t,a,b});
 }
 return q;
}
