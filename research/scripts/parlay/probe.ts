import { api, get, json, log, market, out, pick, save, stamp } from "./client.js";
const [mode,tag,target,...args] = process.argv.slice(2);
try {
 if (mode==="doc") {
   const r = await get(target,tag);
   if (r.status===200) save(tag+(r.type.includes("pdf")||r.body.subarray(0,4).toString()==="%PDF"?".pdf":".txt"),r.body);
   console.log(tag,r.status,r.type,r.body.length,r.url);
 } else {
   const params = Object.fromEntries(args.map(s=>{const i=s.indexOf("=");return [s.slice(0,i),s.slice(i+1)]}));
   const d = await json(api(target,params),tag);
   const key = Object.keys(d).find(k=>Array.isArray(d[k])) || Object.keys(d)[0];
   const rows = Array.isArray(d[key]) ? d[key] : [d[key]];
   const fields=Object.keys(rows[0]||{});
   const sampled = rows.filter(Boolean).map((x:any)=>{
      if(mode==="market") return market(x);
      if(mode==="collection") return pick(x,["collection_ticker","series_ticker","title","open_date","close_date","associated_events","size_min","size_max","functional_description","is_ordered","is_single_market_per_event","is_all_yes","price_level_structure"]);
      if(mode==="series") return pick(x,["ticker","title","fee_type","fee_multiplier","contract_terms_url","contract_url","additional_prohibitions","settlement_sources"]);
      if(mode==="trade") return pick(x,["ticker","created_time","trade_id","count_fp","count","taker_side","yes_price_dollars","no_price_dollars"]);
      if(mode==="keys") return {fields:Object.keys(x)};
      if(mode==="plain") return x;
      throw Error("unknown mode");
   });
   out(tag,{url:api(target,params),key,fields,cursor:d.cursor??null,rows:sampled});
   console.log(tag,key,rows.length,Boolean(d.cursor),fields.join(","),JSON.stringify(mode==="trade"?sampled.slice(0,1).map((x:any)=>pick(x,["created_time","ticker"])):mode==="collection"?sampled.slice(0,1).map((x:any)=>pick(x,["collection_ticker","series_ticker","title","size_min","size_max","functional_description"])):sampled.slice(0,1)).slice(0,1800));
 }
} catch(e) { log(tag,"skipped"); console.log(tag,String(e),String((e as any).cause??"")); process.exitCode=1; }
