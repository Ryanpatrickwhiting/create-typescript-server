import { setTimeout as sleep } from "node:timers/promises";
import { append, disk, lines, log } from "./store.js";

export const base = "https://api.elections.kalshi.com/trade-api/v2";
export const cap = 8000;
export interface Request { n: number; time: number; tag: string; path: string; params: Record<string,string|number> }
export interface ResponseLog { n: number; time: number; status: number; error?: string }
const previous = lines<Request>("requests.jsonl");
let count = previous.length;
let next = count ? Math.max(previous.at(-1)!.time + 6100, (lines<ResponseLog>("responses.jsonl").at(-1)?.time ?? 0) + 6100) : 0;
export function requests() { return count; }
export class HttpError extends Error {
  constructor(public status: number, detail: string) { super("HTTP " + status + ": " + detail); }
}
export async function get(path: string, params: Record<string,string|number>, tag: string) {
  if (!["/markets/trades","/markets","/historical/markets"].includes(path) &&
      !/^\/(historical\/)?markets\/KXMVE[A-Z0-9-]+$/.test(path)) throw Error("Unexpected public endpoint");
  const url = new URL(base + path);
  for (const [key,value] of Object.entries(params)) url.searchParams.set(key, String(value));
  for (let attempt = 1; ; attempt++) {
    if (count >= cap) throw Error("8000-request cap reached");
    while (Date.now() < next) await sleep(next - Date.now());
    const time = Date.now(), n = ++count;
    append("requests.jsonl", {n,time,tag,path,params});
    // Space actual fetch calls as well as the persisted reservations.
    next = Date.now() + 1120;
    let status = 0, detail: string | undefined;
    try {
      const response = await fetch(url, {method:"GET",headers:{"User-Agent":"research-readonly/1.0"},
        credentials:"omit", redirect:"manual", signal:AbortSignal.timeout(35_000)});
      status = response.status;
      const body = await response.text();
      if (status !== 200) throw new HttpError(status, body.slice(0,300));
      return JSON.parse(body);
    } catch (e) {
      const cause = e instanceof Error && e.cause instanceof Error ? " (" + e.cause.message + ")" : "";
      detail = String(e) + cause;
      if (attempt >= 4 || (status !== 0 && status !== 429 && status < 500)) throw ErrorWithStatus(e, detail);
    } finally {
      append("responses.jsonl", {n,time:Date.now(),status,error:detail});
      if (detail) log(tag, "request=" + n + " error=" + detail.replace(/\s+/g, " "));
      if (status === 429) { next = Date.now() + 6100; await sleep(6100); }
      if (n % 100 === 0) { await disk("requests-" + n); console.log("requests", n, tag); }
    }
  }
}
function ErrorWithStatus(e: unknown, detail: string) { return e instanceof HttpError ? e : Error(detail); }
