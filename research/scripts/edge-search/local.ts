import {readFileSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {data} from "./public.js";
import {sec,day,date,last} from "../../src/edgesearch/math.js";
import {bars} from "../../src/edgesearch/crypto.js";
export function coin(product:string){
 const book=new Map<number,number>();
 for(let t=sec("2026-10-12");t<=sec(last);t+=day){
  const path=join(data,"funding-carry",product,date(t)+".jsonl.gz");
  bars(gunzipSync(readFileSync(path)).toString(),book);
 }
 return book;
}
