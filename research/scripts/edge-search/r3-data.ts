import {get,cached,progress} from "./r2-public.js";
import {list} from "./r2-market.js";
import {sec,day} from "../../src/edgesearch/math.js";
import {existsSync} from "node:fs";
import {fields} from "./r2-score.js";
const jobs:Record<string,string[]>={
 E044:["KXGOLD15M"],E014:["KXFRM","KX30YMORTW"],E046:["KX2YRRATE15M","KX5YRRATE15M"],
 E051:["KXTXERCOTPEAKD"],E047:["KXSILVERH","KXSILVER15M"],E049:["KXTSA","KXTSAD"],
 E048:["KXSOFRD"],E050:["KXTRUMPAPPROVE"],E030:["KXNHL1P","KXNHLOT","KXNHLOVERTIME","KXNHLTOTAL"],E045:["KXAAAGASW"]
};
export async function markets(id:string){
 const sets=[];
 for(const s of jobs[id]){
  const ms=await list(id,s,"2021-01-01");
  sets.push(ms);
 }
 return sets;
}
export async function metal(first:number){
 const last=sec("2026-12-09");
 const map=new Map<number,{b:number;a:number}>();
 for(let start=Math.floor(first/day)*day;start<last;start+=day){
  const url="https://external-api.kalshi.com/trade-api/v2/margin/markets/KXGOLDPERP/candlesticks?period_interval=1&start_ts="+start+"&end_ts="+Math.min(last,start+day);
  const bars:number[][]=await cached("E044",url,async()=>{
   const j=JSON.parse(await get(url));
   if(j.ticker!=="KXGOLDPERP"||j.candlesticks.length>=10000)throw Error("perp response");
   return j.candlesticks.filter((c:any)=>[0,5,20,30].includes(c.end_period_ts/60%60))
    .map((c:any)=>[c.end_period_ts,Number(c.bid?.close),Number(c.ask?.close)]);
  });
  for(const [t,b,a] of bars)if(b>0&&a>=b)map.set(t,{b,a});
 }
 return map;
}
export async function series(id:string,names:string):Promise<{d:string;v:number[]}[]>{
 if(names.includes(",")){
  const a=names.split(",");
  const byDate=new Map<string,number[]>();
  for(const [i,name] of a.entries())for(const {d,v} of await series(id,name)){
   if(!byDate.has(d))byDate.set(d,a.map(()=>0));
   byDate.get(d)![i]=v[0];
  }
  return [...byDate].map(([d,v])=>({d,v})).sort((x,y)=>x.d.localeCompare(y.d));
 }
 const url="https://fred.stlouisfed.org/graph/fredgraph.csv?id="+names;
 return cached(id,url,async()=>{
  const [h,...s]=(await get(url)).trim().split(/\r?\n/);
  if(h!=="observation_date,"+names)throw Error("header "+h.slice(0,45));
  return s.map(r=>r.split(",")).filter(a=>a[0]>="2021-01-01").map(([d,...v])=>({d,v:v.map(Number)}));
 });
}
export async function tsa(){
 const pages=[];
 for(let y=2021;y<=2026;y++){
  const url="https://www.tsa.gov/travel/passenger-volumes"+(y===2026?"":"/"+y);
  pages.push(await cached("E049",url,()=>get(url)));
 }
 return pages;
}
if(process.argv.includes("--inventory"))for(const id of process.argv.slice(3)){
 if(existsSync(fields(id,".json")))continue;
 const a=await markets(id);
 for(const rows of a)console.log(id,rows.length,rows.slice(0,1).map(m=>[m.ticker,m.kind,m.x,m.label]),rows.slice(-1).map(m=>[m.ticker,m.kind,m.x,m.label]));
 if(id==="E044")try{progress("E044 gold books "+(await metal(Math.min(...a[0].map(m=>m.open)))).size)}catch(e){console.log(String(e))}
 const names=({E014:"DGS10,MORTGAGE30US",E048:"SOFR,BGCR",E045:"GASREGW"} as Record<string,string>)[id];
 if(names)try{console.log(names,(await series(id,names)).length)}catch(e){console.log(String(e))}
 if(id==="E049")try{console.log((await tsa()).map(s=>s.length))}catch(e){console.log(String(e))}
}
