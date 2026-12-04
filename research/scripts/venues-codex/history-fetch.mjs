// Public first-of-month recordings from the Deribit WebSocket, distributed by Tardis.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { root } from "./capture.mjs";

const dir = path.join(root, "history");
await mkdir(dir, { recursive: true });
const items = [["derivative_ticker", "BTC_USDC-1DEC26"]];
for (let strike = 59000; strike <= 62500; strike += 500) {
  for (const side of ["C", "P"]) items.push(["quotes", `BTC_USDC-1DEC26-${strike}-${side}`]);
}
const manifest = [];
let total = 0;
for (const [type, symbol] of items) {
  const url = `https://datasets.tardis.dev/v1/deribit/${type}/2026/12/01/${symbol}.csv.gz`;
  const filename = symbol + ".csv.gz";
  const file = path.join(dir, filename);
  let data;
  try {
    data = await readFile(file);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    await sleep(1100);
    const response = await fetch(url, { headers: { "User-Agent": "research-readonly/1.0" }, credentials: "omit", signal: AbortSignal.timeout(60000) });
    if (!response.ok) {
      console.log(symbol, response.status);
      manifest.push({ url, status: response.status });
      if (![400, 404].includes(response.status)) break;
      await sleep(5000);
      continue;
    }
    const chunks = [];
    let received = 0;
    for await (const chunk of response.body) {
      received += chunk.length;
      if (received + total > 100_000_000) throw new Error("100 MB history budget exceeded");
      chunks.push(chunk);
    }
    data = Buffer.concat(chunks);
    await writeFile(file, data);
  }
  total += data.length;
  manifest.push({ file: filename, url, bytes: data.length });
  console.log(symbol, data.length);
}
await writeFile(path.join(dir, "tardis-manifest.json"), JSON.stringify(manifest, null, 2));
