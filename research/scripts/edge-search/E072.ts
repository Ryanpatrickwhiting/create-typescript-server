import {start,score} from "./r5-score.js";
import {list,book,type M} from "./r2-market.js";
import {information} from "../../src/edgesearch/information.js";
import {lows} from "../../src/edgesearch/demand.js";
import {selectOne,panelRows,contrast,training} from "../../src/edgesearch/calibration.js";
import {paired} from "../../src/edgesearch/pairedScore.js";
import {progress} from "./r2-public.js";
const id="E072",cut="2026-07-01";
if(start(id)){
 const ms:M[]=[];
 for(const suffix of ["NYC","CHI","DEN","SEA"])ms.push(...await list(id,"KXLOWT"+suffix,"2021-01-01"));
 const {plans,available}=lows(ms);
 progress(id+" bins "+available+" sampled "+plans.length);
 if(!plans.length)throw Error("verify bins");
 const q=await book(id,plans,60,3600);
 const panel=panelRows(plans,q);
 const audit={available,lines:ms.length,plans:plans.length,quotes:q.size,panel:information(panel,cut),paired:paired(panel,cut),
   early:contrast(training(panel,cut)),late:contrast(panel.filter(r=>r.date>=cut))};
 score(id,cut,selectOne(panel,r=>r.date),audit,panel);
}
