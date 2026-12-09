import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { ALL_PAIRS } from "../../src/pairs/all.js";
import { RULES } from "../../src/makertaker/rules.js";
export const DEFAULT_FIRST = RULES.first;
export const DEFAULT_LAST = RULES.last;
export const iso = (ms: number) => new Date(ms).toISOString();
export const root = resolve("C:/Users/Ryanp/Projects/research-ideas-data/maker-taker");
export const dbPath = fileURLToPath(new URL("../../data/research.db", import.meta.url));

export function args(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
      first: { type: "string", default: DEFAULT_FIRST }, last: { type: "string", default: DEFAULT_LAST },
    } });
  if (positionals.length !== 1)
    throw Error("Expected one data directory");
  const dir = resolve(positionals[0]);
  if (dir !== root && !dir.startsWith(root + (process.platform === "win32" ? "\\" : "/")))
    throw Error("Use the designated data directory or a child");
  const first = Date.parse(values.first!), last = Date.parse(values.last!);
  if (!Number.isFinite(first + last) || first < Date.parse(DEFAULT_FIRST) || last <= first)
    throw Error("Invalid sample dates");
  mkdirSync(dir, { recursive: true });
  return { first, last, dir };
}
export const pairs = ALL_PAIRS.filter(p => p.resolution !== "materially_different" && [p.a.venue, p.b.venue].includes("kalshi") && [p.a.venue, p.b.venue].includes("polymarket_us")).map(p => ({
  id: p.id, k: p.a.venue === "kalshi" ? p.a : p.b, u: p.a.venue === "polymarket_us" ? p.a : p.b,
  inverted: Boolean(p.a.inverted) !== Boolean(p.b.inverted), resolution: p.resolution, unsafeDirections: p.unsafeDirections ?? [],
}));
export const openBooks = () => new DatabaseSync(dbPath, { readOnly: true });

export function days(first: number, last: number) {
  const result: number[] = [];
  for (let t = Math.floor(first / 86400000) * 86400000; t <= last; t += 86400000)
    result.push(t);
  return result;
}

export function bytes(dir: string): number {
  return readdirSync(dir, { withFileTypes: true }).reduce((n, f) => n + (f.isDirectory() ? bytes(join(dir, f.name)) : statSync(join(dir, f.name)).size), 0);
}

export function save(file: string, value: unknown) {
  const json = JSON.stringify(value);
  if (bytes(root) + Buffer.byteLength(json) >= 300000000)
    throw Error("300 MB data limit");
  writeFileSync(file + ".tmp", json);
  renameSync(file + ".tmp", file);
}

export function read<T>(file: string): T { return JSON.parse(readFileSync(file, "utf8")); }
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function request(url: string) {
  if (!/^https:\/\/(api\.elections\.kalshi\.com\/trade-api\/v2\/(series\/|markets\/trades\?)|www\.polymarketexchange\.com\/files\/time-and-sales\/)/.test(url))
    throw Error("Unexpected public URL");
  const ledger = join(root, "requests.jsonl");
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = existsSync(ledger) ? readFileSync(ledger, "utf8").trim().split("\n").filter(Boolean) : [];
    if (rows.length >= 3000)
      throw Error("Request budget reached");
    const previous = rows.length ? JSON.parse(rows[rows.length - 1]).time : 0;
    await sleep(Math.max(0, previous + 1010 - Date.now()));
    appendFileSync(ledger, JSON.stringify({ time: Date.now(), url }) + "\n");
    const response = await fetch(url, { headers: { "User-Agent": "research-readonly/1.0" }, redirect: "error", signal: AbortSignal.timeout(15 * 60000) });
    if (response.status === 429) {
      await response.body?.cancel();
      await sleep(6000);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw Error(`HTTP ${response.status} ${url}`);
    }
    return response;
  }
  throw Error(`HTTP 429 ${url}`);
}
export const tapeDir = (dir: string) => join(dir, "tapes");
export const feeFile = (dir: string, series: string) => join(tapeDir(dir), `fee-${series}.json`);
export const pmFile = (dir: string, date: string) => join(tapeDir(dir), `us-${date}.json`);
export const kFile = (dir: string, ticker: string, lo: number, hi: number) => join(tapeDir(dir), `k-${ticker}-${lo}-${hi}.json`);
// Separating the last UTC hour lets a live run cache most of the final day before midnight.

export function slices(first: number, last: number) {
  return days(first, last).flatMap(d => {
    const slices: {
      lo: number;
      hi: number;
    }[] = [];
    const step = d + 86400000 > last ? 23 * 3600000 : 86400000;
    for (let t = d; t <= Math.min(d + 86400000 - 1, last); t += step) {
      const lo = Math.max(t, first), hi = Math.min(t + step - 1, d + 86400000 - 1, last);
      if (hi >= lo)
        slices.push({ lo, hi });
    }
    return slices;
  });
}
