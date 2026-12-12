import {readFileSync} from "node:fs";
import {start,score} from "./r5-score.js";
import {fields} from "./r2-score.js";
import {list,book} from "./r2-market.js";
import {information} from "../../src/edgesearch/information.js";
import {quakeClock,hazard} from "../../src/edgesearch/seismic.js";
import {panelRows,selectOne} from "../../src/edgesearch/calibration.js";
import {paired} from "../../src/edgesearch/pairedScore.js";
import {progress} from "./r2-public.js";
const id="E079",cut="2026-10-15";
if(start(id)){
 const {total,lateUpdates,intervals}=JSON.parse(readFileSync(fields(id,"-maxima.json"),"utf8"));
 const {cells,eligible}=intervals[10]; // noon through 23:00 excluding end
 const ms=await list(id,"KXBIGGESTQUAKE","2026-09-01");
 const plans=ms.flatMap(m=>{
  const t=quakeClock(m);
  return t?[{m,at:t.at,d:t.d,signal:{threshold:m.x,inclusive:t.inclusive}}]:[];
 });
 progress(id+" UTC upper tails "+plans.length+" of "+ms.length);
 if(!plans.length)throw Error("check terms");
 const q=await book(id,plans,60,3600);
 const panel=panelRows(plans,q).map(r=>{
  const signal=hazard(cells,Number(r.signal.threshold),Boolean(r.signal.inclusive),r);
  return {...r,signal,x:signal.x};
 });
 score(id,cut,selectOne(panel,r=>r.date),{total,lateUpdates,eligible,days:cells.length,lines:ms.length,plans:plans.length,quotes:q.size,
  panel:information(panel,cut),paired:paired(panel,cut)},panel);
}
