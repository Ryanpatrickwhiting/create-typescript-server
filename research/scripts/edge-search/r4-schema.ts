import {k,progress} from "./r2-public.js";
// Schema only. Don't display results or final quotes.
for(const arg of process.argv.slice(2)){
 const [ticker,archive]=arg.split(":");
 if(!/^KX[A-Z0-9]+$/.test(ticker)||ticker.includes("NHL"))throw Error(ticker);
 const prefix=archive?"/historical/markets?":"/markets?status=settled&";
 const j=await k(prefix+"series_ticker="+ticker+"&limit=1000");
 const m=j.markets[0];
 console.log(ticker,j.markets.length,m?.ticker,m?.yes_sub_title,m?.rules_primary?.slice(0,360),m?.expected_expiration_time,m?.close_time,m?.floor_strike,m?.strike_type);
}
progress("terms "+process.argv.slice(2).join(","));
