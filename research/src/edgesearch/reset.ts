import {date,sec,day,openAt,groups,mid,type Plan,type Market,type Quote} from "./math.js";
import {dated} from "./calendar.js";
export const gasDate="2026-11-25";
type State=Market&{label:string};
export function rank(m:State){
 const key=m.label.toLowerCase();
 if(/decrease|decline|drop|fall/.test(key))return /small|slight/.test(key)?-1:-2;
 if(/increase|rise|jump/.test(key))return /small|slight/.test(key)?1:2;
 if(/minimal change|no change|flat|unchanged|same|stable|little/.test(key))return 0;
 return NaN;
}
export function reset(rows:State[]){
 const byDay=new Map<string,Map<string,{lines:State[];winner?:State}>>();
 for(const [event,lines] of groups(rows,m=>m.event)){
  if(lines.length!==5||new Set(lines.map(rank)).size!==5||!lines.every(m=>Number.isFinite(rank(m))))continue;
  const d=dated(event);
  if(!d)continue;
  if(!byDay.has(d))byDay.set(d,new Map());
  const winners=lines.filter(m=>m.y===1);
  byDay.get(d)!.set(event.split("-")[0],{lines,winner:winners.length===1?winners[0]:undefined});
 }
 const plans:Plan[]=[];
 for(const [d,states] of byDay){
  if(d>"2026-12-10")continue;
  const at=sec(d)-14400;
  const previous=byDay.get(date(sec(d)-day));
  if(!previous)continue;
  const prior=new Map([...previous].flatMap(([s,v])=>v.winner&&v.winner.paid<at?[[s,v.winner] as const]:[]));
  if(prior.size<20)continue;
  const values=[...prior.values()].map(rank).sort((a,b)=>a-b);
  const med=(values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2;
  for(const [s,{lines}] of states){
   const before=prior.get(s),m=lines.find(m=>rank(m)===-2);
   if(!before||!m||!openAt(m,at))continue;
   const own=rank(before),cell=Number(own-med>=1)+2*Number(med<0);
   plans.push({m,at,d,signal:{prior:before.ticker,paid:before.paid,med,states:prior.size,own,cell}});
  }
 }
 const train=plans.filter(p=>p.d<gasDate&&p.m.paid<sec(gasDate)-14400&&[0,1].includes(p.m.y));
 const cells=[0,1,2,3].map(cell=>{
  const group=train.filter(z=>z.signal.cell===cell);
  return {cell,n:group.length,hits:group.filter(z=>z.m.y===1).length};
 });
 for(const p of plans){
  const {hits,n}=cells[Number(p.signal.cell)];
  p.signal.n=n;
  p.signal.p=(1+hits)/(2+n);
 }
 return {plans,days:byDay.size,training:train.length,cells};
}
export function onePerDate(plans:Plan[],quotes:Map<string,Quote>){
 const strength=(p:Plan)=>Math.abs(Number(p.signal.p)-mid(quotes.get(p.m.ticker)!));
 return [...groups(plans.filter(p=>quotes.has(p.m.ticker)),p=>p.d).values()].map(a=>
  a.sort((a,b)=>strength(b)-strength(a)||a.m.ticker.localeCompare(b.m.ticker))[0]);
}
