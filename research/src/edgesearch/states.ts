import {date,day,groups,nearest,openAt,sec,type Plan} from "./math.js";
import {dated} from "./calendar.js";
import {released,empirical,type Line} from "./readings.js";
import type {hourly} from "./metar.js";

export function contains(m:Line,value:number){
 switch(m.kind){
  case "less": return value<m.cap;
  case "greater": return value>m.x;
  case "between": return value>=m.x&&value<=m.cap;
  default: return false;
 }
}
export const pollCut="2026-10-10";
export function polls(ms:Line[]){
 const h=groups(ms,m=>dated(m.event)),plans:Plan[]=[];
 for(const [d,a] of h){
  if(!d||d>"2026-12-10")continue;
  const t=sec(d),at=t+15*3600;
  const lag=(n:number)=>released(h.get(date(t-day*n))??[],at);
  const prev=lag(1),prior=lag(2);
  if(!(prev>0&&prior>0))continue;
  const bins=a.filter(m=>contains(m,prev)&&openAt(m,at));
  if(bins.length!==1)continue;
  const cell=([0,6].includes(new Date(d).getUTCDay())?"weekend":"weekday")+(prev===prior?"flat":"move");
  const {kind,x,cap}=bins[0];
  plans.push({d,m:bins[0],at,signal:{cell,prev,prior,kind,floor:x,cap}});
 }
 for(const p of plans){
  const train=plans.filter(r=>r.d<pollCut&&r.m.paid<sec(pollCut)&&r.signal.cell===p.signal.cell&&r.m.y>=0);
  const hits=train.filter(r=>r.m.y===1).length;
  Object.assign(p.signal,{hits,n:train.length,p:(1+hits)/(2+train.length)});
 }
 return plans;
}

export function solve(rows:{a:number[];y:number}[]){
 if(!rows.length)throw Error("no training rows");
 const n=rows[0].a.length;
 const matrix=Array.from({length:n},(_,i)=>Array.from({length:n+1},(_,j)=>
  rows.reduce((s,r)=>s+r.a[i]*(j===n?r.y:r.a[j]),0)));
 for(let j=0;j<n;j++){
  let best=j;
  for(let i=j+1;i<n;i++)if(Math.abs(matrix[i][j])>Math.abs(matrix[best][j]))best=i;
  [matrix[j],matrix[best]]=[matrix[best],matrix[j]];
  const pivot=matrix[j][j];
  if(!(Math.abs(pivot)>1e-9))throw Error("singular");
  matrix[j]=matrix[j].map(x=>x/pivot);
  for(let i=0;i<n;i++)if(i!==j)matrix[i]=matrix[i].map((x,k)=>x-matrix[j][k]*matrix[i][j]);
 }
 return matrix.map(r=>r[n]);
}
export function temperatures(obs:ReturnType<typeof hourly>,t:number){
 const hours=[...obs.values()].filter(o=>o.stamp>=t+6*3600&&o.stamp<t+19*3600&&Number.isFinite(o.tmp));
 const morning=hours.filter(o=>o.stamp<t+14*3600);
 const latest=hours.filter(o=>o.stamp>=t+18*3600).sort((a,b)=>b.stamp-a.stamp)[0];
 if(morning.length<5||!latest||!Number.isFinite(latest.dew))return;
 return {t:latest.stamp,T:latest.tmp,D:latest.dew,L:Math.min(...morning.map(o=>o.tmp)),n:morning.length};
}
export const loadCut="2026-10-06";
export function peak(ms:Line[],dfw:ReturnType<typeof hourly>,iah:ReturnType<typeof hourly>){
 const cases=[];
 for(const [e,lines] of groups(ms,r=>r.event)){
  const t=sec(dated(e))-day,d=date(t),at=t+20*3600;
  if(d>"2026-12-10")continue;
  const u=temperatures(dfw,t),v=temperatures(iah,t);
  if(!u||!v)continue;
  const a=[1,Math.max(0,(u.T+v.T)/2-65),Math.max(0,60-(u.L+v.L)/2),Math.max(0,(u.D+v.D)/2-55),Number([6,0].includes(new Date(d).getUTCDay()))];
  cases.push({at,d,a,u,v,lines,y:released(lines,sec(loadCut))});
 }
 const training=cases.filter(c=>c.d<loadCut&&Number.isFinite(c.y));
 const fitRows=training.map(({d,a,y})=>({d,a,y}));
 let weights:number[];
 try{weights=solve(training)}catch(e){
  if(!(e instanceof Error)||e.message!=="singular")throw e;
  return {plans:[] as Plan[],weights:null,errors:[],training:fitRows,reason:"singular"};
 }
 const fit=(a:number[])=>a.reduce((s,x,i)=>s+x*weights[i],0);
 const errors=training.map(c=>c.y-fit(c.a));
 const plans:Plan[]=[];
 for(const {a,at,d,u,v,lines} of cases){
  const project=fit(a);
  const m=nearest(lines,at,project);
  if(m)plans.push({m,d,at,signal:{dfw:u,iah:v,a,project,strike:m.x,p:empirical(errors,project,m.x,false)}});
 }
 return {plans,weights,errors,training:fitRows};
}
