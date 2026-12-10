import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\novig-kalshi";
export const STATE_FILE = path.join(DATA_DIR, "request-state.json");
export const HTTP_LOG_FILE = path.join(DATA_DIR, "http-errors-and-summary.jsonl");
export const PROGRESS_LOG =
  "C:\\Users\\Ryanp\\Projects\\create-typescript-server\\.holding\\novig-kalshi-progress.log";

export const USER_AGENT = "research-readonly/1.0";
export const NOVIG_HOST = "api.novig.com";
export const KALSHI_HOST = "api.elections.kalshi.com";

export const MAX_NOVIG_REQUESTS = 12_000;
export const MAX_KALSHI_REQUESTS = 6_000;
export const MIN_HOST_GAP_MS = 1_250; // strictly >= 1200 ms per host
export const PAUSE_ON_429_MS = 30_000;
export const MAX_429_PER_HOST = 3;
export const MIN_DISK_BYTES = 10 * 1024 * 1024 * 1024; // 10.0 GiB
export const MAX_DATA_DIR_BYTES = 280 * 1024 * 1024; // clean stop margin under 300 MB
export const DISK_CHECK_INTERVAL_MS = 30 * 60 * 1000; // every 30 minutes

fs.mkdirSync(DATA_DIR, { recursive: true });

export interface HostState {
  requests: number;
  count429: number;
  errors: number;
  stopped: boolean;
  stoppedReason: string | null;
  lastRequestMs: number;
}

export interface RequestState {
  hosts: Record<string, HostState>;
  lastDiskCheckMs: number;
  lastDiskFreeBytes: number;
  lastDataDirBytes: number;
}

function defaultHostState(): HostState {
  return {
    requests: 0,
    count429: 0,
    errors: 0,
    stopped: false,
    stoppedReason: null,
    lastRequestMs: 0,
  };
}

export function loadState(): RequestState {
  if (fs.existsSync(STATE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as RequestState;
      if (parsed && parsed.hosts) return parsed;
    } catch {
      // fall through to fresh state
    }
  }
  return {
    hosts: {
      [NOVIG_HOST]: defaultHostState(),
      [KALSHI_HOST]: defaultHostState(),
    },
    lastDiskCheckMs: 0,
    lastDiskFreeBytes: 0,
    lastDataDirBytes: 0,
  };
}

export function saveState(state: RequestState): void {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

export function utcHms(date = new Date()): string {
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function logProgress(step: string, status: string): void {
  fs.mkdirSync(path.dirname(PROGRESS_LOG), { recursive: true });
  fs.appendFileSync(PROGRESS_LOG, `${utcHms()} ${step} ${status}\n`, "utf8");
}

export function checkDiskFreeBytes(): number {
  const stats = fs.statfsSync("C:\\");
  return Number(stats.bavail) * Number(stats.bsize);
}

export function computeDirBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += computeDirBytes(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

export class HostStoppedError extends Error {
  constructor(
    public readonly host: string,
    public readonly reason: string
  ) {
    super(`Host ${host} stopped: ${reason}`);
    this.name = "HostStoppedError";
  }
}

export class BudgetOrSpaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetOrSpaceError";
  }
}

export function enforceDiskAndDirLimits(force = false): { freeBytes: number; dirBytes: number } {
  const state = loadState();
  const now = Date.now();
  if (!force && state.lastDiskCheckMs > 0 && now - state.lastDiskCheckMs < DISK_CHECK_INTERVAL_MS) {
    return { freeBytes: state.lastDiskFreeBytes, dirBytes: state.lastDataDirBytes };
  }
  const freeBytes = checkDiskFreeBytes();
  const dirBytes = computeDirBytes(DATA_DIR);
  state.lastDiskCheckMs = now;
  state.lastDiskFreeBytes = freeBytes;
  state.lastDataDirBytes = dirBytes;
  saveState(state);

  const freeGiB = (freeBytes / 1024 ** 3).toFixed(2);
  const dirMB = (dirBytes / 1024 ** 2).toFixed(2);
  if (freeBytes < MIN_DISK_BYTES) {
    logProgress("disk_check", `STOP_LOW_DISK freeGiB=${freeGiB}`);
    throw new BudgetOrSpaceError(`Free disk space on C: (${freeGiB} GiB) below 10.0 GiB limit`);
  }
  if (dirBytes >= MAX_DATA_DIR_BYTES) {
    logProgress("data_dir_check", `STOP_DIR_CAP dirMB=${dirMB}`);
    throw new BudgetOrSpaceError(`Data directory size (${dirMB} MB) reached safety cap (${MAX_DATA_DIR_BYTES / 1024 ** 2} MB)`);
  }
  return { freeBytes, dirBytes };
}

function validateReadOnlyUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") {
    throw new Error(`Refusing non-HTTPS URL: ${url}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (host === NOVIG_HOST) {
    if (!parsed.pathname.startsWith("/v3/public/")) {
      throw new Error(`Refusing Novig non-public path: ${parsed.pathname}`);
    }
    return host;
  }
  if (host === KALSHI_HOST) {
    if (!parsed.pathname.startsWith("/trade-api/v2/")) {
      throw new Error(`Refusing Kalshi non-v2 path: ${parsed.pathname}`);
    }
    return host;
  }
  throw new Error(`Refusing unauthorized host: ${host}`);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FetchResponse {
  url: string;
  host: string;
  status: number;
  ok: boolean;
  requestedAtMs: number;
  receivedAtMs: number;
  latencyMs: number;
  cacheControl: string;
  age: string;
  dateHeader: string;
  cacheStatus: string;
  headersSample: Record<string, string>;
  json: unknown;
  text: string;
  error?: string;
}

// Per-host in-process serialization queues
const hostQueues = new Map<string, Promise<unknown>>();

function enqueueHost<T>(host: string, fn: () => Promise<T>): Promise<T> {
  const prev = hostQueues.get(host) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  hostQueues.set(
    host,
    next.then(
      () => undefined,
      () => undefined
    )
  );
  return next;
}

export function getHostLimit(host: string): number {
  if (host === NOVIG_HOST) return MAX_NOVIG_REQUESTS;
  if (host === KALSHI_HOST) return MAX_KALSHI_REQUESTS;
  return 0;
}

export async function publicGet(url: string, timeoutMs = 15_000): Promise<FetchResponse> {
  const host = validateReadOnlyUrl(url);
  enforceDiskAndDirLimits(false);

  return enqueueHost(host, async () => {
    let attempts = 0;
    while (attempts < 4) {
      attempts++;
      const state = loadState();
      const hState = state.hosts[host] ?? defaultHostState();
      state.hosts[host] = hState;

      if (hState.stopped) {
        throw new HostStoppedError(host, hState.stoppedReason ?? "stopped");
      }

      const limit = getHostLimit(host);
      if (hState.requests >= limit) {
        hState.stopped = true;
        hState.stoppedReason = `request_cap_${limit}`;
        saveState(state);
        logProgress("host_cap", `${host} reached ${hState.requests}/${limit}`);
        throw new BudgetOrSpaceError(`Host ${host} reached cap of ${limit} requests`);
      }

      const now = Date.now();
      const elapsed = now - hState.lastRequestMs;
      if (hState.lastRequestMs > 0 && elapsed < MIN_HOST_GAP_MS) {
        await sleep(MIN_HOST_GAP_MS - elapsed);
      }

      const requestedAtMs = Date.now();
      hState.requests += 1;
      hState.lastRequestMs = requestedAtMs;
      saveState(state);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(url, {
          method: "GET",
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "application/json",
          },
          signal: controller.signal,
          redirect: "follow",
        });
        clearTimeout(timer);
        const text = await resp.text();
        const receivedAtMs = Date.now();
        const latencyMs = receivedAtMs - requestedAtMs;

        const cacheControl = resp.headers.get("cache-control") ?? "";
        const age = resp.headers.get("age") ?? "";
        const dateHeader = resp.headers.get("date") ?? "";
        const cacheStatus =
          resp.headers.get("cf-cache-status") ??
          resp.headers.get("x-cache") ??
          resp.headers.get("x-vercel-cache") ??
          resp.headers.get("x-cdn-cache") ??
          "";

        const headersSample: Record<string, string> = {};
        for (const k of [
          "cache-control",
          "age",
          "date",
          "etag",
          "cf-cache-status",
          "x-cache",
          "x-vercel-cache",
          "retry-after",
        ]) {
          const v = resp.headers.get(k);
          if (v !== null) headersSample[k] = v;
        }

        // Handle permanent stop statuses: 401, 403, 451
        if (resp.status === 401 || resp.status === 403 || resp.status === 451) {
          const st2 = loadState();
          const hs2 = st2.hosts[host] ?? defaultHostState();
          hs2.errors += 1;
          hs2.stopped = true;
          hs2.stoppedReason = `http_${resp.status}`;
          st2.hosts[host] = hs2;
          saveState(st2);
          fs.appendFileSync(
            HTTP_LOG_FILE,
            JSON.stringify({ ts: new Date(receivedAtMs).toISOString(), host, url, status: resp.status, action: "STOP_HOST" }) + "\n"
          );
          logProgress("host_stopped", `${host} HTTP_${resp.status}`);
          throw new HostStoppedError(host, `HTTP_${resp.status}`);
        }

        // Handle 429: 30s pause, stop host after 3x 429
        if (resp.status === 429) {
          const st2 = loadState();
          const hs2 = st2.hosts[host] ?? defaultHostState();
          hs2.count429 += 1;
          hs2.errors += 1;
          st2.hosts[host] = hs2;
          fs.appendFileSync(
            HTTP_LOG_FILE,
            JSON.stringify({
              ts: new Date(receivedAtMs).toISOString(),
              host,
              url,
              status: 429,
              count429: hs2.count429,
            }) + "\n"
          );
          if (hs2.count429 >= MAX_429_PER_HOST) {
            hs2.stopped = true;
            hs2.stoppedReason = `3x_429`;
            saveState(st2);
            logProgress("host_stopped", `${host} HTTP_429_x${hs2.count429}`);
            throw new HostStoppedError(host, `HTTP_429_x${hs2.count429}`);
          }
          saveState(st2);
          logProgress("rate_limit_429", `${host} count=${hs2.count429} pausing_30s`);
          await sleep(PAUSE_ON_429_MS);
          continue;
        }

        if (!resp.ok) {
          const st2 = loadState();
          const hs2 = st2.hosts[host] ?? defaultHostState();
          hs2.errors += 1;
          st2.hosts[host] = hs2;
          saveState(st2);
          fs.appendFileSync(
            HTTP_LOG_FILE,
            JSON.stringify({
              ts: new Date(receivedAtMs).toISOString(),
              host,
              url,
              status: resp.status,
              snippet: text.slice(0, 200),
            }) + "\n"
          );
        }

        let json: unknown = null;
        if (text.trim().startsWith("{") || text.trim().startsWith("[")) {
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
        }

        return {
          url,
          host,
          status: resp.status,
          ok: resp.ok,
          requestedAtMs,
          receivedAtMs,
          latencyMs,
          cacheControl,
          age,
          dateHeader,
          cacheStatus,
          headersSample,
          json,
          text,
        };
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof HostStoppedError || err instanceof BudgetOrSpaceError) {
          throw err;
        }
        const receivedAtMs = Date.now();
        const msg = err instanceof Error ? err.message : String(err);
        const st2 = loadState();
        const hs2 = st2.hosts[host] ?? defaultHostState();
        hs2.errors += 1;
        st2.hosts[host] = hs2;
        saveState(st2);
        fs.appendFileSync(
          HTTP_LOG_FILE,
          JSON.stringify({
            ts: new Date(receivedAtMs).toISOString(),
            host,
            url,
            status: 0,
            error: msg,
          }) + "\n"
        );
        return {
          url,
          host,
          status: 0,
          ok: false,
          requestedAtMs,
          receivedAtMs,
          latencyMs: receivedAtMs - requestedAtMs,
          cacheControl: "",
          age: "",
          dateHeader: "",
          cacheStatus: "",
          headersSample: {},
          json: null,
          text: "",
          error: msg,
        };
      }
    }
    throw new Error(`Exceeded retry loop for ${url}`);
  });
}

export function getRequestSummary(): {
  novigRequests: number;
  kalshiRequests: number;
  novigErrors: number;
  kalshiErrors: number;
  novig429: number;
  kalshi429: number;
  novigStopped: string | null;
  kalshiStopped: string | null;
} {
  const st = loadState();
  const n = st.hosts[NOVIG_HOST] ?? defaultHostState();
  const k = st.hosts[KALSHI_HOST] ?? defaultHostState();
  return {
    novigRequests: n.requests,
    kalshiRequests: k.requests,
    novigErrors: n.errors,
    kalshiErrors: k.errors,
    novig429: n.count429,
    kalshi429: k.count429,
    novigStopped: n.stopped ? n.stoppedReason : null,
    kalshiStopped: k.stopped ? k.stoppedReason : null,
  };
}
