import {cached,get,k,progress} from "./r2-public.js";
import {sec,date,day,quote,type Market,type Plan,type Quote} from "../../src/edgesearch/math.js";
export type M=Market & {cap:number;label:string;title:string;old:boolean};
export const end="2026-12-10";
export const ymd=(t:number)=>date(t);
export async function list(id:string,s:string,start:string,filter=""){
 const all=new Map<string,M>();
 for(const old of [false,true]){
  if(old&&start>"2026-10-12")continue;
  let cursor="";
  for(let i=0;i<200;i++){
   const route=(old?"/historical/markets?":"/markets?status=settled&")+
     "series_ticker="+s+"&limit=1000"+(cursor?"&cursor="+encodeURIComponent(cursor):"");
   const page:{ms:M[];cursor:string}=await cached(id,route+"|"+start+"|"+filter,async()=>{
    const j=await k(route);
    const ms:M[]=[];
    for(const r of j.markets){
     if(r.close_time.slice(0,10)<start||filter&&!new RegExp(filter).test(r.event_ticker))continue;
     if(id==="E062"&&s!=="KXNBA2D"&&r.floor_strike!==9.5)continue;
     if(id==="E071"&&r.floor_strike!==29.5)continue;
     if(id==="E063"&&s==="KXATPSETWINNER"&&r.ticker.split("-")[2]!=="1")continue;
     ms.push({ticker:r.ticker,event:r.event_ticker,kind:r.strike_type??"",x:r.floor_strike??null,cap:r.cap_strike??null,open:sec(r.open_time),close:sec(r.close_time),paid:sec(r.settlement_ts),expected:sec(r.expected_expiration_time),
      y:r.result==="yes"?1:r.result==="no"?0:-1,rules:id==="E053"||id==="E061"||id==="E079"?r.rules_primary??"":"",value:r.expiration_value??"",label:r.yes_sub_title??"",title:s==="KXTRUMPMENTION"?r.title??"":"",old});
    }
    return {ms,cursor:j.markets.length&&j.markets.every((r:any)=>r.close_time.slice(0,10)<start)?"":j.cursor??""};
   });
   for(const r of page.ms){
    if(r.x==null)r.x=NaN;
    if(r.cap==null)r.cap=NaN;
    if(!r.paid)r.paid=NaN;
    all.set(r.ticker,r);
   }
   cursor=page.cursor;
   if(!cursor)break;
   if(i===199)throw Error("listing budget");
  }
 }
 const ms=[...all.values()];
 progress(id+" "+s+" "+ms.length+" markets, first close "+(ms.length?date(Math.min(...ms.map(x=>x.close))):"none"));
 return ms;
}
export async function book(id:string,ps:Plan[],period=1,span=3600){
 const work=ps.slice().sort((a,b)=>a.at-b.at||a.m.ticker.localeCompare(b.m.ticker));
 const ans=new Map<string,Quote>();
 if(new Set(ps.map(p=>p.m.ticker)).size!==ps.length)throw Error("nonunique plan");
 const archived=(p:Plan)=>(p.m as M).old;
 for(let i=0;i<work.length;){
  const batch=work.slice(i,i+1),start=work[i].at-span;
  const old=archived(work[i]);
  while(!old&&i+batch.length<work.length&&batch.length<60){
   const p=work[i+batch.length];
   if(archived(p)||(p.at-start+60*period)*(batch.length+1)>9700*period*60)break;
   batch.push(p);
  }
  const keys=batch.map(p=>p.m.ticker);
  const route=(old?"/historical/markets/"+keys[0]+"/candlesticks?":"/markets/candlesticks?market_tickers="+keys.join(",")+"&")+"period_interval="+period+"&start_ts="+start+"&end_ts="+batch.at(-1)!.at;
  const values:(Quote|null)[]=await cached(id,route+JSON.stringify(batch.map(p=>p.at)),async()=>{
    const j=await k(route);
    const bars=old?[j]:j.markets;
    return batch.map(p=>{
      const m=bars.find((b:any)=>(b.market_ticker??b.ticker)===p.m.ticker);
      if(old&&!m)throw Error("unexpected historical ticker");
      return quote(m?.candlesticks??[],p.at,span)??null;
    });
  });
  values.forEach((q,j)=>{if(q)ans.set(keys[j],q)});
  i+=batch.length;
  if(i%50===0||i===work.length)progress(id+" quotes "+i+"/"+work.length+" usable "+ans.size);
 }
 return ans;
}
export async function fred(id:string,names:string){
 const url="https://fred.stlouisfed.org/graph/fredgraph.csv?id="+names;
 return cached(id,url,async()=>{
  const [header,...lines]=(await get(url)).trim().split(/\r?\n/);
  if(header!=="observation_date,"+names)throw Error("columns: "+header);
  return lines.map(s=>s.split(",")).filter(a=>a[0]>="2022-04-01").map(([d,...v])=>({d,v:v.map(Number)}));
 });
}
export function lag<T extends {d:string}>(a:T[],d:string){
 return a.findLast(x=>sec(x.d)<=sec(d)-3*day&&sec(x.d)>=sec(d)-7*day);
}
