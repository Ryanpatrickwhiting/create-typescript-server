import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

export const root = "C:/Users/Ryanp/Projects/research-ideas-data/parlay";
export const base = "https://api.elections.kalshi.com/trade-api/v2";
const progress = "C:/Users/Ryanp/Projects/create-typescript-server/.holding/parlay-progress.log";
const ledger = join(root, "http.jsonl");
const allowed = new Set(["api.elections.kalshi.com","docs.kalshi.com","kalshi.com","www.kalshi.com","help.kalshi.com","www.cftc.gov","cftc.gov","kalshi-public-docs.s3.amazonaws.com","kalshi-public-docs.s3.us-east-1.amazonaws.com","kalshi-public-docs.s3.us-east-2.amazonaws.com","helpcenter.kalshi.com"]);
function treeBytes(dir: string): number {
  return readdirSync(dir, {withFileTypes:true}).reduce((n,e) => n + (e.isDirectory() ? treeBytes(join(dir,e.name)) : statSync(join(dir,e.name)).size), 0);
}
export function guard(extra = 0) {
  const fs = statfsSync(root);
  if (Number(fs.bavail)*Number(fs.bsize) < 10.5*2**30) throw Error("C: below 10.5 GiB");
  if (treeBytes(root)+extra >= 100_000_000) throw Error("data limit");
}
export function log(step: string, status: string) {
  appendFileSync(progress, new Date().toTimeString().slice(0,8)+" "+step+" "+status+"\n");
}
export function save(name: string, body: string | Uint8Array) {
  if (!/^[\w.-]+$/.test(name)) throw Error("unsafe filename");
  guard(Buffer.byteLength(body)); writeFileSync(join(root,name), body, {flag:"wx"});
}
export function read(name: string) { return readFileSync(join(root,name),"utf8"); }
const previous = existsSync(ledger) ? readFileSync(ledger,"utf8").trim().split("\n").filter(Boolean) : [];
let requests = previous.length;
let nextTime = previous.length ? JSON.parse(previous.at(-1)!).time + 6100 : 0;
export async function get(url: string, tag: string): Promise<{body:Buffer; type:string; status:number; url:string}> {
  for (let hops=0; hops<6; hops++) {
    guard();
    const u = new URL(url);
    if (u.protocol!=="https:" || !allowed.has(u.hostname) || u.username || u.password) throw Error("Unapproved public URL: "+u.hostname);
    if (requests>=1500) throw Error("HTTP request cap reached");
    await sleep(Math.max(0,nextTime-Date.now()));
    requests++;
    appendFileSync(ledger, JSON.stringify({n:requests,time:Date.now(),tag,url})+"\n");
    try {
      const r = await fetch(url,{headers:{"User-Agent":"research-readonly/1.0"},redirect:"manual",signal:AbortSignal.timeout(35000)});
      const body = Buffer.from(await r.arrayBuffer());
      nextTime = Date.now() + (r.status===429 ? 6100 : 1150);
      log(tag, "HTTP-"+r.status);
      if (r.status===429) { await sleep(6100); return {body:Buffer.alloc(0),type:"",status:r.status,url}; }
      if (r.status>=300 && r.status<400 && r.headers.has("location")) {
        url = new URL(r.headers.get("location")!, url).href; continue;
      }
      return {body,type:r.headers.get("content-type")||"",status:r.status,url};
    } catch (err) {
      nextTime = Date.now()+1150; log(tag, "failed"); throw err;
    }
  }
  throw Error("redirect limit");
}
export function api(path: string, params: Record<string,string|number> = {}) {
  const u = new URL(base+path);
  for (const [k,v] of Object.entries(params)) u.searchParams.set(k,String(v));
  return u.href;
}
export async function json(url: string, tag: string) {
  const r = await get(url,tag);
  if(r.status!==200) throw Error("HTTP "+r.status+" "+r.body.toString().slice(0,300));
  return JSON.parse(r.body.toString());
}
export function pick(x: Record<string,unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter(k=>Object.hasOwn(x,k)).map(k=>[k,x[k]]));
}
export function market(x: any) {
  const o = pick(x,["ticker","event_ticker","status","open_time","close_time","expiration_time","expected_expiration_time","created_time","volume_fp","volume","mve_collection_ticker","price_level_structure","price_ranges","fractional_trading_enabled","response_price_units"]);
  if (Array.isArray(x.mve_selected_legs)) o.mve_selected_legs = x.mve_selected_legs.map((leg:any)=>pick(leg,["event_ticker","market_ticker","side"]));
  return o;
}
export const stamp = (s:string) => Date.parse(s)/1000;
export function out(name:string, object:unknown) { save(name+".json", JSON.stringify(object)+"\n"); }
