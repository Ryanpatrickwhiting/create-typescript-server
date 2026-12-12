import {get,progress} from "./r2-public.js";
if(!process.argv.includes("--usgs"))throw Error("requires separate --usgs budget");
for(const url of process.argv.slice(2).filter(a=>a.startsWith("https:"))){
 try{
  const html=await get(url);
  const s=html.replace(/<script[\s\S]*?<\/script>/gi,"").replace(/<style[\s\S]*?<\/style>/gi,"").replace(/<[^>]+>/g," ").replace(/[ \t]+/g," ").replace(/\n\s*/g,"\n");
  if(url.includes("event/1/"))console.log(s.slice(0,1350),s.slice(s.indexOf("Time and area limits"),s.indexOf("Time and area limits")+1400));
  else if(url.includes("robots"))console.log(s.slice(0,3000));
  else console.log(s.split("\n").filter(x=>/automat|retriev|copyright|machine|public domain|terms of|permission|requests|web service|use the|updated|limit|csv/i.test(x)).join("\n").slice(0,4000));
 }catch(e){console.log(String(e))}
}
progress("USGS access review");
