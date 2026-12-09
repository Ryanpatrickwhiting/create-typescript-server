import {get,save,read} from "./client.js";
const bucket="https://kalshi-public-docs.s3.amazonaws.com/";
const [job,...args]=process.argv.slice(2);
if(job==="list") {
 for(const label of args) {
 const prefix=label==="root"?"":label.replaceAll("~","/")+"/";
 const u=new URL(bucket);u.searchParams.set("list-type","2");u.searchParams.set("prefix",prefix);
 if(label==="root"||label==="regulatory") u.searchParams.set("delimiter","/");
 for(let i=1;i<=12;i++){
 const tag="index-"+label.replaceAll("~","-")+"-"+i;
 const r=await get(u.href,tag);console.log(tag,r.status,r.body.length);
 if(r.status!==200) break;
 const doc=r.body.toString();save(tag+".xml",doc);
 const token=doc.match(/<NextContinuationToken>(.*?)<\/NextContinuationToken>/)?.[1];
 if(!token) break;u.searchParams.set("continuation-token",token.replaceAll("&amp;","&"));
 }
 }
} else {
 for(let i=0;i<args.length;i+=2){
 const [tag,path]=args.slice(i,i+2); const url=path.startsWith("https:")?path:new URL(path,bucket).href;
 const r=await get(url,tag); console.log(tag,r.status,r.body.length,r.url);
 if(r.status===200)save(tag+(r.body.subarray(0,4).toString()==="%PDF"?".pdf":".txt"),r.body);
 }
}
