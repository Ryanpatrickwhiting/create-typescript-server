import {get,cached} from "./r2-public.js";
import {hourly} from "../../src/edgesearch/metar.js";
export async function asos(id:string,station:string,year:number){
 const url="https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station="+station+"&data=tmpf&data=dwpf&data=p01i&data=drct&data=sknt&year1="+year+"&month1=1&day1=1&year2="+(year===2026?"2026&month2=12&day2=11":(year+1)+"&month2=1&day2=1")+"&tz=Etc%2FUTC&format=onlycomma&latlon=no&elev=no&missing=M&trace=T&direct=no&report_type=3";
 const s=await cached(id,url,async()=>await get(url));
 return hourly(s,station);
}
