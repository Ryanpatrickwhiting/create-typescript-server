import type { Trade, selectWindows } from "../../src/parlay/rules.js";
import type { Page } from "./fetch.js";
import { names, read } from "./store.js";

export function loadTape(windows: ReturnType<typeof selectWindows>) {
  const state = read<{completed:Record<string,number>; incomplete:number[]}>("stage-a.json");
  if (windows.length !== 228 || state.incomplete.length || Object.keys(state.completed).length !== windows.length)
    throw Error("Stage A has incomplete windows");
  const idMap = new Map<string,Trade>();
  let pages = 0, raw = 0, outside = 0, duplicateTrades = 0;
  const perWindow = windows.map(w => {
    let cursor: string | null = "", index = 0, trades = 0;
    const dir = "tape/" + w.start;
    for (const name of names(dir).filter(n => n.endsWith(".json.gz"))) {
      const page = read<Page>(dir + "/" + name);
      if (page.start !== w.start || page.end !== w.end || page.index !== ++index || page.cursor !== cursor)
        throw Error("Invalid tape chain " + w.start);
      cursor = page.next;
      pages++; raw += page.raw; outside += page.outside;
      for (const trade of page.trades) {
        const time = Date.parse(trade.created_time);
        if (!(time >= w.start*1000 && time < w.end*1000 && trade.ticker.startsWith("KXMVE")))
          throw Error("Invalid retained tape row " + trade.trade_id);
        const existing = idMap.get(trade.trade_id);
        if (existing) {
          if (JSON.stringify(existing) !== JSON.stringify(trade)) throw Error("Conflicting trade ID " + trade.trade_id);
          duplicateTrades++; continue;
        }
        idMap.set(trade.trade_id, trade); trades++;
      }
    }
    if (cursor !== null || state.completed[w.start] !== index) throw Error("Unexhausted window " + w.start);
    return {...w,pages:index,trades};
  });
  const trades = [...idMap.values()];
  return { trades, tickers:[...new Set(trades.map(t => t.ticker))].sort(), perWindow, pages, raw, outside, duplicateTrades };
}
