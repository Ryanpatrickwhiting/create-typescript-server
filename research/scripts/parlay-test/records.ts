import type { Market } from "../../src/parlay/rules.js";
import { names, read } from "./store.js";

interface Batch { tickers: string[]; source: string[]; records: Market[] }
export function cachedMarkets() {
  const records = new Map<string,Market>();
  for (const name of names("markets").filter(s => s.endsWith(".json.gz"))) {
    const batch = read<Batch>("markets/" + name);
    const wanted = new Set(batch.tickers);
    for (const m of batch.records) {
      if (records.has(m.ticker) || !wanted.delete(m.ticker)) throw Error("Market checkpoint mismatch");
      records.set(m.ticker,m);
    }
    if (wanted.size) throw Error("Incomplete saved batch");
  }
  return records;
}
