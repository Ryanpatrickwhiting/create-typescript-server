import {createHash} from "node:crypto";
import {gzipSync} from "node:zlib";
import {api,guard,json,log,out,save,stamp} from "./client.js";

// Two simple random blocks without replacement per stratum, chosen by SHA-256 rank.
// The seed and blocks are independent of all market contents.
const seed="parlay-feasibility-utc-v1";
const [mode,from,to] = process.argv.slice(2);
if(!["prints","closes"].includes(mode) || !from || !to) throw Error("supply prints|closes and inclusive UTC dates");
const width=mode==="prints"?20:120, span=mode==="prints"?10800:21600;
const reps=mode==="prints"?4:2;
function blocks(day:string,start:number) {
 return Array.from({length:span/width},(_,i)=>({i,hash:createHash("sha256").update([seed,mode,day,start,i].join("|")).digest("hex")}))
 .sort((a,b)=>a.hash.localeCompare(b.hash)).slice(0,reps).map(x=>start+x.i*width);
}
function integer(s:string,digits:number):bigint{
 if(typeof s!=="string"||!/^\d+(\.\d+)?$/.test(s)) throw Error("invalid decimal");
 const [w,f=""]=s.split(".");
 if(f.length>digits)throw Error("unexpected precision");return BigInt(w+f.padEnd(digits,"0"));
}
for(let dayTs=stamp(from);dayTs<=stamp(to);dayTs+=86400){
 const day=new Date(dayTs*1000).toISOString().slice(0,10);
 for(let hour=0;hour<86400;hour+=span)for(const offset of blocks(day,hour)){
 const start=dayTs+offset,end=start+width, tag=mode+"-"+day+"-"+offset;
 const set=new Set<string>(),cursors=new Set<string>(), rows:any[]=[];let cursor="",pages=0,raw=0,outside=0,complete=false,error="";
 let contracts=0n,yesPremium=0n,takerPremium=0n,blockPrints=0;
 try{
 do{
 let url:string;
 // The next second at the upper boundary is explicitly filtered on the client.
 if(mode==="prints")url=api("/markets/trades",{min_ts:start,max_ts:end,limit:1000,...(cursor?{cursor}:{})});
 else url=api("/markets",{status:"settled",mve_filter:"only",min_close_ts:start,max_close_ts:end,limit:1000,...(cursor?{cursor}:{})});
 const d=await json(url,tag);pages++;
 const list=d[mode==="prints"?"trades":"markets"]; if(!Array.isArray(list))throw Error("missing list"); raw+=list.length;
 for(const x of list){
 const ts=Date.parse(mode==="prints"?x.created_time:x.close_time);if(!Number.isFinite(ts))throw Error("missing time");
 if(ts<start*1000||ts>=end*1000){outside++;continue;}
 if(mode==="prints"){
 if(!x.ticker.startsWith("KXMVE")||set.has(x.trade_id))continue;set.add(x.trade_id);
 const n=integer(x.count_fp,2),yes=integer(x.yes_price_dollars,4),no=integer(x.no_price_dollars,4);
 const side=x.taker_outcome_side??x.taker_side;if(!["yes","no"].includes(side))throw Error("unknown side");
 contracts+=n;yesPremium+=n*yes;takerPremium+=n*(side==="yes"?yes:no);if(x.is_block_trade)blockPrints++;
 rows.push([x.trade_id,x.ticker]);
 }else{
 if(!x.mve_collection_ticker||!x.ticker.startsWith("KXMVE")||x.status!=="finalized")throw Error("filter mismatch");
 if(set.has(x.ticker))continue;set.add(x.ticker);
 rows.push([x.ticker,x.close_time,x.volume_fp,x.mve_collection_ticker,x.allowed_leg_misses??null,
 (x.mve_selected_legs||[]).map((leg:any)=>[leg.event_ticker,leg.market_ticker,leg.side])]);
 }
 }
 cursor=d.cursor||"";
 if(cursor&&cursors.has(cursor))throw Error("duplicate cursor");cursors.add(cursor);
 if(pages>=25&&cursor)throw Error("per-window page ceiling");
 }while(cursor);
 complete=true;
 }catch(e){error=String(e);if(/data limit|below 10.5|request cap/.test(error))throw e;}
 save(tag+".json.gz",gzipSync(Buffer.from(JSON.stringify({start,end,span,width,reps,pages,raw,outside,complete,error,
 contracts:String(contracts),yesPremium:String(yesPremium),takerPremium:String(takerPremium),blockPrints,rows}))));
 log(tag,complete?"window-complete":"partial");
 }
 console.log(mode,day,"done");
}
