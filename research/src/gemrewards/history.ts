import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { day, detail, enc, JobStop, PublicReader, type Detail } from "./public.js";
import type { Span } from "./recording.js";
import type { Print } from "./rules.js";

function cacheName(dir: string, name: string) {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error("unsupported ticker characters");
  return join(dir, name + ".json");
}
function save(file: string, data: unknown) {
  const tmp = file + "." + process.pid + ".tmp";
  writeFileSync(tmp, JSON.stringify(data));
  renameSync(tmp, file);
}
interface Tape { from: number; to: number; prints: Print[] }
interface WireTrade { timestampms: number; tid: number; price: string; amount: string; type: "buy" | "sell"; broken?: boolean }

/** Gemini returns newest-first rows. Prove a saturated forward page begins at the requested cursor
 * by comparing its oldest ID with a one-row request. If the endpoint serves only a recent tail,
 * its older portion cannot be certified. Never cache that as a complete window. */
export async function tape(api: PublicReader, dir: string, symbol: string, from: number, to: number): Promise<Tape> {
  const file = cacheName(dir, symbol);
  const prev: Tape | undefined = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
  if (prev && prev.from <= from && prev.to >= to) return { from, to, prints: prev.prints.filter(p => p.t >= from && p.t <= to) };
  const resume = prev && prev.from <= from && prev.to >= from ? prev : undefined;
  const start = resume?.to ?? from;
  // Seven calendar days, including today. Older cached prefixes can still be used.
  if (Math.floor(start / day) < Math.floor(Date.now() / day) - 6) throw new Error("outside documented seven-calendar-day public tape horizon");
  const rows = new Map<number, Print>((resume?.prints ?? []).map(p => [p.id, p]));
  for (const p of await fetchWindow(api, symbol, start, to)) rows.set(p.id, p);
  const result = { from: resume?.from ?? from, to, prints: [...rows.values()].sort((a, b) => a.t - b.t || a.id - b.id) };
  save(file, result);
  return { from, to, prints: result.prints.filter(p => p.t >= from && p.t <= to) };
}

export async function fetchWindow(api: Pick<PublicReader, "get">, symbol: string, start: number, to: number) {
  const rows: Print[] = [];
  let cursor = "timestamp=" + Math.max(0, start - 1), previousId = -1;
  const get = async (n: number) => {
    const { body } = await api.get<WireTrade[]>(`/v1/trades/${enc(symbol)}?${cursor}&limit_trades=${n}`);
    if (!Array.isArray(body) || body.some(p => !Number.isSafeInteger(p.tid) || !Number.isSafeInteger(p.timestampms) || !(Number(p.amount) > 0) ||
      !(Number(p.price) >= 0 && Number(p.price) <= 1) || !["buy", "sell"].includes(p.type))) throw new Error("invalid public trade");
    return body.sort((a, b) => a.tid - b.tid);
  };
  for (; ;) {
    const page = await get(500);
    if (page.length === 500) {
      const witness = await get(1);
      if (witness[0]?.tid !== page[0].tid) {
        // Some markets return the latest 500 after a timestamp. Restart with Gemini's
        // documented earliest-ID cursor, then page forward independently of timestamps.
        if (cursor.startsWith("timestamp=")) { cursor = "since_tid=0"; continue; }
        throw new Error("500-trade page cannot certify its older boundary");
      }
    }
    if (page.some((p, i) => p.tid <= previousId || (i > 0 && (p.tid === page[i - 1].tid || p.timestampms < page[i - 1].timestampms)))) throw new Error("trade ID cursor is not monotonic");
    for (const p of page) if (!p.broken && p.timestampms >= start && p.timestampms <= to) rows.push({ t: p.timestampms, id: p.tid, price: Number(p.price), size: Number(p.amount), side: p.type });
    if (page.length < 500 || page.at(-1)!.timestampms > to) break;
    previousId = page.at(-1)!.tid;
    cursor = "since_tid=" + previousId;
  }
  return rows;
}
export async function history(work: string, spans: Map<string, Span>) {
  const api = new PublicReader();
  const tapes = new Map<string, Print[]>(), settlements = new Map<string, Detail>(), errors: string[] = [];
  const tapeDir = join(work, "tapes"), settlementDir = join(work, "events");
  mkdirSync(tapeDir, { recursive: true }); mkdirSync(settlementDir, { recursive: true });
  for (const [symbol, s] of spans) {
    try { tapes.set(symbol, (await tape(api, tapeDir, symbol, s.from, s.to)).prints); }
    catch (err) { if (err instanceof JobStop) throw err; errors.push(`tape ${symbol}: ${err}`); }
  }
  for (const id of new Set([...spans.values()].map(s => s.event))) {
    const file = cacheName(settlementDir, id);
    try {
      const cached: Detail | undefined = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
      const finished = cached && cached.contracts.length && cached.contracts.every(c => c.status === "settled" && ["yes", "no"].includes(c.resolutionSide ?? ""));
      const d = finished ? cached : await detail(api, id);
      settlements.set(id, d); if (!finished) save(file, d);
    } catch (err) { if (err instanceof JobStop) throw err; errors.push(`settlement ${id}: ${err}`); }
  }
  return { tapes, settlements, errors, requests: api.requests };
}
