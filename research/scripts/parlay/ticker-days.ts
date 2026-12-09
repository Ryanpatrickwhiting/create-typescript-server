import {createHash} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {join} from "node:path";
import {api,json,log,market,out,root} from "./client.js";
const results:any[]=[];
for(const file of readdirSync(root).filter(f=>f.startsWith("prints-")&&f.endsWith(".json.gz")).sort()){
 const w=JSON.parse(gunzipSync(readFileSync(join(root,file))).toString());
 if(!w.complete)throw Error("incomplete first stage");
 if(!w.rows.length){results.push({start:w.start,value:0,n:0});continue;}
 const rank=(id:string)=>createHash("sha256").update("parlay-daily-unique-v1|"+id).digest("hex");
 let selected=w.rows[0],best=rank(selected[0]);for(const row of w.rows.slice(1)){const key=rank(row[0]);if(key<best){selected=row;best=key;}}
 const [id,ticker]=selected,day=Math.floor(w.start/86400)*86400;
 const seen=new Set();let cursor="",pages=0,fillTime="",totalCents=0n;
 try{
 do{const d=await json(api("/markets/trades",{ticker,min_ts:day,max_ts:day+86400,limit:1000,...cursor?{cursor}:{}}),"ticker-day");
 for(const t of d.trades){const ts=Date.parse(t.created_time)/1000;if(ts<day||ts>=day+86400||seen.has(t.trade_id))continue;
 if(t.ticker!==ticker)throw Error("ticker mismatch");seen.add(t.trade_id);totalCents+=BigInt(t.count_fp.replace(".",""));if(t.trade_id===id)fillTime=t.created_time;}
 cursor=d.cursor||"";pages++;if(pages>=15&&cursor)throw Error("large ticker");
 }while(cursor);
 if(!fillTime)throw Error("missing sampled print");
 results.push({start:w.start,n:w.rows.length,ticker,id,dayPrints:seen.size,dayContractHundredths:String(totalCents),pages,value:w.rows.length/seen.size});
 // A few actual fills spanning all three days. Retain candle timestamps and field names only.
 if(!results.slice(0,-1).some(r=>Math.floor(r.start/43200)===Math.floor(w.start/43200))){
 const d=await json(api("/markets/"+ticker),"input-market");const m=market(d.market);const legs=d.market.mve_selected_legs||[];
 const end=Math.floor((Date.parse(fillTime)-1)/60000)*60;
 const snapshots=[];
 for(const leg of legs.slice(0,3)){
 const series=leg.event_ticker.split("-")[0];
 const u=api("/series/"+series+"/markets/"+leg.market_ticker+"/candlesticks",{start_ts:end-86400,end_ts:end,period_interval:1});
 try{const d=await json(u,"input-candles");const both=d.candlesticks.filter((c:any)=>c.end_period_ts<=end&&c.yes_bid?.close_dollars!=null&&c.yes_ask?.close_dollars!=null);
 snapshots.push({url:u,n:d.candlesticks.length,twoSided:both.length,last:both.at(-1)?.end_period_ts??null,fields:Object.keys(d.candlesticks[0]||{})});}catch(e){snapshots.push({url:u,error:String(e)});}
 }
 out("inputs-"+w.start,{fillTime,market:m,snapshots});
 }
 }catch(e){console.log("error",w.start,String(e));log("ticker-day","partial");if(!results.some(r=>r.start===w.start))results.push({start:w.start,error:String(e)});}
}
out("ticker-days",results);console.log("ticker-day windows",results.length,"missing",results.filter(r=>r.error).length);
