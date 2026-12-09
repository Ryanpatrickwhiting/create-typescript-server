import fs from 'node:fs';
import {get, directory, step} from './public.mjs';
const end=Date.parse('2026-12-08T16:30:00Z')/1000;
const symbols=['Metal.Index.1OZGOLD/USD','Commodities.Index.PYTHOIL/USD','Commodities.Index.NATGAS/USD','Commodities.Index.CU/USD','Commodities.Index.BRENT/USD','Metal.Index.SILVER/USD','FX.EUR/USD','InterestRate.US10Y','Metal.XPD/USD'];
const tasks=symbols.map((symbol,id)=>['exact-'+id+'.json','https://benchmarks.pyth.network/v1/shims/tradingview/history?'+new URLSearchParams({symbol,resolution:1,from:end-300,to:end})]);
tasks.push(['pyth-site.html','https://www.pyth.network/price-feeds/commodities-index-pythoil-usd'],['hermes-docs.html','https://docs.pyth.network/price-feeds/core/how-pyth-works/hermes'],['treas-method.html','https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics/treasury-yield-curve-methodology'],['fx-fed.html','https://www.federalreserve.gov/releases/h10/current/'],['fred-source.html','https://fred.stlouisfed.org/series/SP500'],['cboe-data.html','https://datashop.cboe.com/option-quote-intervals']);
step('exact Pyth symbols and official daily alternatives probing');
for (const [label,url] of tasks) {
 const name='references-'+label;
 const row=await get(name,url);
 let preview='';
 if(row.bytes && row.label.endsWith('.json')) preview=fs.readFileSync(directory+'/'+name,'utf8').slice(0,820);
 console.log(label,row.status,row.error||row.bytes,row.location||'',preview);
}
step('exact symbols and daily alternatives fetched');
