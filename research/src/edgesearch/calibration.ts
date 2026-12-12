import {day,groups,mid,mean,sec,stats,type Plan,type Quote} from "./math.js";
import {observe,type Observation} from "./information.js";

export const training=(rows:Observation[],cut:string)=>rows.filter(r=>r.date<cut&&r.paid<sec(cut));
export const residual=(r:Observation)=>r.y-mid(r);
export const band=(r:Quote)=>Math.floor(5*mid(r)+1e-10);
const byEvent=(rows:Observation[])=>[...groups(rows,r=>r.event).values()];
const clip=(v:number)=>Math.min(1,Math.max(0,v));

export function panelRows(plans:Plan[],q:Map<string,Quote>){
 // Use the contract id during validation only. Group lines by their actual event below.
 const events=new Map(plans.map(p=>[p.m.ticker,p.m.event]));
 return observe(plans.map(p=>({...p,m:{...p.m,event:p.m.ticker},signal:{...p.signal,x:p.signal.x??0}})),q)
  .map(r=>({...r,event:events.get(r.ticker)!}));
}
export function selectOne(rows:Observation[],key:(r:Observation)=>string){
 return [...groups(rows,key).values()].map(g=>g.sort((a,b)=>Math.abs(b.x)-Math.abs(a.x)||
    Math.round(10000*(a.a-a.b-b.a+b.b))||a.ticker.localeCompare(b.ticker))[0])
   .sort((a,b)=>a.at-b.at||a.ticker.localeCompare(b.ticker));
}
function bands(rows:Observation[]){
 return Array.from({length:5},(_,i)=>{
  const q=rows.filter(r=>band(r)===i),e=byEvent(q);
  const avg=(f:(r:Observation)=>number)=>e.map(g=>mean(g.map(f)));
  const errors=avg(residual);
  return {band:i,lines:q.length,events:e.length,mid:mean(avg(mid)),hit:mean(avg(r=>r.y)),
   residual:stats(errors),x:e.length<10?0:errors.reduce((a,b)=>a+b,0)/(10+e.length)};
 });
}
export function calibration(rows:Observation[],cut:string){
 const fit=bands(training(rows,cut));
 const panel=rows.map(r=>{
  const i=band(r),x=fit[i].x;
  return {...r,x,signal:{...r.signal,band:i,x}};
 });
 const later=panel.filter(r=>r.date>=cut);
 const units=byEvent(later).map(g=>{
  const raw=mean(g.map(r=>residual(r)**2)),adjusted=mean(g.map(r=>(r.y-clip(mid(r)+r.x))**2));
  return {date:g[0].date,raw,adjusted,gain:raw-adjusted};
 });
 const dates=[...groups(units,r=>r.date).values()];
 const audit={fit,later:bands(later),lines:later.length,events:units.length,raw:mean(units.map(r=>r.raw)),
  adjusted:mean(units.map(r=>r.adjusted)),gain:stats(units.map(r=>r.gain)),dateGain:stats(dates.map(g=>mean(g.map(r=>r.gain))))};
 return {panel,selected:selectOne(panel,r=>r.event),audit};
}

export function contrast(rows:Observation[]){
 const active=rows.filter(r=>r.x!==0),control=rows.filter(r=>r.x===0);
 const raw=stats(rows.map(r=>residual(r)**2-(r.y-clip(mid(r)+r.x))**2));
 const a=stats(active.map(residual)),b=stats(control.map(residual));
 return {raw,active:a,control:b,delta:a.mean-b.mean};
}

export function racing(rows:Observation[]){
 const result:Observation[]=[];
 const ordered=[...rows].sort((a,b)=>a.at-b.at);
 for(const [i,r] of ordered.entries()){
  const past:Observation[]=[];
  for(let j=i-1;j>=0&&ordered[j].at>=r.at-day;j--){
   const z=ordered[j];
   if(z.paid<r.at)past.push(z);
  }
  if(past.length<6)continue;
  const surprise=mean(past.map(residual));
  const x=Math.max(-.08,Math.min(.08,-.5*surprise));
  result.push({...r,x,signal:{x,surprise,n:past.length,latestPaid:Math.max(...past.map(p=>p.paid))}});
 }
 return result;
}
export function insurance(rows:Observation[]){
 return rows.filter(r=>mid(r)>=.5-1e-10&&mid(r)<=.85+1e-10).map(r=>{
  const d=new Date(r.at*1000),hour=d.getUTCHours(),weekday=d.getUTCDay();
  const x=weekday>=1&&weekday<=5&&hour>=13&&hour<20?.04:0;
  return {...r,x,signal:{x,hour,weekday}};
 });
}
const ny=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23",weekday:"short"});
export function session(open:number){
 const parts=Object.fromEntries(ny.formatToParts(open*1000).map(p=>[p.type,p.value]));
 const minute=Number(parts.hour)*60+Number(parts.minute);
 if(["Sat","Sun"].includes(parts.weekday)||minute<570||minute>=960||minute%15!==0||open%60!==0)return;
 return {minute,boundary:minute<630||minute>=900};
}
export function protection(rows:Observation[]){
 return rows.filter(r=>mid(r)>=.2-1e-10&&mid(r)<=.45+1e-10).map(r=>{
  const s=session(r.open);
  if(!s||r.at!==r.open+180||r.at!==r.t||r.close-r.open!==900)throw Error("session");
  const x=s.boundary?.04:0;
  return {...r,x,signal:{...s,x}};
 });
}
