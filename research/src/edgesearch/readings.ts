import {date,day,sec,groups,mean,openAt,type Market,type Plan} from "./math.js";
import {dated} from "./calendar.js";
import {medianDistinct} from "./gas.js";

type Bench={d:string;v:number[]};
export type Line=Market & {label:string;cap:number};
export type Estimate={project:number;[key:string]:unknown};
export const byDay=(rows:Market[])=>groups(rows,m=>dated(m.event));
export function released(rows:Market[],before:number){
 const a=rows.filter(m=>m.paid<before&&m.y>=0).map(m=>Number(m.value.replace(/[,$%]/g,""))).filter(x=>Number.isFinite(x)&&x>0);
 return medianDistinct(a);
}
export function line(m:Line){
 if(["greater","greater_or_equal"].includes(m.kind)&&Number.isFinite(m.x))return m;
 const hit=!m.kind&&/^Above\s+\$?([\d,.]+)/i.exec(m.label);
 if(hit)return {...m,kind:"greater",x:Number(hit[1].replaceAll(",",""))};
}
export function targetLine(rows:Line[],at:number,value:number){
 return rows.map(line).filter((m):m is Line=>!!m&&openAt(m,at)&&Number.isFinite(m.x))
  .sort((a,b)=>Math.abs(a.x-value)-Math.abs(b.x-value)||a.ticker.localeCompare(b.ticker))[0] as Line|undefined;
}
export function mortgage(t:number,a:Bench[]){
 const prev=a.slice().reverse().find(b=>sec(b.d)<=t-4*day&&sec(b.d)>=t-10*day&&b.v[1]>0);
 const window=(i:number)=>a.filter(b=>b.v[0]>0&&sec(b.d)>=t-(7+i)*day&&sec(b.d)<=t-(2+i)*day);
 const cur=window(0),lag=window(7);
 if(!prev||Math.min(cur.length,lag.length)<3)return;
 const avg=(s:Bench[])=>mean(s.map(b=>b.v[0]));
 return {prev:prev.d,rate:prev.v[1],current:avg(cur),prior:avg(lag),project:prev.v[1]+avg(cur)-avg(lag)};
}
export function repo(t:number,a:Bench[]){
 const b=a.slice().reverse().find(r=>sec(r.d)<=t-3*day&&sec(r.d)>=t-7*day&&r.v[0]>0&&r.v[1]>0);
 if(!b)return;
 let obs=t-day;
 while([0,6].includes(new Date(obs*1000).getUTCDay()))obs-=day;
 const turn=Number(date(obs).slice(-2))>=29;
 return {stamp:b.d,sofr:b.v[0],bgcr:b.v[1],obs:date(obs),turn,project:(b.v[0]+b.v[1])/2+(turn ? .02 : 0)};
}
export function retail(t:number,a:Bench[],history:Map<string,Market[]>){
 if(new Date(t*1000).getUTCDay()!==1)return;
 const price=(i:number)=>released(history.get(date(t-i*day))??[],t-3*day+18*3600);
 const eia=(i:number)=>a.find(r=>sec(r.d)===t-i*day)?.v[0]??NaN;
 const p=price(7),q=price(14),e=eia(7),f=eia(14);
 if(!(p>0&&q>0&&e>0&&f>0))return;
 return {p,q,e,f,project:p+((e-p)-(f-q))/2};
}
export function traffic(t:number,v:Map<number,number>){
 const past=(n:number)=>v.get(t-n*day)??NaN;
 const total=(k:number)=>[4,5,6,7].reduce((s,n)=>s+past(k+n),0);
 const recent=total(0),older=total(7);
 const project=past(7)*recent/older;
 if(Number.isFinite(project)&&older>0)return {weekday:past(7),recent,older,project};
}
export function empirical(errors:number[],project:number,strike:number,inclusive:boolean){
 const n=errors.filter(e=>inclusive?project+e>=strike-1e-9:project+e>strike+1e-9).length;
 return (1+n)/(2+errors.length);
}
export function readings(ms:Line[],cut:string,offset:number,project:(t:number)=>Estimate|undefined,tsa?:Map<number,number>){
 const plans:Plan[]=[],errors:number[]=[];
 const first=sec(cut)+Math.min(0,offset);
 for(const [d,rows] of groups(ms,m=>dated(m.event))){
  if(!d||d>"2026-12-10")continue;
  const t=sec(d),at=t+offset;
  const est=project(t);
  if(!est||!Number.isFinite(est.project))continue;
  const m=targetLine(rows,at,est.project);
  if(!m)continue;
  const strict=m.kind==="greater";
  plans.push({m,d,at,signal:{...est,strike:m.x,strict}});
  if(d<cut){
   let actual=released(rows,first);
   if(tsa&&actual<10)actual*=1e6;
   if(tsa&&!Number.isFinite(actual)&&t+4*day<first)actual=tsa.get(t)??NaN;
   if(Number.isFinite(actual))errors.push(actual-est.project);
  }
 }
 for(const p of plans){
  const s=p.signal;
  s.p=empirical(errors,Number(s.project),Number(s.strike),!s.strict);
 }
 return {plans,errors};
}
