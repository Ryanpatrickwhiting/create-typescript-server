import {existsSync} from "node:fs";
import {fields,replay,finish} from "./r2-score.js";
import {progress} from "./r2-public.js";
import {book,list} from "./r2-market.js";
import {prices} from "./r4-race.js";
import {day,date} from "../../src/edgesearch/math.js";
import {windows,racePlans} from "../../src/edgesearch/race.js";
const id="E068";
if(existsSync(fields(id,".json")))replay(id);
else{
 if(!process.argv.includes("--collect"))throw Error("requires --collect");
 const markets=await list(id,"KXCRYPTOLEAD15M","2026-07-01");
 const candidates=windows(markets);
 if(!candidates.length)throw Error("no matching races");
 const start=Math.floor(candidates[0].open/day)*day-4*day;
 const cut=date(candidates[0].open)<"2026-11-10"?"2026-11-10":"2026-11-25";
 progress(id+" "+candidates.length+" races, warmup "+date(start)+" split "+cut);
 if(!process.argv.includes("--inventory-only")){
  const panel=await prices(start);
  const plans=racePlans(candidates,panel);
  const quotes=await book(id,plans,1,60);
  finish(id,cut,plans,quotes,{markets:markets.length,candidates:candidates.length,first:date(candidates[0].open),counts:panel.map(x=>x.size)});
 }
}
