import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {fields,loadRows,save,lines} from "./r2-score.js";
import {progress,k,cached,clear} from "./r2-public.js";
import {sec,stats,groups,type Bet} from "../../src/edgesearch/math.js";
import {rest,print,restSummary,type Print} from "../../src/edgesearch/information.js";

const read=(name:string)=>JSON.parse(readFileSync(fields(name,".json"),"utf8"));
const {series,overrides,cutoff}=read("R5-metadata");
assert.equal(overrides.event_fee_changes.length,0);
async function verify(id:string,b:Bet){
 const s=series.find((r:any)=>r.ticker===b.ticker.split("-")[0]);
 assert(s?.fee_type==="quadratic"&&s.fee_multiplier===1);
 const until=Math.min(b.at+1800,Number(b.signal.close));
 const split=sec(cutoff.trades_created_ts);
 const limit=Math.ceil(until);
 const key=b.ticker+" "+b.at+" "+limit;
 return cached(id,key,async()=>{
  const tape:Print[]=[];
  for(const old of [true,false]){
   const start=old?b.at:Math.max(split,b.at),end=old?Math.min(split,limit):limit;
   if(start>=end)continue;
   const route=(old?"/historical/trades?":"/markets/trades?")+"ticker="+encodeURIComponent(b.ticker)+"&min_ts="+start+"&max_ts="+end+"&limit=1000";
   let cursor="";
   do{
    const j=await k(route+(cursor?"&cursor="+encodeURIComponent(cursor):""));
    for(const a of j.trades){
     const p=print({...a,taker_side:a.taker_outcome_side??a.taker_side},b.ticker);
     if(old===(p.ts<split))tape.push(p);
    }
    cursor=j.cursor;
   }while(cursor);
  }
  assert.equal(tape.length,new Set(tape.map(p=>p.id)).size);
  return {...rest(b,tape,0),prints:tape.length};
 });
}
for(const id of process.argv.filter(s=>/^E0(69|7[01259])$/.test(s))){
 const s=read(id), file="-maker.ndjson";
 if(!(s.info.gain.mean>0||s.audit?.calibration?.gain.mean>0||s.audit?.panel?.gain.mean>0)){
  console.log(id,"no incremental information");continue;
 }
 if(existsSync(fields(id,file))){console.log(id,restSummary(loadRows(id,file)));continue}
 if(!process.argv.includes("--collect"))throw Error("requires --collect");
 const bets=loadRows<Bet>(id).filter(b=>b.date>=s.cut);
 const rows=[];
 progress(id+" resting orders "+bets.length);
 for(const b of bets){
  rows.push(await verify(id,b));
  if(rows.length%50===0)progress(id+" prints "+rows.length+"/"+bets.length);
 }
 const daily=stats([...groups(rows,r=>r.date).values()].map(g=>g.reduce((s,r)=>s+r.dollars,0)));
 const r={...restSummary(rows),daily};
 save(id,file,lines(rows));save(id,"-maker.json",JSON.stringify(r,null,2));
 progress(id+" resting "+r.filled.n+"/"+r.all.n+" net cents per intended unit "+r.all.mean.toFixed(4)+" t="+r.all.t.toFixed(2));
 console.log(id,r);
 clear(id);
}
