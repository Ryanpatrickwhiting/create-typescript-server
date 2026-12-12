import {date,groups,mid,nearest,type Market,type Plan,type Quote} from "./math.js";
function previous(ms:Market[],at:number){
 return ms.filter(m=>m.close<=at&&m.paid<at&&m.close>=at-5400&&m.y>=0&&Number(m.value)>0)
  .sort((a,b)=>b.close-a.close).slice(0,2).map(m=>({ticker:m.ticker,time:m.close,paid:m.paid,v:Number(m.value),target:m.x}));
}
export function quiet(two:Market[],five:Market[]){
 const plans:Plan[]=[];
 for(const m of two){
  const d=date(m.open),at=m.open+180;
  if(d>"2026-12-10"||m.kind!=="greater_or_equal"||m.close-m.open!==900)continue;
  const a=previous(two,at),b=previous(five,at);
  if(a.length!==2||b.length!==2)continue;
  const calm=[a,b].every(s=>Math.abs(s[0].v-s[1].v)<=.00100000001);
  const tie=a[0].v===a[0].target;
  plans.push({d,at,m,signal:{two:a,five:b,calm,tie,x:calm||tie ? .06 : .01,target:m.x}});
 }
 return plans;
}
export function metals(hours:Market[],quarters:Market[]){
 const q=groups(quarters,m=>String(m.close));
 const pairs:Plan[][]=[];
 for(const [end,a] of groups(hours,m=>String(m.close))){
  const at=Number(end)-600,d=date(at);
  const b=(q.get(end)??[]).filter(m=>m.kind==="greater_or_equal"&&m.x>0&&m.open===at-300);
  if(b.length!==1||d>"2026-12-10"||Number(end)%3600)continue;
  const h=nearest(a,at,b[0].x);
  if(h)pairs.push([h,b[0]].map(m=>({m,at,d,signal:{}})));
 }
 return pairs;
}
// Hourly is strict, quarter is inclusive. Equality at one mill below target.
export function implication(s:number,t:number){
 const mills=(v:number)=>{
  const units=Math.round(1000*v);
  if(!(v>0)||Math.abs(units/1000-v)>1e-9)throw Error("silver units");
  return units;
 };
 return Math.sign(mills(s)+1-mills(t));
}
export function pairPlans(pairs:Plan[][],prices:Map<string,Quote>){
 const plans:Plan[]=[];
 let failures=0,settled=0,disagreements=0;
 for(const [h,q] of pairs){
  const sign=implication(h.m.x,q.m.x);
  const violates=(gap:number)=>sign===0?gap!==0:sign*gap>0;
  if(h.m.y>=0&&q.m.y>=0){
   settled++;
   if(violates(h.m.y-q.m.y))failures++;
  }
  const hour=prices.get(h.m.ticker),quarter=prices.get(q.m.ticker);
  if(!hour||!quarter)continue;
  const diff=mid(hour)-mid(quarter);
  const x=violates(diff)?-diff:0;
  if(Math.abs(x)>1e-12)disagreements++;
  plans.push({...h,signal:{x,strike:h.m.x,target:q.m.x,quarter,ticker:q.m.ticker,sign}});
 }
 return {plans,failures,settled,disagreements};
}
