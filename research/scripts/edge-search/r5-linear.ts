import {readFileSync,existsSync} from "node:fs";
import assert from "node:assert/strict";
import {metal} from "./r5-metal.js";
import {fields,lines,save,loadRows} from "./r2-score.js";
import {progress,clear} from "./r2-public.js";
import {flows,settleFlows,slope,cut,type FlowId} from "../../src/edgesearch/metalFlow.js";

export async function linear(id:FlowId){
 if(existsSync(fields(id,".json"))){
  const rows=loadRows<ReturnType<typeof flows>["rows"][number]>(id,"-perp.ndjson");
  const info=slope(rows.filter(r=>r.date>=cut));
  const {bets,early,late}=settleFlows(id,rows);
  assert.equal(lines(bets),readFileSync(fields(id,"-bets.ndjson"),"utf8"));
  const result=JSON.parse(readFileSync(fields(id,".json"),"utf8"));
  for(const [key,v] of Object.entries({info,early,late}))assert.deepEqual(JSON.parse(JSON.stringify(v)),result[key]);
  console.log(id,info,late);
  return;
 }
 if(!process.argv.includes("--collect"))throw Error("use --collect --metal");
 const symbols=id==="E077"?["KXPLATINUMPERP","KXPALLADIUMPERP"]:["KXGOLDPERP"];
 const data=[];
 for(const t of symbols)data.push(await metal(t));
 const {rows,audit}=flows(id,data);
 const info=slope(rows.filter(r=>r.date>=cut));
 console.log("Information",info);
 const {bets,early,late}=settleFlows(id,rows);
 const report={id,cut,info,audit,early,late,symbols};
 save(id,"-perp.ndjson",lines(rows));save(id,"-bets.ndjson",lines(bets));save(id,".json",JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
 progress("metals "+id+" slope="+info.slope.toFixed(4)+" n="+late.n+" mean USD="+late.mean.toFixed(4)+" SE="+late.se.toFixed(4)+" t="+late.t.toFixed(3));
 if(id==="E077")clear(id);
 if(["E076","E078"].every(s=>existsSync(fields(s,".json"))))clear("E076");
}
