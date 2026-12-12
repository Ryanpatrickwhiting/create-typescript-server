import {day,groups,mid,sec,openAt,type Market,type Plan,type Quote} from "./math.js";
import {dated} from "./calendar.js";
type Line=Market&{old:boolean;label:string;cap:number};

// Only known previous settlements, including the team prefix. No target outcomes for ranking.
export function points(all:Line[]){
 const valid=all.filter(m=>m.x===29.5&&m.ticker.endsWith("-30"));
 const person=(m:Line)=>m.ticker.split("-")[2];
 const past=groups(valid,person),ps:Plan[]=[];
 for(const m of valid){
  const d=dated(m.event),at=sec(d)+22*3600;
  if(!d||d>"2026-12-10"||!openAt(m,at)||!(m.expected>=at+4*3600))continue;
  const prior=past.get(person(m))!.filter(p=>p.event!==m.event&&p.paid<at&&p.paid>=at-14*day&&[0,1].includes(p.y))
   .sort((a,b)=>b.paid-a.paid||a.ticker.localeCompare(b.ticker))[0];
  if(!prior)continue;
  ps.push({d,at,m,signal:{x:prior.y?-.04:0,prior:prior.ticker,prev:prior.y,paid:prior.paid,
    line:m.x,player:m.label,priorLabel:prior.label,expected:m.expected}});
 }
 const picks=[...groups(ps,p=>p.m.event).values()].map(g=>
  g.sort((a,b)=>Number(a.signal.x)-Number(b.signal.x)||a.m.ticker.localeCompare(b.m.ticker))[0]);
 const dates=new Set<string>();
 const plans=picks.sort((a,b)=>a.m.ticker.localeCompare(b.m.ticker)).filter(p=>{
  if(!(p.m as Line).old)return true;
  if(dates.has(p.d))return false;
  dates.add(p.d);return true;
 });
 return {plans,valid:valid.length,eligible:ps.length,games:picks.length};
}

export function roundBin(low:number,high:number){
 return Number.isFinite(low)&&Number.isFinite(high)&&low<=high&&Math.ceil(low/10)*10<=high;
}
export function lows(ms:Line[]){
 const picks:Plan[]=[];
 const center=(m:Line)=>(m.x+m.cap)/2;
 for(const [event,g] of groups(ms,m=>m.event)){
  const d=dated(event),at=sec(d);
  if(!d||d>"2026-12-10")continue;
  const bins=g.filter(m=>openAt(m,at)&&Number.isFinite(center(m))&&m.cap>=m.x).sort((a,b)=>center(a)-center(b));
  if(!bins.length)continue;
  const c=(center(bins[0])+center(bins.at(-1)!))/2;
  const salient=(m:Line)=>Number(roundBin(m.x,m.cap));
  const m=bins.sort((a,b)=>salient(b)-salient(a)||Math.abs(center(a)-c)-Math.abs(center(b)-c)||a.ticker.localeCompare(b.ticker))[0];
  picks.push({m,d,at,signal:{x:salient(m)?-.04:0,low:m.x,high:m.cap,center:c,label:m.label,bins:bins.length}});
 }
 const plans:Plan[]=[];
 for(const g of groups(picks,p=>p.d).values()){
  const old=g.filter(p=>(p.m as Line).old).sort((a,b)=>a.m.ticker.localeCompare(b.m.ticker));
  if(old.length)plans.push(old[(old[0].at/day)%old.length]);
  plans.push(...g.filter(p=>!(p.m as Line).old));
 }
 return {plans,available:picks.length};
}

type Leg={market_ticker:string;side:string;event_ticker:string};
export function gameCombo(legs:Leg[]){
 if(legs.length!==2||legs.some(l=>l.side!=="yes"))return;
 const a=legs.find(l=>/^KXNBAGAME-/.test(l.market_ticker));
 const b=legs.find(l=>/^KXNBATOTAL-/.test(l.market_ticker));
 if(!a||!b)return;
 const game=a.event_ticker.split("-")[1];
 if(!/^\d\d[A-Z]{3}\d\d[A-Z]{6}$/.test(game)||b.event_ticker!=="KXNBATOTAL-"+game||
  a.market_ticker!==a.event_ticker+"-"+game.slice(-3)||!b.market_ticker.startsWith(b.event_ticker+"-"))return;
 return {game,a:a.market_ticker,b:b.market_ticker};
}
export function joint(a:number,b:number,correction:number){
 return Math.max(0,a+b-1,Math.min(a,b,a*b+correction));
}
export function combinePrices(trios:Plan[][],quotes:Map<string,Quote>,cut:string){
 let n=0,sum=0;
 const eligible=trios.filter(ps=>ps.every(p=>quotes.has(p.m.ticker)));
 const quote=(p:Plan)=>quotes.get(p.m.ticker)!;
 for(const [target,a,b] of eligible){
  if(target.d>=cut||![a,b].every(r=>r.m.paid<sec(cut)&&[0,1].includes(r.m.y)))continue;
  sum+=(a.m.y-mid(quote(a)))*(b.m.y-mid(quote(b)));
  n++;
 }
 const correction=sum/(20+n);
 const plans=eligible.map(([target,a,b])=>{
  const price=joint(mid(quote(a)),mid(quote(b)),correction);
  const signal=(p:Plan)=>({ticker:p.m.ticker,q:quote(p),y:p.m.y,paid:p.m.paid,expected:p.m.expected});
  return {...target,signal:{...target.signal,x:price-mid(quote(target)),p:price,a:signal(a),b:signal(b),correction}};
 });
 return {plans,n,correction,complete:eligible.length};
}
