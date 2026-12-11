import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {out,progress,check} from './public.js';
import {load,cached,read,series,sensors,clear,page,digest} from './inputs.js';
import {quote,unpack,summary,split,groups,type Plan,type Bet,type Quote} from '../../src/edgesearch/math.js';

export const markets=(s:string)=>unpack(JSON.parse(read(s)));
export const qs=(p:Plan)=>p.m.ticker;
export async function quotes(id:string,plans:Plan[],period=1,exact=false){
 const span=period===60?21600:exact?60:600;
 const n=period*60;
 const ans=new Map<string,Quote>();
 const work=[...plans].sort((a,b)=>a.at-b.at||qs(a).localeCompare(qs(b)));
 if(new Set(work.map(qs)).size!==work.length)throw Error("duplicate ticker");
 let batches=0,absent=0;
 for(let i=0;i<work.length;){
  const batch=work.slice(i,i+1);
  const start=work[i].at-span;
  const archived=id==="E008"||id==="E009"&&work[i].m.paid<Date.parse("2026-10-12")/1000;
  while(i+batch.length<work.length&&batch.length<60&&!archived){
   const next=work[i+batch.length];
   if((next.at-start+n)*(batch.length+1)>9900*n)break;
   batch.push(next);
  }
  const tickers=batch.map(qs);
  const route=(archived?"/historical/markets/"+tickers[0]+"/candlesticks?":"/markets/candlesticks?market_tickers="+tickers.join(",")+"&")+
    "period_interval="+period+"&start_ts="+start+"&end_ts="+batch.at(-1)!.at;
  const pairs=JSON.parse(await cached(id+"-"+digest(route),async()=>{
   const response=await page(route);
   const source=archived?[response]:response.markets;
   const bars=new Map<string,any[]>();
   for(const a of source){
    const k=a.market_ticker??a.ticker;
    if(!tickers.includes(k)||bars.has(k))throw Error("candle key "+k);
    bars.set(k,a.candlesticks??[]);
   }
   return JSON.stringify(batch.map(p=>[qs(p),bars.has(qs(p))?quote(bars.get(qs(p))!,p.at,span)??null:"absent"]));
  }));
  for(const [ticker,q] of pairs){
   if(q==="absent")absent++;
   else if(q)ans.set(ticker,q);
  }
  i+=batch.length;
  if(++batches%40===0)progress(id+" quotes "+i+"/"+work.length);
 }
 console.log(id,{wanted:work.length,batches,absent,usable:ans.size});
 return ans;
}
export function verify(id:string,bets:Bet[]){
 const cut=id==="E008"?"2025-01-05":id==="E009"?"2026-09-20":split;
 if(groups(bets,b=>b.event).size!==bets.length)throw Error("repeated event");
 for(const b of bets){
  if(b.entry<=0||b.entry>=1||![0,1].includes(b.outcome)||!Number.isFinite(b.net)||b.t>b.at)throw Error("bet");
 }
 return {early:summary(bets.filter(b=>b.date<cut)),late:summary(bets.filter(b=>b.date>=cut))};
}
export async function run(id:string,calc:()=>Promise<{bets:Bet[];audit:unknown}>){
 const file=join(out,id+".jsonl");
 if(existsSync(file)){
  const bets=readFileSync(file,"utf8").split("\n").filter(Boolean).map(s=>JSON.parse(s));
  console.log(id,verify(id,bets));
  return;
 }
 if(!process.argv.includes("--collect"))throw Error("No table. --collect requires a new request budget.");
 await load(id);
 const {bets,audit}=await calc();
 bets.sort((a,b)=>a.at-b.at||a.ticker.localeCompare(b.ticker));
 const result=verify(id,bets);
 const report={id,...result,audit};
 const body=bets.map(x=>JSON.stringify(x)+"\n").join("");
 if(check().used+Buffer.byteLength(body)>295000000)throw Error('size');
 writeFileSync(file,body,{flag:"wx"});
 writeFileSync(join(out,id+".json"),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
 const l=result.late;
 progress(id+" scored later n="+l.n+" mean="+l.mean.toFixed(4)+"c SE="+l.se.toFixed(4)+"c t="+l.t.toFixed(3));
 const keys=[...series[id],...(id==="E001"?["LAX"]:id==="E007"?sensors:id==="E008"?["TSA2023","TSA2024","TSA2025","TSA2026"]:[])];
 for(const s of readdirSync(out))if(s.startsWith("R1-stage-"+id+"-"))keys.push(s.slice(9));
 for(const s of keys)clear(s);
}
