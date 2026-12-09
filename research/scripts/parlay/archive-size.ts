import {createHash} from "node:crypto";
import {api,json,log,out,stamp} from "./client.js";
// Each positive-volume archived market contributes one unit when all of its trade
// quantities are divided by its lifetime volume and summed. No price is used.
const cutoff=stamp("2026-10-09"),first=stamp("2026-10-01"),last=stamp("2026-11-01");
const ranges:{a:number;b:number;n:number}[]=[];
function add(a:string,b:string,n:number){ranges.push({a:stamp(a),b:stamp(b),n});}
add("1970-01-01","2025-01-01",2);add("2025-01-01","2026-07-01",4);add("2026-07-01","2026-09-01",4);
add("2026-09-01","2026-09-24",6);
for(let a=stamp("2026-09-24");a<first;a+=86400)ranges.push({a,b:a+86400,n:2});
for(let a=first;a<cutoff;a+=21600)ranges.push({a,b:a+21600,n:2});
const hash=(s:string)=>createHash("sha256").update("archived-trade-volume-2026-v1|"+s).digest("hex");
const records:any[]=[];
for(const {a,b,n} of ranges){
 const width=2,N=(b-a)/width,starts=new Set<number>();
 // Rejection sampling removes modulo bias even for the long pre-launch stratum.
 for(let i=0;starts.size<n;i++){const u=Number.parseInt(hash(a+"|"+i).slice(0,12),16);
 if(u<2**48-(2**48%N))starts.add(a+width*(u%N));}
 for(const start of starts){
 const tag="archive-window-"+start;let pages=0;
 try{
 const all=new Map<string,any>();let cursor="";
 do{
 const d=await json(api("/historical/trades",{min_ts:start,max_ts:start+width,limit:1000,...cursor?{cursor}:{}}),tag);pages++;
 for(const t of d.trades){const ms=Date.parse(t.created_time);if(ms>=start*1000&&ms<(start+width)*1000&&t.ticker.startsWith("KXMVE"))all.set(t.trade_id,{id:t.trade_id,ticker:t.ticker,quantity:t.count_fp});}
 cursor=d.cursor||"";if(cursor&&pages>=20)throw Error("page ceiling");
 }while(cursor);
 const chosen=[...all.values()].sort((x,y)=>hash(x.id).localeCompare(hash(y.id))).slice(0,24);
 let sum=0,unknown=0;const aud:any[]=[];
 if(chosen.length){
 const ids=[...new Set(chosen.map(t=>t.ticker))];const d=await json(api("/historical/markets",{tickers:ids.join(","),limit:1000}),tag+"-records");pages++;
 if(d.cursor||d.markets.some((m:any)=>!ids.includes(m.ticker)))throw Error("archive ticker filter mismatch");
 const byId=new Map<string,any>(d.markets.map((m:any)=>[m.ticker,m]));
 const missing=ids.filter(id=>!byId.has(id));let live=new Set<string>();
 if(missing.length){const d=await json(api("/markets",{tickers:missing.join(","),limit:1000}),tag+"-live");pages++;live=new Set(d.markets.map((x:any)=>x.ticker));}
 for(const t of chosen){const m=byId.get(t.ticker);
 if(!m&&!live.has(t.ticker))unknown++;
 const eligible=!!(m?.mve_collection_ticker&&m.status==="finalized"&&Date.parse(m.close_time)>=first*1000&&Date.parse(m.close_time)<last*1000);
 if(eligible){if(!(Number(m.volume_fp)>=Number(t.quantity)&&Number(t.quantity)>0))throw Error("unusable lifetime volume");sum+=Number(t.quantity)/Number(m.volume_fp);}
 aud.push({...t,inArchive:!!m,inLive:live.has(t.ticker),eligible,close:m?.close_time,volume:m?.volume_fp});
 }
 }
 records.push({a,b,n,width,N,start,pages,prints:all.size,k:chosen.length,unknown,value:chosen.length?all.size/chosen.length*sum:0,aud});log(tag,"window-complete");
 }catch(e){records.push({a,b,n,width,N,start,pages,error:String(e)});console.log(tag,String(e));}
 }
}
out("archive-estimator",records);console.log("archive sampled windows",records.length,"errors",records.filter(x=>x.error).length,"unresolved",records.reduce((s,x)=>s+(x.unknown||0),0));
