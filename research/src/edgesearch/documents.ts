import {sec,date,day,groups,openAt,mean,stats,type Market,type Plan} from "./math.js";

export const plain=(s:string)=>s.replace(/<!--[\s\S]*?-->/g," ").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ")
 .replace(/<[^>]*>/g," ").replace(/&(?:nbsp|#160);/gi," ").replace(/&amp;/g,"&").replace(/\s+/g," ").trim();
export function word(label:string){
 const w=label.toLowerCase().trim().replace(/\s+/g," ");
 return /^[a-z0-9][a-z0-9 -]*$/.test(w)&&/[a-z]/.test(w)&&!/\b\d+\s*(times?|x|or more)\b/.test(w)?w:"";
}
export function count(body:string,label:string){
 const w=word(label);
 if(!w)return NaN;
 return body.toLowerCase().replace(/\s+/g," ").match(new RegExp("\\b"+w+"s?\\b","g"))?.length??0;
}
export const contentSignal=(n:number)=>.04*(Math.log1p(n)-.5);
export function schedule(subtitle:string){
 const m=subtitle.match(/^(?:On )?([A-Za-z]{3,9} \d{1,2}, 20\d\d)$/);
 return m?sec(m[1]+" 00:00 UTC"):NaN;
}
type Term=Market&{series:string;label:string;subtitle:string};
export function peers(rows:Term[]){
 const simple=rows.filter(m=>word(m.label));
 const idx=groups(simple,m=>word(m.label));
 const plans:Plan[]=[];
 for(const [,terms] of groups(rows,m=>m.event)){
  const at=(Math.floor(Math.min(...terms.map(m=>m.open))/day)+1.5)*day;
  const call=schedule(terms[0].subtitle);
  if(!(at<call&&date(call)<="2026-12-10"))continue;
  const options=terms.filter(m=>openAt(m,at)&&word(m.label)).map(m=>{
   const prior=idx.get(word(m.label))!.filter(r=>r.series!==m.series&&r.paid<at&&r.paid>=at-60*day&&(r.y===0||r.y===1))
    .sort((a,b)=>a.paid-b.paid||a.ticker.localeCompare(b.ticker));
   const panel=[...new Map(prior.map(r=>[r.series,r])).values()].map(r=>({ticker:r.ticker,paid:r.paid,y:r.y}));
   return {m,at,d:date(at),signal:{word:word(m.label),call,panel,p:(1+panel.reduce((n,r)=>n+r.y,0))/(panel.length+2)}};
  }).filter(p=>p.signal.panel.length>=3).sort((a,b)=>b.signal.panel.length-a.signal.panel.length||a.m.ticker.localeCompare(b.m.ticker));
  if(options.length)plans.push(options[0]);
 }
 return plans;
}
export function statement(html:string,d:string,calendar:string){
 const m=plain(html).match(/For release at 2:00 p\.m\. (EST|EDT)([\s\S]+?)For media inquiries/i);
 const match=plain(calendar).match(/2:30 p\.m\. FOMC Press Conference (\d+)/i);
 if(!m||!match||Number(match[1])!==Number(d.slice(-2)))return;
 const t=sec(d+"T14:00:00"+(m[1]==="EST"?"-05:00":"-04:00"));
 return {body:m[2].replace(/^\s*Share\s*/,""),t,call:t+1800};
}
export function article(html:string){
 const block=html.match(/<article[^>]+class="(?:full-news-article|node node--nir-news--full)[^>]*>([\s\S]*?)<\/article>/i);
 const schema=html.match(/"datePublished":\s*"([^\s"]+[-+]\d\d:?\d\d)"/);
 const amd=html.match(/<time datetime="([^"]+)"[^>]*>[^<]* (EST|EDT)\s*<\/time>/i);
 if(!block||(!schema&&!amd))throw Error("no article time");
 const text=plain(block[1]);
 const time=schema?schema[1]:amd![1]+(amd![2]==="EST"?"-05:00":"-04:00");
 const t=Math.ceil(sec(time)/60)*60;
 const callMatch=text.match(/conference call at [^()]{0,55}?(?:\()?(8:00 AM U.S. Eastern Time|5:00 p\.m\. ET|5:00 p\.m\. Eastern Time)/i);
 if(!callMatch||!Number.isFinite(t))throw Error("verify clock "+text.match(/.{0,30}conference call.{0,125}/i)?.[0]);
 const call=sec(time.slice(0,10)+"T"+(callMatch[1].startsWith("8")?"08":"17")+":00:00"+time.slice(19).match(/[-+]\d\d:?\d\d$/)![0]);
 if(!(call>t+600&&call<t+day))throw Error("no window");
 return {time,t,call,body:text};
}
export interface Change {n:number;delta:number}
export function contrast(a:Change[]){
 const present=a.filter(x=>x.n>0),absent=a.filter(x=>x.n===0);
 if(!present.length||!absent.length)return;
 const diff=mean(present.map(x=>x.delta))-mean(absent.map(x=>x.delta));
 const z=mean(a.map(x=>Math.log1p(x.n)));
 const slope=a.reduce((s,x)=>s+x.delta*(Math.log1p(x.n)-z),0)/a.reduce((s,x)=>s+(Math.log1p(x.n)-z)**2,0);
 return {diff,slope};
}
export function compare(a:{event:string;n:number;mids:(number|null)[];y:number}[]){
 // Indices are -1, +1, +5, +10, last minute before call, settlement.
 return [1,2,3,4,5].map(i=>{
  const diffs=[];
  let pairs=0;
  for(const call of groups(a,x=>x.event).values()){
   const z:Change[]=[];
   for(const x of call){
    const now=i===5?x.y:x.mids[i],before=x.mids[i===5?3:0];
    if(now!==null&&before!==null&&(i!==5||[0,1].includes(now)))z.push({n:x.n,delta:now-before});
   }
   const c=contrast(z);
   if(c){diffs.push(c);pairs+=z.length}
  }
  return {i,pairs,diff:stats(diffs.map(x=>x.diff)),slope:stats(diffs.map(x=>x.slope))};
 });
}
