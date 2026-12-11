import {groups,date,sec,openAt,mid,type Quote,type Market,type Plan} from "./math.js";
import {dated} from "./calendar.js";
export const hourCut="2026-11-01";
export function coupled(hour:Market[],daily:Market[]){
 const a=groups(hour,m=>dated(m.event)),b=groups(daily,m=>dated(m.event));
 const pairs:{line:Plan;high:Plan}[]=[];
 for(const [d,ms] of a){
  if(!d||d>"2026-12-10")continue;
  const m=ms.filter(x=>x.event.endsWith("14")&&x.kind==="greater"&&Number.isFinite(x.x)&&openAt(x,x.close-2700)).sort((x,y)=>y.x-x.x||x.ticker.localeCompare(y.ticker))[0];
  if(!m)continue;
  const at=m.close-2700;
  const h=b.get(d)?.find(x=>x.kind==="greater"&&openAt(x,at));
  if(!h||Math.floor(m.x)<Math.floor(h.x))continue;
  pairs.push({line:{d,at,m,signal:{}},high:{d,at,m:h,signal:{hourly:m.ticker,hourStrike:m.x,dayStrike:h.x}}});
 }
 const wins=pairs.filter(p=>p.line.d<hourCut&&p.line.m.y===1&&p.high.m.y>=0&&p.high.m.paid<sec(hourCut)&&p.line.m.paid<sec(hourCut));
 const misses=wins.filter(p=>p.high.m.y===0).length;
 return {pairs,wins:wins.length,misses,rate:(1+misses)/(2+wins.length)};
}
export function bound(q:Quote,h:Quote,eps:number){
 return Math.max(0,mid(q)-eps-mid(h));
}
