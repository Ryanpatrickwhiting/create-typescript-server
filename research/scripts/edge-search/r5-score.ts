import {existsSync,readFileSync} from "node:fs";
import {information,take,type Observation} from "../../src/edgesearch/information.js";
import {paired} from "../../src/edgesearch/pairedScore.js";
import {groups,stats} from "../../src/edgesearch/math.js";
import {contrast,training} from "../../src/edgesearch/calibration.js";
import {save,fields,lines,replay} from "./r2-score.js";
import {progress,clear} from "./r2-public.js";

export function start(id:string){
 if(existsSync(fields(id,".json"))){replay(id);return false;}
 if(!process.argv.includes("--collect"))throw Error("missing table, use --collect");
 return true;
}
export function score(id:string,cut:string,rows:Observation[],audit:object,panel?:Observation[]){
 const {series,overrides}=JSON.parse(readFileSync(fields("R5","-metadata.json"),"utf8"));
 if(overrides.event_fee_changes.length)throw Error("event fee");
 for(const ticker of new Set((panel??rows).map(r=>r.ticker.split("-")[0]))){
  const s=series.find((s:any)=>s.ticker===ticker||s.ticker==="KX"+ticker);
  if(s?.fee_type!=="quadratic"||s?.fee_multiplier!==1)throw Error("fee "+ticker);
 }
 if(groups(rows,r=>r.event).size!==rows.length||rows.some(r=>r.t!==r.at))throw Error("duplicate or stale");
 const later=rows.filter(r=>r.date>=cut);
 const info=information(rows,cut);
 const checks={paired:paired(rows,cut),early:contrast(training(rows,cut)),late:contrast(later)};
 console.log(id,"information",info,checks);
 const {bets,...res}=take(rows,cut);
 const days=stats([...groups(bets.filter(b=>b.date>=cut),b=>b.date).values()].map(g=>g.reduce((a,b)=>a+b.net*100,0)));
 const report={id,cut,info,checks,...res,days,audit};
 if(panel)save(id,"-panel.ndjson",lines(panel));
 save(id,"-signals.ndjson",lines(rows));save(id,".jsonl",lines(bets));save(id,".json",JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
 const l=res.late;
 progress(id+" gain "+info.gain.mean.toFixed(6)+" n="+l.n+" mean="+l.mean.toFixed(4)+"c SE="+l.se.toFixed(4)+"c t="+l.t.toFixed(3));
 clear(id);
}
