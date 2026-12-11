import {day,sec,groups,target,eventDate,openAt,best,type Market,type Plan,type Quote,type Bet} from "./math.js";
export function creator(m:Market){
 return /^If (.+?) has above /i.exec(m.rules)?.[1].toLowerCase().replace(/[^\p{L}\d]+/gu,"")??"";
}
export function viewRate(weeks:Market[][],x:number,at:number){
 let wins=0,losses=0,ambiguous=0;
 for(const ms of weeks.filter(w=>w.some(m=>m.paid<=at)).slice(-8)){
  const known=ms.filter(m=>m.paid<=at);
  const won=known.some(m=>m.y===1&&m.x>=x);
  const lost=known.some(m=>m.y===0&&m.x<=x);
  if(won&&lost)throw Error("inconsistent barriers");
  if(won)wins++;
  else if(lost)losses++;
  else ambiguous++;
 }
 return {wins,losses,ambiguous,p:(1+wins+ambiguous*.5)/(2+wins+losses+ambiguous)};
}
export function viewPlans(ms:Market[]){
 const jobs:Plan[]=[];
 let early=0,open=0,unknown=0;
 for(const [key,list] of groups(ms,creator)){
  if(!key){unknown+=list.length; continue}
  const history:Market[][]=[];
  for(const [d,rows] of [...groups(list,eventDate)].sort(([a],[b])=>a.localeCompare(b))){
   const at=sec(d)-day+18*3600;
   if(target(d))for(const m of rows){
    if(m.close<=at)early++;
    if(!openAt(m,at)||m.kind!=="greater"||!Number.isFinite(m.x))continue;
    open++;
    const state=viewRate(history,m.x,at);
    if(state.wins+state.losses>=3)jobs.push({m,d,at,signal:{creator:key,x:m.x,...state}});
   }
   history.push(rows);
  }
 }
 return {jobs,early,open,unknown};
}
export function viewBets(plans:Plan[],book:Map<string,Quote>){
 const possible:Bet[]=[];
 for(const p of plans){
  const q=book.get(p.m.ticker);
  if(!q||!Number.isFinite(p.m.y))continue;
  const b=best(p,q,Number(p.signal.p),.05);
  if(!b)continue;
  // Reserve a full week of carry to screen without consulting realized settlement time.
  const edge=b.edge!-(b.entry+b.fee)*.05*7/365;
  if(edge>=.05)possible.push({...b,edge});
 }
 return [...groups(possible,b=>b.date+"/"+b.signal.creator).values()].map(a=>
  a.sort((x,y)=>y.edge!-x.edge!||x.ticker.localeCompare(y.ticker))[0]);
}
