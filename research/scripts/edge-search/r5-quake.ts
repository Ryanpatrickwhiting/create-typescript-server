import {existsSync} from "node:fs";
import {cached,get,progress} from "./r2-public.js";
import {fields,save} from "./r2-score.js";
import {catalog,maxima,vintage,type Quake} from "../../src/edgesearch/seismic.js";
if(!process.argv.includes("--usgs")||!process.argv.includes("--collect")||existsSync(fields("E079","-maxima.json")))throw Error("use --usgs --collect once");
const events:Quake[]=[];
for(let year=2015;year<=2023;year+=2){
 const url="https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&eventtype=earthquake&minmagnitude=4.5&orderby=time-asc&starttime="+year+"-01-01&endtime="+(year+1)+"-12-31T23:59:59.999";
 const a=await cached("E079",url,async()=>catalog(await get(url)));
 events.push(...a);
 progress("USGS "+year+"-"+(year+1)+" events "+a.length);
}
const archive={total:events.length,lateUpdates:events.filter(e=>e.updated>=vintage).length,
 intervals:Array.from({length:12},(_,i)=>maxima(events,i+1))};
save("E079","-maxima.json",JSON.stringify(archive));
progress("USGS maxima complete "+archive.total+" excluding "+archive.lateUpdates+" later updates");
