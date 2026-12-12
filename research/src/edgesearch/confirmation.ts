import {burst} from "./volume.js";
import {date,day,groups,mean,mid,stats,summary,type Bet,type Market,type Plan} from "./math.js";
import type {Observation} from "./information.js";

export const split43="2026-07-01";
export function openings(ms:Market[],asset:"BTC"|"ETH",load:(d:string)=>number[][]){
 const plans:Plan[]=[];
 let last="",rows:number[][]=[],eligible=0;
 for(const m of [...ms].sort((a,b)=>a.open-b.open)){
  const d=date(m.open);
  if(m.open%3600!==1800||m.close-m.open!==900||d<"2025-10-01"||d>"2026-12-08")continue;
  if(asset==="BTC"&&m.open%21600===5400)continue;
  if(!m.ticker.startsWith("KX"+asset+"15M-"))throw Error("wrong product");
  if(last!==d){
   rows=[...load(date(m.open-day)).slice(-65),...load(d)];
   last=d;
  }
  eligible++;
  const s=burst(rows,m.open-60);
  if(s)plans.push({d,m,at:m.open+120,signal:{...s,burstX:s.x,x:-s.x}});
 }
 return {plans,eligible};
}

// Descriptive OLS with intercept. It never determines direction or admission.
export function residualSlope(rows:Observation[]){
 const x=mean(rows.map(r=>r.x));
 const den=rows.reduce((s,r)=>s+(r.x-x)**2,0);
 const slope=rows.reduce((s,r)=>s+(r.x-x)*(r.y-mid(r)),0)/den;
 return {n:rows.length,slope,intercept:mean(rows.map(r=>r.y-mid(r)))-slope*x};
}

export function daily(bets:Bet[]){
 return stats([...groups(bets,b=>b.date).values()].map(a=>a.reduce((s,b)=>s+100*b.net,0)));
}

export function decision(bets:Bet[]){
 const early=bets.filter(b=>b.date<split43),late=bets.filter(b=>b.date>=split43);
 const days=daily(bets);
 return {early:summary(early),late:summary(late),pooled:summary(bets),
  earlyDays:daily(early),lateDays:daily(late),days,
  qualifies:days.n>=50&&days.t>=2&&summary(early).mean>0&&summary(late).mean>0};
}
