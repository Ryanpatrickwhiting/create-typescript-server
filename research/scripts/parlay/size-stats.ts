import {readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {out,read,root} from "./client.js";
type Bucket={key:string;N:number;v:number};
function estimates(buckets:Bucket[],replacement=false){
 const groups=new Map<string,Bucket[]>();for(const x of buckets){const g=groups.get(x.key)||[];g.push(x);groups.set(x.key,g);}
 let total=0,variance=0;
 for(const g of groups.values()){const {N}=g[0],n=g.length,mean=g.reduce((s,x)=>s+x.v,0)/n;if(n<2)throw Error("too few replicates");total+=N*mean;variance+=N*N*(replacement?1:1-n/N)*g.reduce((s,x)=>s+(x.v-mean)**2,0)/(n*(n-1));}
 return {total,se:Math.sqrt(variance)};
}
const [mode,from,to]=process.argv.slice(2);
if(mode==="frame"){
 const files=readdirSync(root).filter(f=>f.startsWith("frame-")&&f.slice(6,16)>=from&&f.slice(6,16)<=to);
 const ws=files.map(f=>JSON.parse(gunzipSync(readFileSync(join(root,f))).toString()));
 const failures=ws.filter(w=>!w.complete);
 const agg=(f:(w:any)=>number)=>estimates(ws.map(w=>({key:w.day+"-"+w.group,N:w.N,v:f(w)})));
 const sizes:Record<string,number>={},series:Record<string,number>={},mix:Record<string,number>={},misses:Record<string,number>={},examples:Record<string,string>={};
 const tally=(dict:Record<string,number>,key:string)=>dict[key]=(dict[key]||0)+1;
 const ids=new Set<string>();
 let markets=0,totalLegs=0,fullyMapped=0,anySame=0,allSame=0,fullMixed=0,pairs=0,samePairs=0,partialRepeat=0,zeroLegs=0,weightedAny=0,weightedKnown=0,eligibleWeighted=0,weightedFullSame=0;
 for(const w of ws)for(const [ticker,close,vol,coll,miss,legs] of w.rows){
 if(ids.has(ticker))throw Error("duplicate ticker");ids.add(ticker);if(Number(vol)<=0)continue;
 markets++;totalLegs+=legs.length;tally(sizes,String(legs.length));tally(mix,coll);tally(misses,String(miss));if(!legs.length)zeroLegs++;
 const games=new Map<string,number>();let mapped=0;eligibleWeighted+=w.N/2;
 for(const [e] of legs){
 const i=e.indexOf("-");const s=i<0?"unparsed":e.slice(0,i),suffix=e.slice(i+1);tally(series,s);examples[s]??=suffix;
 const lg=s.match(/^KX(NFL|NBA|WNBA|NHL|MLB|NCAAF|NCAAMB|NCAAWB)/)?.[1];
 if(lg&&/^\d{2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{2}[A-Z]{4,12}$/.test(suffix)){
 const game=lg+"-"+suffix;games.set(game,(games.get(game)||0)+1);mapped++;
 }
 }
 pairs+=mapped*(mapped-1)/2;for(const n of games.values())samePairs+=n*(n-1)/2;
 const repeat=games.size<mapped;
 if(repeat){anySame++;weightedAny+=w.N/2;}
 if(mapped===legs.length&&legs.length>=2){fullyMapped++;weightedKnown+=w.N/2;if(games.size===1){allSame++;weightedFullSame+=w.N/2;}else fullMixed++;}else if(repeat)partialRepeat++;
 }
 const ordered=(x:Record<string,number>)=>Object.fromEntries(Object.entries(x).sort((a,b)=>b[1]-a[1]));
 const data={from,to,windows:ws.length,days:new Set(ws.map(w=>w.day)).size,partial:failures.map(w=>[w.start,w.error]),requests:ws.reduce((s,w)=>s+w.pages,0),outside:ws.reduce((s,w)=>s+w.outside,0),listedObserved:ids.size,eligibleObserved:markets,listed:failures.length?null:agg(w=>w.rows.length),eligible:failures.length?null:agg(w=>w.rows.filter((r:any)=>Number(r[2])>0).length),totalLegs,sizes:ordered(sizes),series:ordered(series),mix:ordered(mix),misses,fullyMapped,anySame,allSame,fullMixed,partialRepeat,pairs,samePairs,zeroLegs,weightedAny,weightedKnown,eligibleWeighted,weightedFullSame,examples};
 out("stats-frame-"+from+"-"+to,data);console.log(JSON.stringify({...data,series:Object.entries(data.series).slice(0,12),examples:undefined,mix:Object.entries(data.mix).slice(0,4)}));
}else if(mode==="archive"){
 const a=JSON.parse(read("archive-estimator.json"));
 const bad=a.filter((r:any)=>r.error||r.unknown);const result=bad.length?null:estimates(a.map((r:any)=>({key:String(r.a),N:r.N,v:r.value})),true);
 const data={windows:a.length,failed:bad.map((r:any)=>[r.start,r.error,r.unknown]),requests:a.reduce((s:number,r:any)=>s+r.pages,0),inspected:a.reduce((s:number,r:any)=>s+(r.k||0),0),matched:a.reduce((s:number,r:any)=>s+(r.aud||[]).filter((v:any)=>v.eligible).length,0),result};
 out("stats-archive",data);console.log(data);
}else if(mode==="distinct"){
 const a=JSON.parse(read("ticker-days.json"));for(const date of ["2026-10-17","2026-11-14","2026-12-02"]){
 const w=a.filter((x:any)=>new Date(x.start*1000).toISOString().startsWith(date));
 const result=w.length===32&&w.every((x:any)=>!x.error)?estimates(w.map((x:any)=>({key:String(Math.floor(x.start/10800)),N:540,v:x.value})),true):null;
 console.log(date,result,w.length,w.filter((x:any)=>x.pages===1).length);
 }
}
