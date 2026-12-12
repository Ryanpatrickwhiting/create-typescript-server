import {date,sec,day,mean,nearest,groups,type Market,type Plan} from "./math.js";
export interface Report {d:string;when:number;total:number;wet:boolean}
export function editions(body:string,pil:string){
 const first=new Map<string,Report>();
 const amount=(s:string)=>s==="T"?0:Math.round(Number(s)*100);
 const parts=body.split(/\x01/);
 for(const text of parts){
  const head=text.match(/\bCD\w{4}\s+\w{4}\s+(\d\d)(\d\d)(\d\d)([^\n]*)\n\s*(CLI[A-Z]{3})/);
  if(!head||head[5]!==pil||/CC[A-Z]/.test(head[4])||/CORRECT/.test(text.slice(0,360)))continue;
  const summary=text.match(/CLIMATE SUMMARY FOR\s+([A-Z]+ \d{1,2} \d{4})/);
  const rain=text.match(/PRECIPITATION \(IN\)\s+YESTERDAY\s+(T|\d+\.\d+)\s[^\n]*\n\s*MONTH TO DATE\s+(T|\d+\.\d+)\s/);
  if(!summary||!rain)continue;
  const t=sec(summary[1]+" 00:00 UTC");
  if(!Number.isFinite(t)||Number(date(t+day).slice(-2))!==Number(head[1]))continue;
  const when=t+day+Number(head[2])*3600+Number(head[3])*60;
  const d=date(t);
  if((first.get(d)?.when??Infinity)>when)first.set(d,{d,when,total:amount(rain[2]),wet:amount(rain[1])>0});
 }
 return [...first.values()].sort((a,b)=>a.when-b.when);
}
export const cities:Record<string,string>={CHI:"ORD",NYC:"NYC",SEA:"SEA",MIA:"MIA",DEN:"DEN",ATL:"ATL",LAX:"LAX",SFO:"SFO",PHX:"PHX",BOS:"BOS",MIN:"MSP",AUS:"AUS"};
const season=(d:string)=>Math.floor((Number(d.slice(5,7))%12)/3);
const lastDay=(d:string)=>date(Date.UTC(Number(d.slice(0,4)),Number(d.slice(5,7)),0)/1000);
export function rainPlans(reports:Report[],markets:Market[]){
 const byDate=new Map(reports.map(r=>[r.d,r]));
 const full=reports.flatMap(r=>{
  if(r.d.slice(-2)!=="21"||r.d<"2018-01-01"||r.d>"2024-12-31")return [];
  const last=byDate.get(lastDay(r.d));
  if(!last)return [];
  return [{d:r.d,season:season(r.d),wet:r.wet,days:Number(last.d.slice(-2))-21,delta:Math.max(0,last.total-r.total)}];
 });
 const plans:Plan[]=[];
 for(const [event,ms] of groups(markets,m=>m.event)){
  const mth=event.split("-")[1].match(/^(\d\d)([A-Z]{3})$/);
  if(!mth)continue;
  const t=sec("21 "+mth[2]+" 20"+mth[1]+" 00:00 UTC");
  const d=date(t),at=t+day+19*3600;
  const r=byDate.get(d);
  if(!r||d<"2025-01-01"||d>"2026-11-30"||r.when>at-3600)continue;
  const a=full.filter(x=>x.season===season(d)),b=a.filter(x=>x.wet===r.wet);
  const sample=b.length>=5?b:a;
  if(sample.length<5)continue;
  const days=Number(lastDay(d).slice(-2))-21;
  const tails=sample.map(x=>x.delta*days/x.days);
  const m=nearest(ms,at,(r.total+mean(tails))/100);
  if(!m)continue;
  const hits=tails.filter(x=>x+r.total>Math.round(m.x*100)+1+1e-9).length;
  plans.push({m,d,at,signal:{...r,days,sample,hits,strike:m.x,p:(1+hits)/(sample.length+2)}});
 }
 return {plans,training:full.length};
}
