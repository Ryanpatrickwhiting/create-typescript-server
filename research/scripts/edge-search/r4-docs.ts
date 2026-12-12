import {get,cached,progress} from "./r2-public.js";
import {statement,article} from "../../src/edgesearch/documents.js";
import {sec,date} from "../../src/edgesearch/math.js";
export const releases=[
 ["NIO-25MAR","https://ir.nio.com/news-releases/news-release-details/nio-inc-reports-unaudited-fourth-quarter-and-full-year-2024"],
 ...[["25JUN","1247","first","2025"],["25AUG05","1257","second","2025"],["26AUG04","1295","second","2026"],["26NOV03","1303","third","2026"]].map(([d,id,q,y])=>["AMD-"+d,"https://ir.amd.com/news-events/press-releases/detail/"+id+"/amd-reports-"+q+"-quarter-"+y+"-financial-results"])
];
export async function release(url:string){
 return cached("E052",url,async()=>article(await get(url)));
}
export async function policy(){
 const host="https://www.federalreserve.gov";
 const calendar=await cached<string>("E057","dates",()=>get(host+"/monetarypolicy/fomccalendars.htm"));
 const docs=[];
 for(const m of calendar.matchAll(/href="(\/newsevents\/pressreleases\/monetary(202[56])(\d\d)(\d\d)a.htm)">HTML<\/a>/g)){
  const d=m[2]+"-"+m[3]+"-"+m[4],url=host+m[1];
  const month=new Date(sec(d)*1000).toLocaleString("en-US",{month:"long",timeZone:"UTC"});
  const agenda=host+"/newsevents/"+m[2]+"-"+month.toLowerCase()+".htm";
  const doc=await cached("E057",url,async()=>{
   try{return statement(await get(url),d,await get(agenda))??null}
   catch(e){if(String(e).includes("HTTP 404"))return null;throw e}
  });
  if(!doc){console.log("unmatched time",d);continue}
  docs.push({url,agenda,...doc,d:date(doc.t),key:d.slice(2,4)+month.slice(0,3).toUpperCase()});
 }
 return docs;
}
if(process.argv.includes("--collect-docs")){
 for(const [key,url] of releases){
  try{const r=await release(url);console.log(key,r.time,new Date(1000*r.call),r.body.length,r.body.slice(0,120))}
  catch(e){console.log(key,String(e))}
 }
 progress("E052 checked publisher times");
 const a=await policy();
 progress("E057 paired "+a.length+" statements and agendas");
}
