import {readFileSync,existsSync} from "node:fs";
import {fields,loadRows,save,lines} from "./r2-score.js";
import {progress,k,cached,clear} from "./r2-public.js";
import {sec,type Bet} from "../../src/edgesearch/math.js";
import {rest,print,restSummary,type Print} from "../../src/edgesearch/information.js";
async function tape(id:string,b:Bet){
 const old=b.at<sec("2026-10-12");
 const url=(old?"/historical/trades?":"/markets/trades?")+"ticker="+encodeURIComponent(b.ticker)+
  "&min_ts="+b.at+"&max_ts="+Math.min(b.at+1800,Math.ceil(Number(b.signal.close)),Number(b.signal.call??Infinity))+"&limit=1000";
 return cached(id,url,async()=>{
  let cursor="";
  const seen=new Set<string>(),hits:Print[]=[];
  for(let i=0;i<20;i++){
   const r=await k(url+(cursor?"&cursor="+encodeURIComponent(cursor):""));
   for(const a of r.trades){
    const p=print(a,b.ticker);
    if(seen.has(p.id))throw Error("duplicate trade");
    seen.add(p.id);
    hits.push(p);
   }
   cursor=r.cursor;
   if(!cursor)break;
  }
  if(cursor)throw Error("tape truncated");
  const end=Math.min(Number(b.signal.close),Number(b.signal.call??Infinity));
  return {...rest({...b,signal:{...b.signal,close:end}},hits),prints:seen.size};
 });
}
for(const id of process.argv.slice(2).filter(x=>/^E\d{3}$/.test(x))){
 const meta=JSON.parse(readFileSync(fields(id,".json"),"utf8"));
 if(!(meta.info.gain.mean>0))continue;
 const file="-maker.ndjson";
 if(existsSync(fields(id,file))){
  console.log(id,restSummary(loadRows(id,file)));
  continue;
 }
 if(!process.argv.includes("--collect"))throw Error("No print table");
 if(process.argv.includes("--r3")||process.argv.includes("--r4")){
  const {series,overrides}=JSON.parse(readFileSync(fields(process.argv.includes("--r4")?"R4":"R3","-metadata.json"),"utf8"));
  if(overrides.event_fee_changes.length)throw Error("check overrides");
  for(const b of loadRows<Bet>(id)){
   const key=b.ticker.split("-")[0];
   const s=series.find((r:any)=>r.ticker===key||r.ticker==="KX"+key);
   if(s?.fee_type!=="quadratic"||s.fee_multiplier!==1)throw Error("verify maker fee for "+key);
  }
 }else if(!["E010","E011","E012","E013","E015","E023","E026","E027","E028","E041","E042"].includes(id))throw Error("check maker schedule first");
 const bets=loadRows<Bet>(id).filter(b=>b.date>=meta.cut);
 const rows=[];
 for(const b of bets)rows.push(await tape(id,b));
 save(id,file,lines(rows));
 const report=restSummary(rows);
 save(id,"-maker.json",JSON.stringify(report,null,2));
 progress(id+" maker "+report.filled.n+"/"+report.all.n+" mean per intended "+report.all.mean.toFixed(4)+"c t="+report.all.t.toFixed(3));
 console.log(report);
 clear(id);
}
