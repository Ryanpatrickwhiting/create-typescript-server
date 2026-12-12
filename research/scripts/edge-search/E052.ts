import {existsSync} from "node:fs";
import {cached,k,progress} from "./r2-public.js";
import {run,save,lines,fields} from "./r2-score.js";
import {words} from "./r4-earn.js";
import {release,releases} from "./r4-docs.js";
import {word,count,contentSignal,compare} from "../../src/edgesearch/documents.js";
import {quote,date,openAt,mid,type Plan,type Quote} from "../../src/edgesearch/math.js";
const id="E052";
await run(id,"2026-07-01",async()=>{
 const all=[],plans:Plan[]=[],quotes=new Map<string,Quote>(),calls=[];
 for(const [key,url] of releases){
  const series="KXEARNINGSMENTION"+key.split("-")[0],event="KXEARNINGSMENTION"+key;
  const {t,call,body,time}=await release(url),at=t+600;
  const ms=(await words(series)).filter(m=>m.event===event);
  if(!ms.length)throw Error(event);
  const open=ms.filter(m=>openAt(m,at)),options:Plan[]=[];
  const d=date(at);
  for(const m of ms){
   if(m.open>=call||m.close<=t-3600)continue;
   const path=(m.old?"/historical/markets/"+m.ticker+"/candlesticks?":"/markets/candlesticks?market_tickers="+m.ticker+"&")+
    "period_interval=1&start_ts="+(t-3600)+"&end_ts="+call;
   const bars=await cached<Quote[]>(id,path,async()=>{
    const data=await k(path),r=m.old?data:data.markets[0];
    if(!r)return [];
    if((r.market_ticker??r.ticker)!==m.ticker)throw Error("misaligned ticker");
    return r.candlesticks.flatMap((c:any)=>quote([c],c.end_period_ts,60)??[]);
   });
   const w=word(m.label);
   if(!openAt(m,at)||!w)continue;
   const n=count(body,w),x=contentSignal(n);
   const window=[t-60,t+60,t+300,at,call-60];
   const mids=window.map(t=>{const q=bars.find(b=>b.t===t);return q?mid(q):null});
   const q=bars.find(b=>b.t===at);
   all.push({event,ticker:m.ticker,w,n,x,d,t,call,mids,y:m.y});
   if(!q)continue;
   options.push({d,at,m,signal:{word:w,n,x,call,t,time,url}});
   quotes.set(m.ticker,q);
  }
  options.sort((a,b)=>Math.abs(Number(b.signal.x))-Math.abs(Number(a.signal.x))||a.m.ticker.localeCompare(b.m.ticker));
  if(options.length)plans.push(options[0]);
  calls.push({event,url,time,t,call,ms:ms.length,open:open.length,quoted:options.length});
  progress(id+" "+event+" entry quotes "+options.length+"/"+open.length);
 }
 if(!existsSync(fields(id,"-words.ndjson")))save(id,"-words.ndjson",lines(all));
 const audit={calls,terms:all.length,change:compare(all),lateChange:compare(all.filter(r=>r.d>="2026-07-01"))};
 return {plans,quotes,audit};
});
