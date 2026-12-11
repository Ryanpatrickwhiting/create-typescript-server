import {date,sec,nearest,groups,openAt,type Plan,type Market} from "./math.js";
import {dated} from "./calendar.js";

interface Report {stamp:number;tmp:number;dew:number;precip:number;dir:number;speed:number}
export function hourly(csv:string,station:string){
 const out=new Map<number,Report>();
 const rows=csv.trim().split(/\r?\n/);
 const h=rows.shift()!.split(",");
 if(!["station","valid","tmpf","dwpf","p01i","drct","sknt"].every(k=>h.includes(k)))throw Error("ASOS columns "+h);
 for(const s of rows){
  const a=s.split(",");
  const field=(k:string)=>a[h.indexOf(k)]?.trim();
  const num=(k:string)=>field(k)?Number(field(k)):NaN;
  if(field("station")!==station)continue;
  const stamp=sec(field("valid").replace(" ","T")+"Z");
  if(!Number.isFinite(stamp))continue;
  const end=Math.ceil(stamp/3600)*3600;
  if(out.has(end)&&out.get(end)!.stamp>stamp)continue;
  out.set(end,{stamp,tmp:num("tmpf"),dew:num("dwpf"),precip:num("p01i"),dir:num("drct"),speed:num("sknt")});
 }
 return out;
}
export const rainCut="2025-01-01";
export function rain(ms:Market[],obs:Map<number,Report>){
 const plans:Plan[]=[];
 for(const [d,rows] of groups(ms,m=>dated(m.event))){
  if(!d||d>"2026-12-10")continue;
  const at=sec(d)+43200;
  const a=[6,7,8,9,10,11].map(h=>obs.get(sec(d)+h*3600)).filter((x):x is Report=>!!x);
  const last=a.at(-1);
  if(!last||a.length<5||!a.every(r=>r.precip===0)||!(last.tmp-last.dew<=4))continue;
  const m=rows.find(m=>openAt(m,at)&&m.kind==="greater"&&m.x===0);
  if(m)plans.push({d,m,at,signal:{quarter:Math.floor((Number(d.slice(5,7))-1)/3),n:a.length,last}});
 }
 const cells=[0,1,2,3].map(i=>{
  const a=plans.filter(p=>p.d<rainCut&&p.signal.quarter===i&&p.m.y>=0&&p.m.paid<sec(rainCut));
  return {n:a.length,yes:a.filter(p=>p.m.y===1).length};
 });
 for(const p of plans){
  const c=cells[Number(p.signal.quarter)];
  p.signal.p=(1+c.yes)/(2+c.n);
 }
 return {plans,cells};
}
export function transport(ms:Market[],ny:Map<number,Report>,ewr:Map<number,Report>){
 const plans:Plan[]=[];
 for(const [e,rows] of groups(ms,x=>x.event)){
  const t=rows[0].close-3600,d=date(t),at=t+600;
  if(t%10800||d>"2026-12-10"||!dated(e))continue;
  const a=ny.get(t),b=ewr.get(t);
  if(!a||!b||Math.min(a.stamp,b.stamp)<t-1800||!Number.isFinite(a.tmp+b.tmp)||
    !(b.dir>=220&&b.dir<=300&&b.speed>=6))continue;
  const m=nearest(rows,at,a.tmp);
  if(m)plans.push({d,m,at,signal:{ny:a,ewr:b,strike:m.x,x:Math.max(-.15,Math.min(.15,.03*(b.tmp-a.tmp))) }});
 }
 return plans;
}
