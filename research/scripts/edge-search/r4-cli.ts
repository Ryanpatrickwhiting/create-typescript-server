import {editions,cities} from "../../src/edgesearch/cli.js";
import {cached,get,progress} from "./r2-public.js";
export async function climate(pil:string,start="2018-01-01",end="2026-12-03"):Promise<ReturnType<typeof editions>>{
 const url="https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?limit=9999&pil="+pil+"&fmt=text&sdate="+start+"&edate="+end;
 const chunk=async()=>{
  const body=await get(url);
  if((body.match(/\x01/g)??[]).length>=9999)throw Error("truncated archive");
  return editions(body,pil);
 };
 // The two high-volume stations hit the retrieval limit in the initial probe.
 if(!["CLIDEN","CLIAUS"].includes(pil)||end==="2022-01-01"||start==="2022-01-01"){
  try{return await cached("E053",url,chunk)}
  catch(e){if(!String(e).includes("truncated archive")||start!=="2018-01-01"||end!=="2026-12-03")throw e}
 }
 const a=await climate(pil,start,"2022-01-01"),b=await climate(pil,"2022-01-01",end);
 return [...new Map([...a,...b].map(r=>[r.d,r])).values()];
}
if(process.argv.includes("--preload")){
 for(const st of Object.values(cities)){
  const a=await climate("CLI"+st);
  progress("E053 CLI"+st+" "+a.length+" first reports "+a[0]?.d+" to "+a.at(-1)?.d);
  if(!a.length&&st==="ORD")throw Error("no ORD climate rows");
 }
}
