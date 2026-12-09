// --duration is seconds of book observation after catalog discovery. Zero runs until a signal or disk limit.
// --catalog-from can carry forward recent, timestamped event-to-contract mappings from an earlier recording.
import { appendFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { acquireLock, freeBytes, releaseLock } from "../lib/durable.js";
import { PublicReader, JobStop, detail, enc, fetchBook, iso, listRewards, minute, prefix, ranked, type Catalog, type Config, type Mode, type Rate, type Universe } from "./public.js";
import { isOpen, readRows } from "./recording.js";

const { values } = parseArgs({
  options: {
    out: { type: "string" }, duration: { type: "string", default: "0" }, "catalog-from": { type: "string" },
    "min-free-gb": { type: "string", default: "9" }, "max-gb": { type: "string", default: "2" }
  }
});
if (!values.out) throw new Error("supply --out <dedicated directory>");
const out = resolve(values.out);
const duration = Number(values.duration) * 1000, floor = Number(values["min-free-gb"]) * 1e9, cap = Number(values["max-gb"]) * 1e9;
if (![duration, floor, cap].every(n => Number.isFinite(n) && n >= 0) || !cap) throw new Error("invalid duration or disk limits");
mkdirSync(out, { recursive: true });
const lock = join(out, "gem-rewards.lock");
if (!acquireLock(lock)) throw new Error("another recorder holds " + lock);
function treeSize(dir: string): number {
  return readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? treeSize(join(dir, e.name)) : e.isFile() ? statSync(join(dir, e.name)).size : 0), 0);
}
let bytes = treeSize(out), deadline = duration ? Date.now() + duration : Infinity, stop = false;
const check = () => {
  if (stop || Date.now() >= deadline) throw new JobStop("recording stopped");
  if (freeBytes(out) < floor) throw new JobStop("free-space floor reached");
};
function append(suffix: string, line: string) {
  const size = Buffer.byteLength(line + "\n");
  if (bytes + size > cap || freeBytes(out) - size < floor) throw new JobStop("disk limit reached");
  appendFileSync(join(out, iso(Date.now()).slice(0, 10) + suffix), line + "\n");
  bytes += size;
}
const record = (row: object) => append(".jsonl", JSON.stringify(row));
const log = (msg: string) => { console.log(msg); append(".log", iso(Date.now()) + " " + msg); };
const api = new PublicReader(check);
const catalog: Catalog = {};
const modes = new Map<string, Mode>();
let inspected = new Set<string>();
const halt = () => { stop = true; };
process.on("SIGINT", halt);
process.on("SIGTERM", halt);
async function refresh(): Promise<Universe> {
  const list = await listRewards(api);
  record({ k: "listing", ...list });
  const config = (await api.get<Config>(prefix + "liquidity-rewards/config")).body;
  const rates = (await api.get<{ rate_rules: Rate[] }>(prefix + "maker-rebate/rates")).body.rate_rules;
  if (!Array.isArray(rates) || typeof config.enabled !== "boolean" ||
    ![config.max_spread_cents, config.min_size_threshold, config.min_spread_floor, config.spread_penalty_exponent, config.min_payout_threshold_usd].every(v => Number(v) > 0))
    throw new Error("invalid published configuration");
  const active = new Set(list.events.map(e => e.event_ticker));
  for (const id of Object.keys(catalog)) if (!active.has(id)) delete catalog[id];
  for (const [id, mode] of modes) if (Date.now() - mode.t >= 5 * minute) modes.delete(id);
  // Discover every new event. Recheck last sweep's sampled events on every refresh.
  // Each refresh also revisits the oldest unsampled catalog, so long-lived events are not frozen.
  const oldest = Object.keys(catalog).filter(id => !inspected.has(id)).sort((a, b) => catalog[a].t - catalog[b].t)[0];
  for (const id of active) if (!catalog[id] || inspected.has(id) || id === oldest) {
    try { catalog[id] = await detail(api, id); }
    catch (err) { if (err instanceof JobStop) throw err; delete catalog[id]; log(`catalog ${id}: ${err}`); }
  }
  const u: Universe = { k: "universe", t: Date.now(), ...list, config, rates, catalog };
  record(u);
  log(`listed ${list.events.length} events; cataloged ${Object.keys(catalog).length}; ${ranked(u).length} contracts`);
  return u;
}
async function run() {
  if (values["catalog-from"]) {
    // Reuse only timestamped contract metadata. Always fetch live pool membership,
    // configuration, modes and books; never replay a book as a new observation.
    let last: Universe | undefined;
    for await (const row of readRows(resolve(values["catalog-from"]))) if (row.k === "universe") last = row;
    for (const [id, d] of Object.entries(last?.catalog ?? {})) if (Date.now() - d.t < 60 * minute) catalog[id] = d;
    log(`carried forward ${Object.keys(catalog).length} timestamped event catalogs`);
  }
  let u: Universe | undefined, nextRefresh = 0, tick = Date.now(), first = true;
  while (true) {
    check();
    if (tick >= nextRefresh || Date.now() >= nextRefresh) {
      // Anchor to the scheduled minute. A millisecond of dispatch jitter must not
      // defer a five-minute refresh to the sixth sweep.
      nextRefresh = tick + 5 * minute;
      try { u = await refresh(); }
      catch (err) { if (err instanceof JobStop) throw err; u = undefined; log("refresh unavailable: " + err); nextRefresh = Date.now() + minute; }
      if (first && u) {
        // Catalog warm-up precedes the requested book observation duration.
        tick = Date.now();
        deadline = duration ? tick + duration : Infinity;
        first = false;
        log("book observation begins " + iso(tick));
      }
    }
    const end = tick + minute;
    let attempted = 0, received = 0, firstBook = 0, lastBook = 0;
    const sample = new Set<string>();
    if (u) for (const c of ranked(u)) {
      const availableMode = modes.get(c.symbol);
      const needsMode = isOpen(c.reward, c.contract, Date.now()) && (!availableMode || Date.now() - availableMode.t >= 5 * minute);
      if (Date.now() + (needsMode ? 2500 : 1300) >= Math.min(end, deadline)) break;
      check();
      attempted++;
      sample.add(c.event);
      if (needsMode) {
        try {
          const m = await api.get<{symbol: string; status: string}>("/v1/symbols/details/" + enc(c.symbol));
          if (m.body.symbol.toUpperCase() !== c.symbol.toUpperCase() || !m.body.status) throw new Error("invalid symbol mode");
          modes.set(c.symbol, { status: m.body.status, t: m.t1 });
        } catch (err) {
          if (err instanceof JobStop) throw err;
          modes.delete(c.symbol);
          log(`mode ${c.symbol}: ${err}`);
        }
      }
      try {
        const b = await fetchBook(api, c.symbol);
        record({ k: "book", event: c.event, symbol: c.symbol, sweep: tick, mode: modes.get(c.symbol) ?? null, ...b });
        firstBook ||= b.t0; lastBook = b.t1; received++;
      } catch (err) { if (err instanceof JobStop) throw err; log(`book ${c.symbol}: ${err}`); }
    }
    if (sample.size) inspected = sample;
    record({ k: "sweep", t: tick, attempted, received, firstBook, lastBook, requests: api.requests });
    log(`sweep ${iso(tick)} books ${received}/${attempted} span ${lastBook - firstBook}ms requests ${api.requests}`);
    tick = end;
    if (tick < Date.now() - minute) tick = Date.now();
    while (Date.now() < tick) { check(); await sleep(Math.min(500, tick - Date.now())); }
  }
}
try { await run(); }
catch (err) { if (!(err instanceof JobStop)) throw err; console.log(err.message, "requests", api.requests); if (/429|disk|floor/.test(err.message)) process.exitCode = 1; }
finally { releaseLock(lock); }
