import {sec,day,eventDate,groups,nearest,type Market,type Plan} from "./math.js";
export const tsaSplit="2025-01-05";
export function passengers(pages:string[]){
 const volumes=new Map<number,number>();
 for(const page of pages){
  const text=page.replace(/<[^>]+>/g," ").replace(/\s+/g," ");
  for(const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\s+([\d,]+)/g)){
   const d=Date.UTC(+m[3],+m[1]-1,+m[2])/1000,n=Number(m[4].replaceAll(",",""));
   if(volumes.has(d)||!(n>0))throw Error("passenger count "+m[0]);
   volumes.set(d,n);
  }
 }
 return volumes;
}
export function projection(sunday:number,v:Map<number,number>){
 const sums=(s:number,length:number)=>{
  let sum=0;
  for(let i=0;i<length;i++)sum+=v.get(s-(6-i)*day)??NaN;
  return sum;
 };
 const partial=sums(sunday,4);
 const ratios=[1,2,3,4].map(w=>{
  const end=sunday-7*w*day;
  return sums(end,7)/sums(end,4);
 });
 const sorted=ratios.slice().sort((a,b)=>a-b);
 if(!Number.isFinite(partial)||ratios.some(r=>!Number.isFinite(r)))return;
 return {partial,ratios,project:partial*(sorted[1]+sorted[2])/14};
}
export function tsaPlans(ms:Market[],v:Map<number,number>){
 const plans:Plan[]=[],errors:number[]=[];
 let dates=0,projected=0;
 for(const [d,rows] of groups(ms,eventDate)){
  if(d<"2024-01-07"||d>"2026-09-27"||new Date(d).getUTCDay()!==0)continue;
  dates++;
  const at=sec(d)-2*day+20*3600,signal=projection(sec(d),v);
  if(!signal)continue;
  projected++;
  const m=nearest(rows,at,signal.project);
  if(!m)continue;
  plans.push({m,d,at,signal:{...signal,x:m.x}});
  if(d<tsaSplit&&m.paid<sec(tsaSplit)-2*day){
   const actual=Number(m.value.replaceAll(",",""));
   if(actual>0)errors.push(actual-signal.project);
  }
 }
 if(!errors.length)throw Error("no training data");
 return {plans,errors,dates,projected};
}
export function tsaProbability(errors:number[],strike:number,project:number){
 return (1+errors.filter(e=>e>strike-project).length)/(2+errors.length);
}
