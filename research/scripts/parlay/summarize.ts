import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {root} from "./client.js";

type Window={start:number;end:number;span:number;width:number;reps:number;pages:number;raw:number;outside:number;complete:boolean;error:string;contracts:string;yesPremium:string;takerPremium:string;blockPrints:number;rows:any[];};
const names=readdirSync(root);
function windows(prefix:string,from:string,to:string):Window[]{
 return names.filter(s=>s.startsWith(prefix+"-")&&s.endsWith(".json.gz")&&s.slice(prefix.length+1,prefix.length+11)>=from&&s.slice(prefix.length+1,prefix.length+11)<=to)
 .map(s=>JSON.parse(gunzipSync(readFileSync(join(root,s))).toString()));
}
function sum(a:number[]){return a.reduce((x,y)=>x+y,0)}
function estimate(w:Window[],v:(x:Window)=>number) {
 const strata=new Map<number,Window[]>();
 for(const x of w){const key=Math.floor(x.start/x.span)*x.span;const g=strata.get(key)||[];g.push(x);strata.set(key,g);}
 let total=0,variance=0;
 for(const g of strata.values()){
 const x=g[0],N=x.span/x.width,n=g.length;if(n!==x.reps||g.some(x=>!x.complete))return null;
 const values=g.map(v), avg=sum(values)/n;
 total+=N*avg;
 variance+=N*N*(1-n/N)*sum(values.map(z=>(z-avg)**2))/(n*(n-1));
 }
 return {estimate:total,designSE:Math.sqrt(variance)};
}
function tab(w:Window[],v:(x:Window)=>number){return {seen:sum(w.map(v)),...estimate(w,v)};}
function inc(a:Record<string,number>,k:string){a[k]=(a[k]||0)+1}
function order(a:Record<string,number>){return Object.fromEntries(Object.entries(a).sort((x,y)=>y[1]-x[1]));}
function legs(rows:any[]) {
 const sizes:Record<string,number>={},series:Record<string,number>={},collections:Record<string,number>={},miss:Record<string,number>={},examples:Record<string,string>={};
 let repeated=0,all=0,fullyMapped=0,noRepeatKnown=0,legCount=0,knownPairs=0,samePairs=0;
 for(const [ticker,close,vol,coll,m,legs] of rows){
 inc(sizes,String(legs.length));inc(collections,coll);inc(miss,String(m));legCount+=legs.length;
 const games:string[]=[];
 for(const [e] of legs){
 const split=e.indexOf("-");const s=split===-1?"unparsed":e.slice(0,split),suffix=split<0?"":e.slice(split+1);inc(series,s);
 examples[s]??=suffix;
 const lg=s.match(/^KX(NFL|NBA|WNBA|NHL|MLB|NCAAF|NCAAMB|NCAAWB)/)?.[1];
 // Major NA team sports only. Full date + matchup suffix; do not merge by date alone.
 if(lg&&/^\d{2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{2}[A-Z]{4,12}$/.test(suffix))games.push(lg+"-"+suffix);
 }
 const counts=new Map<string,number>();for(const game of games) counts.set(game,(counts.get(game)||0)+1);
 knownPairs+=games.length*(games.length-1)/2;for(const n of counts.values())samePairs+=n*(n-1)/2;
 const rep=counts.size<games.length;if(rep)repeated++;
 if(games.length===legs.length&&legs.length>=2){fullyMapped++;if(!rep)noRepeatKnown++;if(counts.size===1)all++;}
 }
 return {markets:rows.length,legs:legCount,sizes:order(sizes),series:order(series),collections:order(collections),miss:order(miss),repeated,all,fullyMapped,noRepeatKnown,knownPairs,samePairs,examples};
}
const [mode,from,to]=process.argv.slice(2),w=windows(mode,from,to);
const ids=w.flatMap(x=>x.rows.map(r=>r[0]));
const result:any={mode,from,to,windows:w.length,complete:w.filter(x=>x.complete).length,failures:w.filter(x=>!x.complete).map(x=>[x.start,x.error]),pages:sum(w.map(x=>x.pages)),raw:sum(w.map(x=>x.raw)),outside:sum(w.map(x=>x.outside)),duplicates:ids.length-new Set(ids).size};
if(mode==="prints"){
 result.markets=new Set(w.flatMap(x=>x.rows.map(r=>r[1]))).size;
 result.trades=tab(w,x=>x.rows.length);result.contracts=tab(w,x=>Number(x.contracts)/100);
 result.yesPremium=tab(w,x=>Number(x.yesPremium)/1e6);result.takerPremium=tab(w,x=>Number(x.takerPremium)/1e6);result.blockPrints=sum(w.map(x=>x.blockPrints));
}else{
 const rows=w.flatMap(x=>x.rows);
 result.listed=tab(w,x=>x.rows.length);result.eligible=tab(w,x=>x.rows.filter(r=>Number(r[2])>0).length);
 result.legs=legs(rows.filter(x=>Number(x[2])>0));
}
console.log(JSON.stringify(result));
