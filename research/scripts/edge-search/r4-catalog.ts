import {readFileSync,existsSync} from "node:fs";
import {fields,loadRows,save,lines} from "./r2-score.js";
import {hash,progress} from "./r2-public.js";
// Catalog classification only. No observations from any game or pending test.
const screens:[string,RegExp][]=[
 ["earnings",/^KXEARNINGSMENTION/],
 ["other earnings",/MENTIONEARN|EARNIGNSMENTION|earnings call/i],
 ["filing",/10QK?$|10-Q|10-K/],
 ["policy language",/FEDMENTION|POWELLMENTION|JPOWMENTION|FOMC(GUIDE|TONE|VOTE|DISSENT)|ECBMENTION|FEDGOVMENTION|WARSHMENTION/],
 ["testimony",/HEARINGMENTION|SCOTUSMENTION|CONGRESSMENTION|testimony|oral arguments?/i],
 ["briefing",/SECPRESSMENTION|WHPRESS|WHBRIEFING|LEAVITTMENTION|[Pp]ress [Bb]riefing/],
 ["debate",/DEBATE/],
 ["broadcast",/60MINMENTION|FTNMENTION|MTPMENTION|FOXNEWSMENTION|CNNMENTION|KIMMELMENTION|LATE(NIGHT)?MENTION|COLBERTMENTION|SNLMENTION/],
 ["statistics",/^(KX)?(CPI|PCE|NFP|JOBLESS|JOBREVIS|GDP|PAYROLLS|UNEMPLOYMENT|CONTCLAIMS|TRADEDEFICIT|PPI|RETAILSALES|HOUSINGSTART|DURABLEGOODS)/],
 ["other words or events",/MENTION|say |speech|remarks|transcript|announcement|scheduled|meeting|statement|prepared|revis(ion|ed)|release date|agenda|minutes of/i]
];
const series=JSON.parse(readFileSync(fields("R4","-metadata.json"),"utf8")).series;
const output=series.map(({ticker,title}:any)=>({ticker,title,
 group:screens.find(([,re])=>re.test(ticker+" "+title)||re.test(ticker))?.[0]??"other"})).filter((x:any)=>x.group!=="other");
const calls=loadRows<string[]>("R4","-calls.ndjson");
const counts=Object.fromEntries(screens.map(([key])=>[key,output.filter((x:any)=>x.group===key).length]));
console.log({series:series.length,matched:output.length,counts,issuers:new Set(calls.map(r=>r[0])).size,events:calls.length});
const inventory=["KXEARNINGSMENTIONCVNA","KXEARNINGSMENTIONNIO","KXEARNINGSMENTIONROKU","KXEARNINGSMENTIONINTU","KXEARNINGSMENTIONTJX","KXFEDMENTION","KXJPOWMENTION","KXWHBRIEFING","KXFOMCDISSENTCOUNT","KXPOWELLMENTION","KXSECPRESSMENTION","KXWHPRESSBRIEFING","KXFOMCTONE","KXFOMCGUIDE","KXHEARINGMENTION","KXSCOTUSMENTION","KXCONGRESSMENTION","KXECBMENTION","KXAVGTKDEN","KXRAINCHIM","KXNETFLIXSHOWRANKD","KXNETFLIXMOVIERANKD","KXINXVSNDQ100","KXBTCVSETH","KXBIGGESTQUAKEH","KXKPOWMIDH","KXONRRP","KXTRUMPPHOTOD","KXTRUMPINTERVIEWD","KXGOLDVSSILVERD","KXRAINDCHI","KXAAAGASCDCA","KXSPOTSTREAMSUSA","KXWINDSPEEDNYC"];
if(process.argv.includes("--save")){
 if(!existsSync(fields("R4","-catalog.ndjson")))save("R4","-catalog.ndjson",lines(output));
 const results=existsSync(fields("R4","-inventory.ndjson"))?loadRows("R4","-inventory.ndjson"):inventory.map(ticker=>{
  const f=fields("R4","-inventory-"+hash(ticker).slice(0,24)+".tmp");
  const x=JSON.parse(readFileSync(f,"utf8"));
  return {ticker,count:x.events.length,more:x.more,ids:x.events.map((e:string[])=>e[0])};
 });
 if(!existsSync(fields("R4","-inventory.ndjson")))save("R4","-inventory.ndjson",lines(results));
 progress("scheduled-event catalog and listing counts retained");
}
