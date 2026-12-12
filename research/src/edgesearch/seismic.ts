import {date,day,sec,mid,openAt,type Quote,type Market} from "./math.js";
export type Quake={time:number;mag:number;updated:number};
export function quakeClock(m:Market){
 const key=m.event.match(/^KXBIGGESTQUAKE-(\d\d)([A-Z]{3})(\d\d)$/);
 if(!key||!(m.x>=4.5)||!["greater_or_equal","greater"].includes(m.kind))return;
 const at=sec(key[1]+" "+key[2]+" 20"+key[3]+" 12:00 UTC");
 if(!Number.isFinite(at)||!openAt(m,at)||date(at)>"2026-12-10")return;
 if(!/USGS/i.test(m.rules)||!/worldwide/i.test(m.rules)||!/12:00:00 AM through 11:59:59 PM UTC/.test(m.rules))return;
 const hit=m.rules.match(/is ([0-9.]+) or higher/i);
 if(hit&&(Number(hit[1])!==m.x||m.kind!=="greater_or_equal"))throw Error("check inclusive threshold");
 return {at,d:date(at),inclusive:m.kind==="greater_or_equal"};
}
export function catalog(text:string){
 const [header,...rows]=text.trim().split(/\r?\n/);
 if(!header.startsWith("time,latitude,longitude,depth,mag,")||header.split(",")[12]!=="updated")throw Error(header.slice(0,200));
 if(rows.length>=20000)throw Error("possible catalogue cap");
 return rows.map(s=>{
  const parts=s.split(",");
  const v={time:sec(parts[0]),mag:Number(parts[4]),updated:sec(parts[12])};
  if(!(v.mag>=4.5&&v.time>0&&v.updated>=v.time))throw Error("invalid catalogue row");
  return v;
 });
}
export const start=sec("2015-01-01"),end=sec("2025-01-01"),vintage=sec("2026-01-01");
export function maxima(events:Quake[],hours:number){
 if(!Number.isInteger(hours)||hours<1||hours>12)throw Error("invalid interval");
 const cells=Array<number>((end-start)/day).fill(0);
 let eligible=0;
 for(const e of events){
  if(e.time<start||e.time>=end||e.updated>=vintage)continue;
  const i=Math.floor((e.time-start)/day),at=start+i*day+43200;
  if(e.time>=at&&e.time<at+hours*3600){
   cells[i]=Math.max(cells[i],e.mag);
   eligible++;
  }
 }
 return {cells,eligible};
}
export function hazard(cells:number[],threshold:number,inclusive:boolean,q:Quote){
 if(!(threshold>=4.5&&cells.length))throw Error("threshold coverage");
 const hits=cells.filter(x=>inclusive?x>=threshold:x>threshold).length;
 const p=(hits+1)/(cells.length+2);
 return {p,hits,threshold,inclusive,x:Math.max(0,p-mid(q))};
}
