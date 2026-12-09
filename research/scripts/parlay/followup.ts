import {api, get, json, out, pick, read, save, stamp} from "./client.js";
const sample=JSON.parse(read("close-oct.json")).rows[0];
const h=86400;
const paths:Record<string,string> = {
 scheduleOfficial:"https://kalshi.com/docs/kalshi-fee-schedule.pdf", ruleOfficial:"https://kalshi.com/docs/kalshi-rulebook.pdf",
 ruleListing:"https://kalshi-public-docs.s3.amazonaws.com/?list-type=2&prefix=regulatory/rulebook&max-keys=100",
 feeListing:"https://kalshi-public-docs.s3.amazonaws.com/?list-type=2&prefix=regulatory/fee&max-keys=100",
 feeRounding:"https://docs.kalshi.com/getting_started/fee_rounding.md",
 cftcRules:"https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationRules",
 cftcSearch:"https://www.cftc.gov/search?search_api_fulltext=Kalshi+combo+maker+fees",
 comboIncentive:"https://kalshi-public-docs.s3.amazonaws.com/regulatory/notices/Sports%20Prop%20Combo%20Market%20Component%20Legs%20Liquidity%20Incentive%20Program%20(Modification)%20(2).pdf",
 orderFix:"https://docs.kalshi.com/fix/rfq-messages.md",
 };
for (const [tag,url] of Object.entries(paths)) {
 try{const r=await get(url,tag); if(r.status===200) save(tag+(r.body.subarray(0,4).toString()==="%PDF"?".pdf":".txt"),r.body);console.log(tag,r.status,r.body.length,r.url)}catch(e){console.log(tag,String(e))}
}
const jobs:Record<string,string> = {
 histDefault:api("/historical/markets",{limit:5}), earlyLive:api("/markets",{mve_filter:"only",status:"settled",min_close_ts:stamp("2026-10-01"),max_close_ts:stamp("2026-10-02"),limit:10}),
 earlyHist:api("/historical/markets",{min_close_ts:stamp("2026-10-01"),max_close_ts:stamp("2026-10-02"),limit:5}),
 activeBookMarket:api("/markets",{mve_filter:"only",status:"open",limit:1}),
 legCandles2:api("/series/"+sample.mve_selected_legs[0].event_ticker.split("-")[0]+"/markets/"+sample.mve_selected_legs[0].market_ticker+"/candlesticks",{start_ts:stamp(sample.close_time)-h,end_ts:stamp(sample.close_time),period_interval:1}),
 };
for (const [tag,url] of Object.entries(jobs)) {
 try{const d=await json(url,tag);let safe:any;
 if(d.markets) safe={n:d.markets.length,cursor:d.cursor,rows:d.markets.map((m:any)=>pick(m,["ticker","close_time","status","mve_collection_ticker","volume_fp"]))};
 else safe={n:d.candlesticks.length,fields:Object.keys(d.candlesticks[0]||{}),bid:Object.keys(d.candlesticks[0]?.yes_bid||{}),ask:Object.keys(d.candlesticks[0]?.yes_ask||{}),first:d.candlesticks[0]?.end_period_ts,last:d.candlesticks.at(-1)?.end_period_ts};
 out(tag,{safe,url});console.log(tag,JSON.stringify(safe).slice(0,1400));
 if(tag==="activeBookMarket" && d.markets.length){const u=api("/markets/"+d.markets[0].ticker+"/orderbook",{depth:10});const b=await json(u,"activeBook");const levels=Object.fromEntries(Object.entries(b.orderbook_fp||{}).map(([k,v])=>[k,(v as any[]).length]));out("activeBook",{url:u,levels});console.log("activeBook",levels)}
 }catch(e){console.log(tag,String(e))}
}
