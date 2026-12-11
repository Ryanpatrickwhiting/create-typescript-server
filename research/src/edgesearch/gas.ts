import {day,date,sec,eventDate,groups,mean,nearest,sumsq,type Market,type Plan} from "./math.js";
export const gasSplit="2026-09-20";
export const states=["CA","FL","NY","TX"];
export function stateWeights(csv:string){
 const rows=csv.trim().split(/\r?\n/).map(s=>s.split(","));
 const i=rows[0].indexOf("2023");
 return states.map(s=>{
  const a=rows.filter(r=>r[1]===s&&r[2]==="MGTCP");
  if(a.length!==1||!(Number(a[0][i])>0))throw Error("consumption "+s);
  return Number(a[0][i]);
 });
}
export function medianDistinct(a:number[]){
 const xs=[...new Set(a)].sort((a,b)=>a-b);
 return (xs[Math.floor(xs.length/2)]+xs[Math.ceil(xs.length/2)-1])/2;
}
export function known(ms:Market[],t:number){
 return medianDistinct(ms.filter(m=>m.paid<=t).map(m=>Number(m.value.replace(/[$,]/g,""))).filter(x=>x>0&&x<20));
}
export function gasPlans(panel:Market[][],weights:number[]){
 if(weights.length!==4||panel.length!==5||weights.some(w=>!(w>0)))throw Error("panel");
 const history=panel.map(rows=>groups(rows,eventDate));
 const sample:{diff:number;change:number}[]=[];
 const plans:Plan[]=[];
 let complete=0;
 for(let t=sec("2026-08-28");t<=sec("2026-11-10");t+=day){
  const at=t-14400,d=date(t);
  const lag=history.map(h=>known(h.get(date(t-day))??[],at));
  const prev=history.map(h=>known(h.get(date(t-2*day))??[],at));
  if([...lag,...prev].some(x=>!Number.isFinite(x)))continue;
  complete++;
  const diff=mean(weights.map((w,i)=>w*(lag[i+1]-prev[i+1])))/mean(weights)-(lag[0]-prev[0]);
  const rows=history[0].get(d)??[];
  if(d<gasSplit){
   const value=known(rows,sec(gasSplit)-14400);
   if(Number.isFinite(value))sample.push({diff,change:value-lag[0]});
  }
  const m=nearest(rows,at,lag[0]);
  if(m)plans.push({m,d,at,signal:{lag,prev,diff,weights,x:m.x}});
 }
 return {sample,plans,complete};
}
export function regress(sample:{diff:number;change:number}[]){
 const x=mean(sample.map(o=>o.diff)),y=mean(sample.map(o=>o.change));
 const slope=sample.reduce((v,o)=>v+(o.diff-x)*(o.change-y),0)/sumsq(sample.map(o=>o.diff-x));
 if(!Number.isFinite(slope)||sample.length<3)return;
 const intercept=y-slope*x;
 const residuals=sample.map(o=>o.change-intercept-slope*o.diff);
 return {slope,intercept,residuals};
}
export function gasRate(plan:Plan,model:NonNullable<ReturnType<typeof regress>>){
 const project=(plan.signal.lag as number[])[0]+model.intercept+model.slope*Number(plan.signal.diff);
 return (1+model.residuals.filter(e=>e>plan.m.x-project).length)/(2+model.residuals.length);
}
