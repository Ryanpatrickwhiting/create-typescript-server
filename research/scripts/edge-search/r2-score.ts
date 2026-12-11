import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {out,check} from "./public.js";
import {clear,progress} from "./r2-public.js";
import {observe,information,take,type Observation} from "../../src/edgesearch/information.js";
import type {Plan,Quote} from "../../src/edgesearch/math.js";
export const fields=(id:string,ext:string)=>join(out,id+ext);
export function loadRows<T>(id:string,ext=".jsonl"):T[]{
 return readFileSync(fields(id,ext),"utf8").split("\n").filter(Boolean).map(s=>JSON.parse(s));
}
export const lines=(a:unknown[])=>a.map(x=>JSON.stringify(x)+"\n").join("");
export function save(id:string,ext:string,s:string){
 if(check().used+Buffer.byteLength(s)>295000000)throw Error("disk limit");
 writeFileSync(fields(id,ext),s,{flag:"wx"});
}
export function finish(id:string,cut:string,plans:Plan[],quotes:Map<string,Quote>,audit:object){
 const rows=observe(plans,quotes);
 const info=information(rows,cut);
 console.log("Information",info);
 const {bets,...res}=take(rows,cut);
 const report={id,cut,info,...res,plans:plans.length,quotes:quotes.size,audit};
 save(id,"-signals.ndjson",lines(rows));
 save(id,".jsonl",lines(bets));
 save(id,".json",JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
 const l=res.late;
 progress(id+" Brier gain "+info.gain.mean.toFixed(6)+" later n="+l.n+" mean="+l.mean.toFixed(4)+"c SE="+l.se.toFixed(4)+"c t="+l.t.toFixed(3));
 clear(id);
}
export function replay(id:string){
 const meta=JSON.parse(readFileSync(fields(id,".json"),"utf8"));
 const rows=loadRows<Observation>(id,"-signals.ndjson");
 const {bets,...stats}=take(rows,meta.cut);
 if(lines(bets)!==readFileSync(fields(id,".jsonl"),"utf8"))throw Error("bet mismatch");
 console.log(id,JSON.stringify({info:information(rows,meta.cut),...stats}));
}
export async function run(id:string,cut:string,fn:()=>Promise<{plans:Plan[];quotes:Map<string,Quote>;audit:object}>){
 if(existsSync(fields(id,".json")))return replay(id);
 if(!process.argv.includes("--collect"))throw Error("No scored table. Collection requires explicit flag and available budget.");
 const {plans,quotes,audit}=await fn();
 finish(id,cut,plans,quotes,audit);
}
