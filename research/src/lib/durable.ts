/** Helpers for running the collector unattended: single-instance lock, daily log files, free-disk check. */
import { appendFileSync, mkdirSync, readFileSync, readdirSync, statfsSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { format } from "node:util";

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM means the process exists but belongs to someone else.
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Take an exclusive lock file holding this process's pid. Returns false if another live process holds it.
 * A lock left behind by a dead process is replaced. The lock is released on normal exit.
 */
export function acquireLock(lockPath: string, pid = process.pid, alive: (pid: number) => boolean = pidAlive): boolean {
  mkdirSync(path.dirname(lockPath), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lockPath, String(pid), { flag: "wx" });
      process.once("exit", () => releaseLock(lockPath, pid));
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const holder = Number(readFileSync(lockPath, "utf8").trim());
      if (Number.isInteger(holder) && holder > 0 && holder !== pid && alive(holder)) return false;
      unlinkSync(lockPath); // stale or unreadable: remove and retry once
    }
  }
  return false;
}

export function releaseLock(lockPath: string, pid = process.pid): void {
  try {
    if (readFileSync(lockPath, "utf8").trim() === String(pid)) unlinkSync(lockPath);
  } catch {
    // already gone
  }
}

/** Log file name for a UTC day, e.g. collector-2026-12-03.log. */
export function dailyLogName(prefix: string, ts: number): string {
  return `${prefix}-${new Date(ts).toISOString().slice(0, 10)}.log`;
}

/** Names of `prefix-YYYY-MM-DD.log` files in `names` older than `keepDays` days before `now`. */
export function expiredLogs(names: string[], prefix: string, keepDays: number, now: number): string[] {
  const cutoff = new Date(now - keepDays * 86_400_000).toISOString().slice(0, 10);
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d{4}-\\d{2}-\\d{2})\\.log$`);
  return names.filter((n) => {
    const m = re.exec(n);
    return !!m && m[1] < cutoff;
  });
}

/**
 * Also write console.log/warn/error lines to one file per UTC day in `dir`, deleting files older than `keepDays`.
 * Returns a function that restores the original console methods.
 */
export function teeConsoleToDailyLog(dir: string, prefix = "collector", keepDays = 30): () => void {
  mkdirSync(dir, { recursive: true });
  let currentName = "";
  const write = (level: string, args: unknown[]) => {
    const now = Date.now();
    const name = dailyLogName(prefix, now);
    if (name !== currentName) {
      currentName = name;
      for (const old of expiredLogs(readdirSync(dir), prefix, keepDays, now)) {
        try {
          unlinkSync(path.join(dir, old));
        } catch {
          // best effort
        }
      }
    }
    try {
      appendFileSync(path.join(dir, name), `${level}${format(...args)}\n`);
    } catch {
      // never let logging stop the collector
    }
  };
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = (...a: unknown[]) => (write("", a), orig.log(...a));
  console.warn = (...a: unknown[]) => (write("WARN ", a), orig.warn(...a));
  console.error = (...a: unknown[]) => (write("ERROR ", a), orig.error(...a));
  return () => Object.assign(console, orig);
}

/** Free bytes available on the volume holding `dir`. */
export function freeBytes(dir: string): number {
  const s = statfsSync(dir);
  return Number(s.bavail) * Number(s.bsize);
}
