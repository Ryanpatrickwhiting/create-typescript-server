import {groups,mean,mid,sec,openAt,type Market,type Plan,type Quote} from "./math.js";
import {dated} from "./calendar.js";

type Line=Market&{old:boolean;label:string};
const code=(m:Line)=>m.ticker.split("-").slice(1,3).join("-");
const game=(m:Line)=>m.event.split("-")[1];
const pick=(ps:Plan[][])=>{
 const seen=new Set<string>(),days=new Set<string>();
 return ps.sort(([a],[b])=>a.m.ticker.localeCompare(b.m.ticker)).filter(parts=>{
  const {d,m}=parts[0];
  const old=parts.some(p=>(p.m as Line).old);
  const key=m.event.split("-")[1];
  if(seen.has(key)||old&&days.has(d))return false;
  seen.add(key);
  if(old)days.add(d);
  return true;
 });
};
export function doublePlans(dd:Line[],points:Line[],rebounds:Line[]){
 const tens=(a:Line[])=>new Map(a.filter(m=>m.x===9.5&&m.ticker.endsWith("-10")).map(m=>[code(m),m]));
 const p=tens(points),r=tens(rebounds);
 const options:Plan[][]=[];
 for(const m of dd){
  const d=dated(m.event),at=sec(d)+22*3600;
  if(!d||d>"2026-12-10"||!(m.expected>=at+4*3600))continue;
  const a=p.get(code(m)),b=r.get(code(m));
  if(!a||!b||![m,a,b].every(l=>openAt(l,at)))continue;
  if([a,b].some(l=>l.label.split(":")[0].trim()!==m.label.trim()))continue;
  options.push([m,a,b].map(m=>({m,d,at,signal:{}})));
 }
 return pick(options);
}
export function setStrength(p:number){
 if(!(p>=0&&p<=1))throw Error("match odds");
 let lo=0,hi=1;
 for(let i=0;i<52;i++){
  const s=(lo+hi)/2;
  if(s*s*(3-2*s)>p)hi=s;else lo=s;
 }
 return (lo+hi)/2;
}
export function ordinary(d:string){
 const mmdd=d.slice(5);
 return mmdd>="02-01"&&mmdd<"05-20"||mmdd>="08-01"&&mmdd<"08-20"||mmdd>="09-16"&&mmdd<"12-01";
}
export function tennisPlans(sets:Line[],matches:Line[]){
 const idx=new Map(matches.map(m=>[code(m),m]));
 const pairs:Plan[][]=[];
 for(const m of sets){
  const d=dated(m.event),at=sec(d)+10*3600;
  const [,id,n,player]=m.ticker.split("-");
  if(n!=="1"||!d||!ordinary(d)||d>"2026-12-10")continue;
  const a=idx.get(id+"-"+player);
  if(!a||game(a)!==game(m)||m.label!==a.label||!openAt(m,at)||!openAt(a,at)||!(a.expected>=at+4*3600))continue;
  pairs.push([m,a].map(m=>({m,d,at,signal:{}})));
 }
 return pick(pairs);
}
export function combine(ps:Plan[][],quotes:Map<string,Quote>,cut:string){
 const plans:Plan[]=[],gains:number[]=[];
 let violations=0,checkable=0;
 for(const [target,a,b] of ps){
  const {m}=target;
  if(b&&[m,a.m,b.m].every(l=>l.y===0||l.y===1)){
   checkable++;
   if(!m.y&&a.m.y&&b.m.y)violations++;
  }
  const midq=quotes.get(m.ticker),q=quotes.get(a.m.ticker),r=b&&quotes.get(b.m.ticker);
  if(!midq||!q||b&&!r)continue;
  const p=b?Math.max(mid(midq),mid(q)+mid(r!)-1):setStrength(mid(q));
  if(target.d<cut&&m.paid<sec(cut)&&[0,1].includes(m.y))gains.push((m.y-mid(midq))**2-(m.y-p)**2);
  const signal={p,x:p-mid(midq),a:a.m.ticker,q,b:b?.m.ticker,r,label:(m as Line).label,expected:(a.m as Line).expected};
  plans.push({...target,signal});
 }
 return {plans,checkable,violations,gate:mean(gains),gateN:gains.length};
}
