import { api,get,json,out,pick,read,save,stamp } from "./client.js";
const bucket="https://kalshi-public-docs.s3.amazonaws.com/";
for(const prefix of ["reporting/","exchange-data/","exchange_info/","regulatory_config/"]) {
 const u=new URL(bucket);u.searchParams.set("list-type","2");u.searchParams.set("prefix",prefix);u.searchParams.set("delimiter","/");u.searchParams.set("max-keys","24");
 const label="discovery-"+prefix.slice(0,-1);const r=await get(u.href,label);
 if(r.status===200){save(label+".xml",r.body);console.log(prefix,[...r.body.toString().matchAll(/<(Key|Prefix)>([^<]+)</g)].map(m=>m[2]).slice(0,25));}
}
const series=["KXMVECROSSCATEGORY-SHARD1","KXMVECROSSCATEGORY-1MISS","KXMVECROSSCATEGORY-2MISS"];
for(const ticker of series){
 const d=await json(api("/series/"+ticker),"fees-"+ticker); const safe=pick(d.series,["ticker","fee_type","fee_multiplier"]);out("fees-"+ticker,safe);console.log(safe);
}
const p=JSON.parse(read("close-oct.json")).rows[0];
const trades=await json(api("/markets/trades",{ticker:p.ticker,limit:1000}),"volume-check");
console.log("volumeCheck",trades.trades.length,trades.trades.reduce((n:number,t:any)=>n+Number(t.count_fp),0),p.volume_fp);
const a=JSON.parse(read("histDefault.json")).safe.rows.find((r:any)=>r.mve_collection_ticker);
for(const [tag,path] of [["archRecord","/historical/markets/"+a.ticker],["archTape","/historical/trades"],["archComboSeries","/historical/markets"]]){
 const url=api(path,tag==="archTape"?{ticker:a.ticker,limit:1000}:tag==="archComboSeries"?{series_ticker:"KXMVECROSSCATEGORY",limit:2}:{});
 const d=await json(url,tag);
 const s=d.market?pick(d.market,["ticker","status","volume_fp","close_time"]):d.trades?{n:d.trades.length,contracts:d.trades.reduce((n:number,t:any)=>n+Number(t.count_fp),0),fields:Object.keys(d.trades[0]||{}),cursor:!!d.cursor}:d.markets.map((x:any)=>pick(x,["ticker","close_time","mve_collection_ticker"]));
 out(tag,{url,safe:s});console.log(tag,s);
}
const urls:Record<string,string>={
 footballTerms:bucket+"contract_terms/FOOTBALLSTATS.pdf",
 soccerTerms:bucket+"contract_terms/SOCCERGAME.pdf",
 csvTerms:"https://docs.kalshi.com/getting_started/market_lifecycle.md",
 };
for(const [tag,url] of Object.entries(urls)){const r=await get(url,tag);if(r.status===200)save(tag+(r.body.subarray(0,4).toString()==="%PDF"?".pdf":".txt"),r.body);console.log(tag,r.status,r.body.length);}
