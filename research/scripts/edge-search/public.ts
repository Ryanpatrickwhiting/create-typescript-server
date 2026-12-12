import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as pause } from "node:timers/promises";
import { createHash } from "node:crypto";

export const data = fileURLToPath(new URL("../../../../research-ideas-data/",import.meta.url));
export const out = join(data,"edge-search");
const log = fileURLToPath(new URL("../../../.holding/codex-edge-search-progress.log",import.meta.url));
const record = join(out,"R1-http.jsonl");
export const api = "https://api.elections.kalshi.com/trade-api/v2";
function ledger(){
  return existsSync(record) ? readFileSync(record,"utf8").trim().split("\n").map(s=>JSON.parse(s)) : [];
}
export function progress(s:string){
  const line = new Date().toTimeString().slice(0,8)+" R1 "+s+" HTTP "+ledger().filter(x=>x.url).length;
  appendFileSync(log,line+"\n");
  console.log(line);
}
export function check(){
  const f=statfsSync(out);
  const free=f.bavail*f.bsize;
  if(free<10*1024**3)throw Error("disk floor");
  // A finished screen may remove its temporary file after the directory listing.
  const used=readdirSync(out,{recursive:true,encoding:"utf8"}).reduce((n,p)=>n+(statSync(join(out,p),{throwIfNoEntry:false})?.size??0),0);
  if(used>=280_000_000)throw Error("archive limit");
  return {free,used};
}
// One collecting process. No redirects, implicit retries, credentials or persisted response bodies.
export async function get(url:string){
  const u=new URL(url);
  if(u.protocol!=="https:"||u.username||u.password||!["api.elections.kalshi.com","mesonet.agron.iastate.edu","www.tsa.gov","www.eia.gov","cdn.cboe.com","www.cboe.com","home.treasury.gov","fred.stlouisfed.org"].includes(u.hostname))throw Error("source");
  const rows=ledger().filter(x=>x.url);
  const id=rows.length+1;
  if(id>6000)throw Error("budget");
  const prev=rows.findLast(x=>x.host===u.host);
  if(prev)await pause(Math.max(0,1550+Date.parse(prev.start)-Date.now()));
  const info=check();
  const start=new Date().toISOString();
  appendFileSync(record,JSON.stringify({id,url,host:u.host,start,...info})+"\n");
  const r=await fetch(url,{redirect:"manual",headers:{"user-agent":"research-readonly/1.0"},signal:AbortSignal.timeout(45000)});
  const body=await r.text();
  appendFileSync(record,JSON.stringify({id,end:new Date().toISOString(),status:r.status,bytes:Buffer.byteLength(body),sha256:createHash("sha256").update(body).digest("hex")})+"\n");
  if(!r.ok)throw Error(id+" "+r.status+" "+body.slice(0,140));
  return body;
}
export async function k(route:string){
  return JSON.parse(await get(api+route));
}
