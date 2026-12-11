import {day,date,sec,groups,nearest,target,eventDate,openAt,type Market,type Plan} from "./math.js";

export function reports(csv:string){
 const values=new Map<number,number>();
 for(const line of csv.split(/\r?\n/)){
  const [station,valid,metar]=line.split(",");
  const match=metar?.match(/\bT([01])(\d{3})[01]\d{3}\b/);
  if(station!=="LAX"||!match||!metar.includes("MADISHF"))continue;
  values.set(sec(valid.replace(" ","T")+"Z"),32+Number(match[2])*(match[1]==="1"?-1:1)*.18);
 }
 return values;
}
export const bin=(x:number)=>x< -1?0:x<=0?1:x<=1?2:3;
export function hours(ms:Market[],v:Map<number,number>){
 const jobs:Plan[]=[];
 for(const list of groups(ms,m=>m.event).values()){
  const end=list[0].close,d=date(end),at=end-600;
  if(!target(d)||end%3600!==0)continue;
  const f20=v.get(end-1200),f40=v.get(end-2400);
  if(f20==null||f40==null)continue;
  const project=Math.round(2*f20-f40),m=nearest(list,at,project);
  if(m)jobs.push({m,d,at,signal:{f20,f40,project,x:m.x,bin:bin(project-m.x)}});
 }
 return jobs;
}
export function calibrate(plans:Plan[],cut:number){
 const bins=Array.from({length:4},()=>({wins:0,n:0}));
 for(const {m,signal} of plans){
  if(m.paid<cut&&Number.isFinite(m.y)){
   const b=bins[Number(signal.bin)];
   b.n++; b.wins+=m.y;
  }
 }
 return bins.map(b=>({...b,p:(b.wins+1)/(b.n+2)}));
}
export function guidance(csv:string,station:string){
 const values=new Map<string,number>();
 const lines=csv.trim().split(/\r?\n/);
 const h=lines.shift()!.split(",");
 for(const line of lines){
  const parts=line.split(",");
  const field=(k:string)=>parts[h.indexOf(k)];
  const r=field("runtime"),f=field("ftime"),x=field("n_x");
  if(!r?.endsWith(" 00:00:00")||!x?.trim()||field("station")!==station)continue;
  const d=r.slice(0,10);
  if(f!==date(sec(d)+day)+" 00:00:00"||!(Math.abs(+x)<150))continue;
  values.set(d,+x);
 }
 return values;
}
export function coastal(cities:{series:string;coast:Map<string,number>;inland:Map<string,number>;ms:Market[]}[]){
 const options:{d:string;gradient:number;city:string;f:number;ms:Market[]}[]=[];
 for(const {series,coast,inland,ms} of cities){
  const byDay=groups(ms,eventDate);
  for(const [d,f] of coast){
   const land=inland.get(d);
   if(target(d)&&land!=null&&land-f>=3)options.push({d,gradient:land-f,city:series,f,ms:byDay.get(d)??[]});
  }
 }
 const jobs:Plan[]=[];
 for(const list of groups(options,x=>x.d).values()){
  const {d,gradient,city,f,ms}=list.sort((a,b)=>b.gradient-a.gradient||a.city.localeCompare(b.city))[0];
  const at=sec(d)+36000;
  const m=ms.filter(u=>u.kind==="greater"&&u.x>=f&&openAt(u,at)).sort((a,b)=>a.x-b.x||a.ticker.localeCompare(b.ticker))[0];
  if(m)jobs.push({m,d,at,signal:{city,coast:f,inland:f+gradient,gradient,x:m.x}});
 }
 return jobs;
}
