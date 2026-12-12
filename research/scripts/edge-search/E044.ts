import {readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {markets,metal} from "./r3-data.js";
import {save,fields,lines,loadRows} from "./r2-score.js";
import {progress,clear} from "./r2-public.js";
import {data} from "./public.js";
import {gold,goldScore,goldInfo,goldCut} from "../../src/edgesearch/gold.js";
import {sec} from "../../src/edgesearch/math.js";
const id="E044",ext="-perp.ndjson";
if(existsSync(fields(id,".json"))){
 const a=loadRows<ReturnType<typeof gold>["rows"][number]>(id,ext);
 const {bets,...numbers}=goldScore(a);
 if(lines(bets)!==readFileSync(fields(id,"-bets.ndjson"),"utf8"))throw Error("mismatch");
 console.log(goldInfo(a),numbers);
}else{
 if(!process.argv.includes("--collect"))throw Error("no table");
 const [a]=await markets(id);
 const funding=JSON.parse(readFileSync(join(data,"kalshi-perps","kalshi-funding.json"),"utf8")).funding_rates
  .filter((m:any)=>m.market_ticker==="KXGOLDPERP").map((m:any)=>sec(m.funding_time));
 const books=await metal(Math.min(...a.map(m=>m.open)));
 const {rows,...audit}=gold(a,books,funding);
 const info=goldInfo(rows);
 console.log("Information",info);
 const {bets,...numbers}=goldScore(rows);
 const report={id,cut:goldCut,info,...numbers,...audit,books:books.size};
 save(id,ext,lines(rows));save(id,"-bets.ndjson",lines(bets));save(id,".json",JSON.stringify(report,null,2));
 console.log(report);
 progress(id+" slope "+info.slope.toFixed(4)+" later n="+numbers.late.n+" mean USD "+numbers.late.mean.toFixed(4)+" t="+numbers.late.t.toFixed(2));
 clear(id);
}
