import {readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {data} from "./public.js";
import {list,book} from "./r2-market.js";
import {sec,date,day} from "../../src/edgesearch/math.js";
import {bars} from "../../src/edgesearch/crypto.js";
import {tapePlans} from "../../src/edgesearch/tape.js";
function tape(product:string){
 const m=new Map<number,number>();
 for(let t=sec("2025-09-30");t<=sec("2026-12-08");t+=day){
  const f=join(data,"funding-carry",product,date(t)+".jsonl.gz");
  if(!existsSync(f))throw Error("missing "+f);
  bars(gunzipSync(readFileSync(f)).toString(),m);
 }
 return m;
}
export async function collect(id:string,leader:boolean){
 const ms=await list(id,leader?"KXETH15M":"KXBTC15M","2025-10-01");
 const btc=tape("BTC-USD"),eth=leader?tape("ETH-USD"):undefined;
 const plans=tapePlans(ms,btc,eth);
 const quotes=await book(id,plans,1,60);
 return {plans,quotes,audit:{markets:ms.length,btc:btc.size,eth:eth?.size}};
}
