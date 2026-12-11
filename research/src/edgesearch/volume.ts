import {date,sec,type Market,type Plan} from "./math.js";
export function burst(rows:number[][],end:number){
 const a=rows.filter(r=>r[0]>=end-65*60&&r[0]<end);
 if(a.length!==65||a.some((r,i)=>r[0]!==end-60*(65-i)||!(r[5]>=0&&r[2]>=r[4]&&r[4]>=r[3])))return;
 const vols=Array.from({length:13},(_,i)=>a.slice(i*5,i*5+5).reduce((s,r)=>s+r[5],0));
 const volume=vols.pop()!;
 vols.sort((x,y)=>x-y);
 const median=(vols[5]+vols[6])/2;
 const lo=Math.min(...a.slice(-5).map(r=>r[3])),hi=Math.max(...a.slice(-5).map(r=>r[2])),last=a[64][4];
 if(median<=0||volume<median*2.5||hi<=lo)return;
 return {lo,hi,last,volume,median,through:end,x:.08*(2*(last-lo)/(hi-lo)-1)};
}
export function pressure(ms:Market[],load:(d:string)=>number[][]){
 const plans:Plan[]=[];
 let last="",rows:number[][]=[];
 for(const m of [...ms].sort((a,b)=>a.open-b.open)){
  const d=date(m.open);
  if(m.close-m.open!==900||m.open%21600!==5400||m.open<sec("2025-10-01")||d>"2026-12-08")continue;
  if(last!==d){rows=load(d);last=d}
  const signal=burst(rows,m.open-60);
  if(signal)plans.push({m,d,at:m.open+120,signal});
 }
 return plans;
}
