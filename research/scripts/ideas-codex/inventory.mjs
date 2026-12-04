// Enumerate every retained external source response and its uncompressed payload size.
import { existsSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
const root = process.env.IDEAS_DATA ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex";
const read = (...parts) => JSON.parse(readFileSync(join(root,...parts), "utf8"));
const rows = [];
function add(group, pages) {
  for (const {url,bytes} of pages) rows.push({group,url,bytes});
  console.log(group, pages.length, pages.reduce((n,p)=>n+p.bytes,0), "response bytes");
}
function mapped(group, ...path) {
  add(group, Object.entries(read(...path)).map(([url,bytes])=>({url,bytes})));
}
mapped("Kalshi series and market metadata", "kalshi-meta-sources.json");
mapped("Kalshi holdout listings", "holdout", "metadata-sources.json");
const holdoutPages = readdirSync(join(root,"holdout","tapes")).sort()
  .flatMap(file => read("holdout","tapes",file).pages);
add("Kalshi holdout tape", holdoutPages);
for (const dir of ["","holdout"]) {
  const sample = dir || "discovery";
  mapped("Kalshi endpoints " + sample, "endpoint", dir, "manifest.json");
  for (const asset of read("spot",dir,"manifest.json").series) add("Kraken " + asset.asset + " " + sample, asset.pages);
}
// An earlier, shorter interval was downloaded during discovery. A fresh acquisition needs
// only the final interval. Include the preliminary responses only if this cache contains them.
if (existsSync(join(root, "endpoint", "exploratory-manifest.json"))) {
  mapped("Kalshi endpoint exploratory interval", "endpoint", "exploratory-manifest.json");
}
const file = join(root,"request-inventory.csv");
writeFileSync(file, "group,url,decoded_bytes\n" + rows.map(r=>[r.group,r.url,r.bytes].join(",")).join("\n") + "\n");
function bytesAt(dir) {
  return readdirSync(dir,{withFileTypes:true}).reduce((n,f)=>{
    const path=join(dir,f.name);
    return n + (f.isDirectory() ? bytesAt(path) : statSync(path).size);
  },0);
}
console.log(rows.length,"source responses",rows.reduce((n,r)=>n+r.bytes,0),"decoded bytes",file);
console.log("External data folder including derived outputs",bytesAt(root),"bytes");
