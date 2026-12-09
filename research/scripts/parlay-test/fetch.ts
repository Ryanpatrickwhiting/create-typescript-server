import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { selectWindows, type Trade } from "../../src/parlay/rules.js";
import { disk, has, log, read, save } from "./store.js";
import { get, requests } from "./public.js";
import { stageB } from "./markets.js";
import { loadTape } from "./tape.js";

type Window = ReturnType<typeof selectWindows>[number];
export interface Page {
  start: number; end: number; index: number; cursor: string; next: string | null;
  raw: number; outside: number; trades: Trade[];
}
function fixedWindows() {
  const windows = selectWindows();
  if (!has("windows.json")) save("windows.json", windows);
  if (JSON.stringify(read("windows.json")) !== JSON.stringify(windows)) throw Error("Window manifest mismatch");
  const sha = createHash("sha256").update(readFileSync(new URL("../../src/parlay/rules.ts", import.meta.url))).digest("hex");
  if (!has("rules.json")) save("rules.json", {sha256:sha});
  if (read<{sha256:string}>("rules.json").sha256 !== sha) throw Error("Frozen rule hash mismatch");
  return windows;
}
async function tapeWindow(w: Window) {
  const dir = "tape/" + w.start, tag = "window-" + w.start;
  let cursor = "", index = 0;
  const cursors = new Set<string>();
  do {
    if (cursors.has(cursor)) throw Error("Repeated page cursor");
    cursors.add(cursor);
    const name = dir + "/" + String(++index).padStart(4,"0") + ".json.gz";
    let page: Page;
    if (has(name)) {
      page = read<Page>(name);
    } else {
      const payload = await get("/markets/trades", {min_ts:w.start,max_ts:w.end,limit:1000,...(cursor ? {cursor} : {})}, tag);
      if (!Array.isArray(payload.trades) || !Object.hasOwn(payload,"cursor") ||
        !(payload.cursor === null || typeof payload.cursor === "string")) throw Error("Invalid tape envelope");
      page = {start:w.start,end:w.end,index,cursor,next:payload.cursor || null,raw:payload.trades.length,outside:0,trades:[]};
      for (const t of payload.trades) {
        const time = Date.parse(t.created_time);
        if (!Number.isFinite(time) || typeof t.ticker !== "string") throw Error("Invalid tape row");
        if (time < w.start*1000 || time >= w.end*1000) { page.outside++; continue; }
        if (!t.ticker.startsWith("KXMVE")) continue;
        if (!t.trade_id || typeof t.yes_price_dollars !== "string" || typeof t.count_fp !== "string") throw Error("Incomplete combo print");
        page.trades.push({trade_id:t.trade_id,ticker:t.ticker,created_time:t.created_time,count_fp:t.count_fp,
          yes_price_dollars:t.yes_price_dollars,taker_outcome_side:t.taker_outcome_side ?? null,taker_side:t.taker_side ?? null});
      }
      save(name, page);
    }
    if (page.start !== w.start || page.end !== w.end || page.index !== index || page.cursor !== cursor) throw Error("Tape checkpoint mismatch");
    cursor = page.next ?? "";
  } while (cursor);
  return index;
}
async function stageA(windows: Window[]) {
  const done: Record<string,number> = {};
  const status = (error: string | null) => save("stage-a.json", {completed:done,
    incomplete:windows.filter(w => !done[w.start]).map(w => w.start),error});
  status(null);
  for (const w of windows) {
    try {
      done[w.start] = await tapeWindow(w);
      status(null);
      log("window-" + w.start, "cursor-exhausted pages=" + done[w.start]);
    } catch (e) {
      status(String(e)); log("window-" + w.start, "incomplete " + String(e)); throw e;
    }
  }
  log("stage-A", "complete windows=" + Object.keys(done).length + " requests=" + requests());
}
await disk("fetch-start");
const windows = fixedWindows();
log("window-manifest", "frozen count=" + windows.length);
if (process.argv[2] === "A") await stageA(windows);
else if (process.argv[2] === "B") await stageB(loadTape(windows).tickers);
else throw Error("Specify stage A or B");
