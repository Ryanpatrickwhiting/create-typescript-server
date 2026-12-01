/**
 * Time-zone helpers built on Intl (no fixed offsets, DST-correct for any IANA zone).
 * All epoch values are UTC milliseconds.
 */

export const ET = "America/New_York";

export interface ZonedParts {
  year: number;
  month: number; // 1..12
  day: number;
  hour: number; // 0..23
  minute: number;
  second: number;
  weekday: number; // 0=Sun..6=Sat
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Wall-clock parts of instant `ts` in time zone `tz`. */
export function zonedParts(ts: number, tz: string): ZonedParts {
  const p: Record<string, string> = {};
  for (const { type, value } of fmt(tz).formatToParts(new Date(ts))) p[type] = value;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    second: Number(p.second),
    weekday: WEEKDAYS[p.weekday] ?? -1,
  };
}

/** Offset (local wall clock minus UTC) in ms of zone `tz` at instant `ts`. EST => -5h, EDT => -4h. */
export function tzOffsetMs(ts: number, tz: string): number {
  const s = Math.floor(ts / 1000) * 1000;
  const p = zonedParts(s, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - s;
}

/**
 * UTC instant of wall-clock time y-mo-d h:mi:s in zone `tz`.
 * For a wall time that does not exist (spring-forward gap) the result is shifted forward by the gap;
 * for an ambiguous wall time (fall-back) the earlier instant is returned.
 */
export function zonedTimeToUtc(tz: string, y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  const naive = Date.UTC(y, mo - 1, d, h, mi, s);
  const off1 = tzOffsetMs(naive, tz);
  let t = naive - off1;
  const off2 = tzOffsetMs(t, tz);
  if (off2 !== off1) {
    const t2 = naive - off2;
    // Prefer the candidate that round-trips to the requested wall time.
    const p = zonedParts(t2, tz);
    if (p.hour === h && p.minute === mi) t = t2;
  }
  // Fall-back ambiguity: prefer the earlier instant if it also maps to the same wall time.
  const earlier = t - 3600_000;
  const pe = zonedParts(earlier, tz);
  if (pe.year === y && pe.month === mo && pe.day === d && pe.hour === h && pe.minute === mi) t = earlier;
  return t;
}

/** Calendar arithmetic on a Y-M-D (no time zone involved). */
export function addDaysYmd(y: number, mo: number, d: number, n: number): { year: number; month: number; day: number } {
  const t = new Date(Date.UTC(y, mo - 1, d + n));
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

/** UTC instant of the local midnight that ENDS the local calendar day containing `ts` in zone `tz`. */
export function endOfLocalDay(ts: number, tz: string): number {
  const p = zonedParts(ts, tz);
  const n = addDaysYmd(p.year, p.month, p.day, 1);
  return zonedTimeToUtc(tz, n.year, n.month, n.day, 0, 0, 0);
}

/** "YYYY-MM-DD HH:MM TZ" formatting for logs/caches. */
export function formatZoned(ts: number, tz: string, label = tz === ET ? "ET" : tz): string {
  const p = zonedParts(ts, tz);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${z(p.month)}-${z(p.day)} ${z(p.hour)}:${z(p.minute)} ${label}`;
}

/** Parse "YYYY-MM-DD" (or a full ISO string, or epoch ms, or Date) into epoch ms (date-only strings = 00:00 UTC). */
export function toMs(x: number | string | Date): number {
  if (typeof x === "number") return x;
  if (x instanceof Date) return x.getTime();
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(x) ? `${x}T00:00:00Z` : x);
  if (!Number.isFinite(t)) throw new Error(`Unparseable date: ${x}`);
  return t;
}
