import { readFile } from "node:fs/promises";
import path from "node:path";
import { capture, root } from "./capture.mjs";
const dir = path.join(root, "bitnomial");
const urls = {
  specs: "https://bitnomial.com/exchange/api/v1/prod/product/specs/?active=true",
  data: "https://bitnomial.com/exchange/api/v1/prod/product/data/?active=true",
  trailing: "https://bitnomial.com/exchange/api/web/market/stats/trailing/all-products",
};
const data = {};
for (const [key, url] of Object.entries(urls)) {
  data[key] = process.argv.includes("--fetch") ? (await capture(dir, key, url)).body
    : JSON.parse(await readFile(path.join(dir, key + ".json"), "utf8"));
}
const products = Object.groupBy(data.specs, s => s.type);
const live = new Map(data.trailing.map(s => [s.productId, s]));
for (const [type, specs] of Object.entries(products)) {
  console.log(type, specs.length, "positive trailing volume", specs.filter(s => live.get(s.product_id)?.volume > 0).length);
}
console.log("Active options", products.option?.length ?? 0,
  "active event/prediction product names", data.specs.filter(s => /event|prediction/i.test(s.product_name)).length);
