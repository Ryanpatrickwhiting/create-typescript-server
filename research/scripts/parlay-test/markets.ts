import { createHash } from "node:crypto";
import type { Market } from "../../src/parlay/rules.js";
import { cap, get, HttpError, requests } from "./public.js";
import { has, log, read, save } from "./store.js";
import { cachedMarkets } from "./records.js";

type Mode = "tickers" | "only" | "historical";
const fields = ["ticker","status","result","expected_expiration_time","latest_expiration_time","expiration_time",
  "close_time","open_time","settlement_value_dollars","yes_settlement_value_dollars","settlement_value",
  "mve_collection_ticker","allowed_leg_misses"];
function select(row: Record<string,unknown>) {
  if (typeof row.ticker !== "string" || typeof row.status !== "string") throw Error("Malformed market");
  const keys = [...new Set([...fields, ...Object.keys(row).filter(k => /allowed.*miss|miss.*allow/.test(k))])];
  return {...Object.fromEntries(keys.filter(k => Object.hasOwn(row,k)).map(k => [k,row[k]])),
    leg_count:Array.isArray(row.mve_selected_legs) ? row.mve_selected_legs.length : null} as Market;
}
async function lookup(wanted: string[], mode: Mode, tag: string) {
  const path = mode === "historical" ? "/historical/markets" : "/markets";
  const ids = new Set(wanted), rows = new Map<string, Market>();
  const cursors = new Set<string>();
  let cursor = "";
  do {
    const data = await get(path,{tickers:wanted.join(","),...(mode === "only" ? {mve_filter:"only", limit:1000} : {}),
      ...(cursor ? {cursor} : {})},tag);
    if (!Array.isArray(data.markets) || !Object.hasOwn(data,"cursor") || !(data.cursor === null || typeof data.cursor === "string"))
      throw Error("Invalid markets envelope");
    for (const row of data.markets) {
      if (!ids.has(row.ticker)) throw Error("Batch query returned unrequested ticker");
      if (rows.has(row.ticker)) throw Error("Duplicate market in response");
      rows.set(row.ticker,select(row));
    }
    cursor = data.cursor || "";
    if (cursor && cursors.has(cursor)) throw Error("Repeated market cursor");
    cursors.add(cursor);
  } while (cursor);
  return rows;
}
function persist(wanted: string[], source: string[], rows: Map<string,Market>) {
  if (wanted.length !== rows.size || wanted.some(t => !rows.has(t))) throw Error("Market batch coverage mismatch");
  const key = createHash("sha256").update(wanted.join("\n")).digest("hex");
  save("markets/" + key + ".json.gz", {tickers:wanted,source,records:wanted.map(t => rows.get(t)!)});
}
function unsupported(e: unknown) {
  return (e instanceof HttpError && [400,404,414,422].includes(e.status)) || String(e).includes("unrequested ticker");
}
async function grouped(wanted: string[], first: Mode, tag: string) {
  const rows = new Map<string,Market>(), source: string[] = [];
  for (const mode of new Set<Mode>([first,"tickers","only","historical"])) {
    const missing = wanted.filter(t => !rows.has(t));
    if (!missing.length) break;
    try {
      const part = await lookup(missing,mode,tag + "-" + mode);
      if (part.size) source.push(mode);
      for (const [t,m] of part) rows.set(t,m);
    } catch(e) {
      if (!unsupported(e)) throw e;
      log(tag,mode + " unavailable " + String(e).replace(/\s+/g," "));
    }
  }
  return {rows,source};
}
async function single(ticker: string) {
  for (const prefix of ["/markets/","/historical/markets/"]) {
    try {
      const data = await get(prefix + ticker,{},"single-market");
      if (data.market?.ticker !== ticker) throw Error("Wrong single market");
      return select(data.market);
    } catch(e) { if (!(e instanceof HttpError && e.status === 404)) throw e; }
  }
  throw Error("Missing live and historical market " + ticker);
}
export async function stageB(roster: string[]) {
  const state = (complete: number, error: string | null) =>
    save("stage-b.json",{total:roster.length,complete,missing:roster.length-complete,error});
  const known = cachedMarkets();
  const remaining = roster.filter(t => !known.has(t));
  if (remaining.length + known.size !== roster.length) throw Error("Unknown saved market");
  let complete = known.size;
  state(complete,null);
  try {
    let mode: Mode = "tickers";
    if (remaining.length && !has("batch-probe.json")) {
      const few = remaining.slice(0,3), probe = await grouped(few,mode,"batch-probe");
      const verified = probe.rows.size === few.length;
      if (verified) {
        persist(few,probe.source,probe.rows);
        remaining.splice(0,few.length); complete += few.length;
      }
      save("batch-probe.json", {requested:few,returned:[...probe.rows.keys()].sort(),verified,modes:probe.source});
      log("batch-probe", "coverage=" + probe.rows.size + "/" + few.length);
    }
    const probe = remaining.length ? read<{verified:boolean;modes:Mode[]}>("batch-probe.json") : null;
    if (probe?.modes.length) mode = probe.modes[0];
    if (probe && !probe.verified) {
      if (remaining.length > cap - requests()) throw Error("Batch probe failed and single lookups would exceed request cap");
      for (const t of remaining) {
        persist([t],["single"],new Map([[t,await single(t)]]));
        state(++complete,null);
      }
    } else {
      let width = 100;
      for (let i = 0; i < remaining.length;) {
        // Keep encoded URIs below common proxy request-line limits.
        let n = Math.min(width,remaining.length-i);
        while (n > 1 && encodeURIComponent(remaining.slice(i,i+n).join(",")).length > 7350) n--;
        const batch = remaining.slice(i,i+n);
        const {rows,source} = await grouped(batch,mode,"markets-" + complete);
        if (rows.size !== n) {
          if (n > 3 && rows.size === 0) { width = Math.max(3,Math.floor(n/2)); continue; }
          const missing = batch.filter(t => !rows.has(t));
          if (rows.size === 0 && remaining.length-i > cap-requests())
            throw Error("Batch lookup unavailable and single lookups would exceed request cap");
          if (missing.length > cap-requests()) throw Error("Missing market lookups would exceed request cap");
          for (const t of missing) rows.set(t,await single(t));
          source.push("single");
        }
        persist(batch,source,rows);
        i += n; complete += n; state(complete,null);
      }
    }
    if (complete !== roster.length) throw Error("Incomplete stage B");
    log("stage-B","complete markets=" + complete + " requests=" + requests());
  } catch(e) { state(complete,String(e)); throw e; }
}
