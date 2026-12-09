import { api,get,json,log,out,pick,read,save,stamp } from "./client.js";
const docs: Record<string,string> = {
 rfq:"https://docs.kalshi.com/getting_started/rfqs.md",
 ws:"https://docs.kalshi.com/websockets/communications.md",
 createquote:"https://docs.kalshi.com/api-reference/communications/create-quote.md",
 history:"https://docs.kalshi.com/getting_started/historical_data.md",
 helpcombo:"https://help.kalshi.com/en/articles/13823820-combos",
 helpmaker:"https://help.kalshi.com/en/articles/13823819-how-to-become-a-market-maker-on-kalshi",
 helpfees:"https://help.kalshi.com/en/articles/13823805-fees",
 helplegs:"https://help.kalshi.com/en/articles/17184676-sports-prop-combo-market-component-legs-liquidity-incentive-program",
 helplp:"https://help.kalshi.com/en/articles/15410219-liquidity-provider-program",
 helpli:"https://help.kalshi.com/en/articles/13823851-liquidity-incentive-program",
 rulepdf:"https://kalshi-public-docs.s3.amazonaws.com/regulatory/rulebook/Kalshi_Rulebook.pdf",
 feepdf:"https://kalshi-public-docs.s3.amazonaws.com/regulatory/fee-schedule.pdf",
 cftc:"https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationSubmissions"
};
for (const [tag,url] of Object.entries(docs)) {
 try {const r=await get(url,tag);if(r.status===200) save(tag+(r.body.subarray(0,4).toString()==="%PDF"?".pdf":".txt"),r.body);console.log(tag,r.status,r.body.length,r.url);}
 catch(e){console.log(tag,String(e));}
}
const sample=JSON.parse(read("close-oct.json")).rows[0];
for (const [tag,url] of Object.entries({
 cutoff:api("/historical/cutoff"), seriesCross:api("/series/KXMVECROSSCATEGORY"),seriesSport:api("/series/KXMVESPORTSMULTIGAMEEXTENDED"),seriesNba:api("/series/KXMVENBASINGLEGAME"),
 orderbookSettled:api("/markets/"+sample.ticker+"/orderbook"),tickerTrades:api("/markets/trades",{ticker:sample.ticker,limit:1000}),
 crossRules:api("/markets/"+sample.ticker), histFilter:api("/historical/markets",{mve_filter:"only",limit:2}),
 mvEvents:api("/events/multivariate",{collection_ticker:sample.mve_collection_ticker,limit:2}),
 crossFeeChanges:api("/series/fee_changes",{series_ticker:"KXMVECROSSCATEGORY",show_historical:"true"}),
 sampleCandles:api("/series/"+sample.mve_selected_legs[0].event_ticker.split("-")[0]+"/markets/"+sample.mve_selected_legs[0].market_ticker+"/candlesticks",{start_ts:stamp(sample.open_time)-600,end_ts:stamp(sample.open_time),period_interval:1})
})) {
 try {
 const d=await json(url,tag);let safe:any;
 if(tag.startsWith("series")) safe=pick(d.series,["ticker","title","fee_type","fee_multiplier","contract_terms_url","contract_url","additional_prohibitions"]);
 else if(tag==="crossRules") safe=pick(d.market,["ticker","rules_primary","rules_secondary","allowed_leg_misses","can_close_early","notional_value_dollars"]);
 else if(tag==="tickerTrades") safe={fields:Object.keys(d.trades[0]||{}),count:d.trades.length,tickers:[...new Set(d.trades.map((t:any)=>t.ticker))],cursor:!!d.cursor,first:d.trades[0]?.created_time};
 else if(tag==="histFilter") safe=d.markets.map((m:any)=>pick(m,["ticker","close_time","status","volume_fp"]));
 else if(tag==="mvEvents") safe=d.events.map((m:any)=>pick(m,["event_ticker","series_ticker","available_on_brokers"]));
 else if(tag==="sampleCandles") safe={count:d.candlesticks.length,fields:Object.keys(d.candlesticks[0]||{}),bid:Object.keys(d.candlesticks[0]?.yes_bid||{}),ask:Object.keys(d.candlesticks[0]?.yes_ask||{})};
 else if(tag.startsWith("orderbook")) safe=Object.fromEntries(Object.entries(d.orderbook_fp||{}).map(([k,v])=>[k,(v as any[]).length]));
 else safe=d;
 out(tag,{url,safe});console.log(tag,JSON.stringify(safe).slice(0,1000));
 }catch(e){console.log(tag,String(e));}
}
