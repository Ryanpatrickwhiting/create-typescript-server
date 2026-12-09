import {createHash} from "node:crypto";
import {gzipSync} from "node:zlib";
import {api,json,log,save,stamp} from "./client.js";
const [from,to]=process.argv.slice(2);
const second=5;
for(let day=stamp(from);day<=stamp(to);day+=86400){
 const date=new Date(day*1000).toISOString().slice(0,10),groups:number[][]=[[],[],[]];
 for(let offset=0;offset<86400;offset+=second)groups[offset%900===0?0:offset%60===0?1:2].push(offset);
 for(const [group,offsets] of groups.entries()){
 const rank=(o:number)=>createHash("sha256").update("parlay-close-clock-v1|"+date+"|"+o).digest("hex");
 const chosen=offsets.map(o=>({o,rank:rank(o)})).sort((x,y)=>x.rank.localeCompare(y.rank)).slice(0,2);
 for(const {o} of chosen){
 const start=day+o,end=start+second,tag="frame-"+date+"-"+o;
 const idx=new Set<string>();const rows:any[]=[];let pages=0,raw=0,outside=0,cursor="",error="",complete=false;
 try{const cursors=new Set<string>();do{
 const d=await json(api("/markets",{status:"settled",mve_filter:"only",min_close_ts:start,max_close_ts:end,limit:1000,...cursor?{cursor}:{}}),tag);pages++;raw+=d.markets.length;
 for(const m of d.markets){
 const t=Date.parse(m.close_time);if(t<start*1000||t>=end*1000){outside++;continue;}
 if(!Number.isFinite(t)||!m.mve_collection_ticker||!m.ticker.startsWith("KXMVE")||m.status!=="finalized"||!/^\d+\.\d+$/.test(m.volume_fp))throw Error("market filter mismatch");
 if(idx.has(m.ticker))continue;idx.add(m.ticker);
 rows.push([m.ticker,m.close_time,m.volume_fp,m.mve_collection_ticker,m.allowed_leg_misses??null,(m.mve_selected_legs||[]).map((leg:any)=>[leg.event_ticker,leg.market_ticker,leg.side])]);
 }cursor=d.cursor||"";
 if(cursor&&cursors.has(cursor))throw Error("cursor repeated");cursors.add(cursor);
 if(cursor&&pages>=100)throw Error("bucket exceeds 100 pages");
 }while(cursor);complete=true;
 }catch(e){error=String(e);if(/data limit|below 10.5|request cap/.test(error))throw e;}
 save(tag+".json.gz",gzipSync(Buffer.from(JSON.stringify({start,end,width:second,span:offsets.length*second,reps:2,N:offsets.length,group,day,pages,raw,outside,complete,error,rows}))));
 log(tag,complete?"window-complete":"partial");
 }
 }
 console.log("frame",date);
}
