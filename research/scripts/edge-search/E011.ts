import {list,book,fred,lag} from "./r2-market.js";
import {cached,get,k,progress} from "./r2-public.js";
import {run} from "./r2-score.js";
import {auctions,auctionPlan} from "../../src/edgesearch/calendar.js";
import {sec,type Plan} from "../../src/edgesearch/math.js";
const id="E011";
const url="https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/auctions_query?filter=auction_date:gte:2026-10-09,auction_date:lte:2026-12-10&page[size]=1000";
// Coverage audit only. No outcomes, additional rule or economic score.
if(process.argv.includes("--audit")){
 const a=JSON.parse(await get(url));
 const data=a.data.filter((r:Record<string,string>)=>["Note","Bond"].includes(r.security_type));
 for(const r of data)console.log([r.auction_date,r.security_type,r.original_security_term,r.announcemt_date,r.offering_amt,r.inflation_index_security,r.floating_rate].join(" "));
 const dates=[...new Set<string>(data.map((r:Record<string,string>)=>r.auction_date))];
 const times=[];
 for(const d of dates){
  const event="KX10YRRATEH-"+d.slice(8)+(d.slice(5,7)==="10"?"OCT":d.slice(5,7)==="11"?"NOV":"DEC")+"2614";
  const r=await k("/markets?status=settled&limit=1000&event_ticker="+event);
  const delays=r.markets.map((m:Record<string,string>)=>sec(m.settlement_ts)-sec(m.close_time)-60);
  if(delays.length)times.push({d,n:delays.length,first:Math.min(...delays)});
 }
 console.log(times);
 progress("E011 timestamp audit "+dates.length+" nominal and indexed auction dates, "+times.length+" with live history, "+times.filter(r=>r.first<=600).length+" paid in time");
}
await run(id,"2026-11-10",async()=>{
 const a=await cached(id,url,async()=>JSON.parse(await get(url)));
 if(a.links.next||!a.data.length)throw Error("auction pagination");
 const supply=auctions(a.data);
 if(!supply.size)throw Error("check source columns "+Object.keys(a.data[0]));
 const rates=(await fred(id,"DGS10,DGS2")).filter(r=>r.v.every(v=>v>0));
 const ms=await list(id,"KX10YRRATEH","2026-10-09","(14|15)$");
 const plans:Plan[]=[];
 for(const [d,z] of supply){
  const r=lag(rates,d);
  if(!r)continue;
  const p=auctionPlan(ms,d,z,r.v[0]-r.v[1]);
  if(p)plans.push({...p,signal:{...p.signal,stamp:r.d}});
 }
 return {plans,quotes:await book(id,plans,1,600),audit:{supply:[...supply]}};
});
