// Shared loaders for the weather-lag test. Read-only; all rules come from src/weather/rules.ts.
import fs from "node:fs";
import path from "node:path";
import { LST_OFFSET_HOURS, lowerBoundF, parseMetar, signal, stationOf, type Observation, type Strike } from "../../src/weather/rules.js";

export interface Market {
  ticker: string; strikeType: "less" | "between" | "greater"; floor?: number; cap?: number; sub?: string;
  result: string; value?: string; open: string; close: string; volume?: string; rules?: string;
}
export interface Event { series: string; event: string; date: string; markets: Market[] }

export function loadEvents(dir: string): Event[] {
  return (JSON.parse(fs.readFileSync(path.join(dir, "events.json"), "utf8")) as { events: Event[] }).events;
}

export interface StationObs { obs: Observation[]; rows: number; noTemp: number; tenths: number; stampMismatch: number }

/** Observations of one station from the archive file, with the time taken from the archive's `valid` column (UTC). */
export function loadObs(dir: string, station: string): StationObs | null {
  const file = path.join(dir, "obs", `${station.slice(1)}.csv`);
  if (!fs.existsSync(file)) return null;
  const out: StationObs = { obs: [], rows: 0, noTemp: 0, tenths: 0, stampMismatch: 0 };
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const a = line.indexOf(","), b = line.indexOf(",", a + 1);
    const valid = line.slice(a + 1, b), metar = line.slice(b + 1);
    out.rows++;
    const ts = Date.parse(`${valid.replace(" ", "T")}:00Z`);
    const stamp = metar.match(/\s(\d{2})(\d{2})(\d{2})Z\s/);
    if (stamp) {
      const d = new Date(ts);
      if (Number(stamp[1]) !== d.getUTCDate() || Number(stamp[2]) !== d.getUTCHours() || Number(stamp[3]) !== d.getUTCMinutes()) out.stampMismatch++;
    }
    const r = parseMetar(metar);
    if (!r || Number.isNaN(ts)) { out.noTemp++; continue; }
    if (r.tenthsC !== undefined) out.tenths++;
    out.obs.push({ ts, lowF: lowerBoundF(r) });
  }
  out.obs.sort((x, y) => x.ts - y.ts);
  return out;
}

export interface SignalRow {
  series: string; event: string; date: string; station: string; ticker: string; strike: Strike; sub?: string;
  result: string; value: number | null; closeMs: number;
  sig: NonNullable<ReturnType<typeof signal>>;
}

/** Every market of the sample with a signal at the given margin. Events with a missing station or archive are returned in `skipped`. */
export function signals(dir: string, marginF: number): { rows: SignalRow[]; skipped: string[]; events: Event[]; obsStats: Record<string, Omit<StationObs, "obs">> } {
  const events = loadEvents(dir);
  const cache = new Map<string, StationObs | null>();
  const rows: SignalRow[] = [];
  const skipped: string[] = [];
  const obsStats: Record<string, Omit<StationObs, "obs">> = {};
  for (const e of events) {
    const station = stationOf(e.markets[0]?.rules ?? "");
    if (!station || LST_OFFSET_HOURS[station] === undefined) { skipped.push(`${e.event}: no station`); continue; }
    if (!cache.has(station)) {
      const o = loadObs(dir, station);
      cache.set(station, o);
      if (o) { const { obs: _obs, ...rest } = o; obsStats[station] = rest; }
    }
    const so = cache.get(station);
    if (!so) { skipped.push(`${e.event}: no observations for ${station}`); continue; }
    for (const m of e.markets) {
      const strike: Strike = { strikeType: m.strikeType, floor: m.floor, cap: m.cap };
      const closeMs = Date.parse(m.close);
      const sig = signal(so.obs, strike, e.date, LST_OFFSET_HOURS[station]!, closeMs, marginF);
      if (!sig) continue;
      rows.push({ series: e.series, event: e.event, date: e.date, station, ticker: m.ticker, strike, sub: m.sub, result: m.result, value: m.value === undefined || m.value === "" ? null : Number(m.value), closeMs, sig });
    }
  }
  return { rows, skipped, events, obsStats };
}
