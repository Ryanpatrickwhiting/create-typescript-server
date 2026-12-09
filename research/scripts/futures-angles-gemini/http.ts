import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\futures-angles-gemini";
export const LOG_FILE = path.join(DATA_DIR, "http-log.jsonl");
export const STATE_FILE = path.join(DATA_DIR, "request-state.json");
export const PROGRESS_LOG = "C:\\Users\\Ryanp\\Projects\\create-typescript-server\\.holding\\futures-angles-gemini-progress.log";

export const USER_AGENT = "research-readonly/1.0";
export const MAX_REQUESTS = 1500;
export const MIN_HOST_GAP_MS = 1150;
export const RETRY_429_MS = 6100;
export const MIN_DISK_BYTES = 10 * 1024 * 1024 * 1024; // 10.0 GiB

fs.mkdirSync(DATA_DIR, { recursive: true });

interface RequestState {
  totalRequests: number;
  lastHostRequestMs: Record<string, number>;
  lastDiskCheckAt: number;
  lastDiskFreeBytes: number;
}

function loadState(): RequestState {
  if (fs.existsSync(STATE_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as RequestState;
    } catch {
      // fall through
    }
  }
  return {
    totalRequests: 0,
    lastHostRequestMs: {},
    lastDiskCheckAt: 0,
    lastDiskFreeBytes: 0,
  };
}

function saveState(state: RequestState): void {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

export function checkDiskFreeBytes(): number {
  const stats = fs.statfsSync("C:\\");
  return Number(stats.bavail) * Number(stats.bsize);
}

export function logProgress(step: string, status: string): void {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  fs.mkdirSync(path.dirname(PROGRESS_LOG), { recursive: true });
  fs.appendFileSync(PROGRESS_LOG, `${hh}:${mm}:${ss} ${step} ${status}\n`, "utf8");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FetchResult {
  url: string;
  finalUrl: string;
  status: number;
  ok: boolean;
  timestampUtc: string;
  latencyMs: number;
  contentType: string;
  cacheControl: string;
  age: string;
  dateHeader: string;
  text: string;
  json: unknown;
  error?: string;
}

export async function politeFetch(
  url: string,
  options?: {
    method?: "GET" | "POST";
    body?: string;
    headers?: Record<string, string>;
    timeoutMs?: number;
  }
): Promise<FetchResult> {
  const state = loadState();
  if (state.totalRequests >= MAX_REQUESTS) {
    throw new Error(`Hard cap reached: ${state.totalRequests}/${MAX_REQUESTS} HTTP requests`);
  }

  if (state.totalRequests === 0 || state.totalRequests - state.lastDiskCheckAt >= 100) {
    const freeBytes = checkDiskFreeBytes();
    state.lastDiskCheckAt = state.totalRequests;
    state.lastDiskFreeBytes = freeBytes;
    saveState(state);
    const gib = (freeBytes / 1024 ** 3).toFixed(2);
    if (freeBytes < MIN_DISK_BYTES) {
      logProgress("disk_check", `STOP_LOW_DISK_${gib}GiB`);
      throw new Error(`Disk free space below 10.0 GiB: ${gib} GiB`);
    }
    if (state.totalRequests > 0) {
      logProgress(`disk_check_req_${state.totalRequests}`, `ok_${gib}GiB`);
    }
  }

  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  const lastMs = state.lastHostRequestMs[host] ?? 0;
  const elapsed = Date.now() - lastMs;
  if (elapsed < MIN_HOST_GAP_MS) {
    await sleep(MIN_HOST_GAP_MS - elapsed);
  }

  const method = options?.method ?? "GET";
  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "application/json, text/plain, text/html;q=0.9, */*;q=0.8",
    ...(options?.headers ?? {}),
  };

  let attempt = 0;
  while (attempt < 2) {
    attempt++;
    const startMs = Date.now();
    const timestampUtc = new Date(startMs).toISOString();
    state.totalRequests += 1;
    state.lastHostRequestMs[host] = startMs;
    saveState(state);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 20000);
    try {
      const resp = await fetch(url, {
        method,
        headers,
        body: options?.body,
        signal: controller.signal,
        redirect: "follow",
      });
      clearTimeout(timer);
      const text = await resp.text();
      const latencyMs = Date.now() - startMs;
      const contentType = resp.headers.get("content-type") ?? "";
      const cacheControl = resp.headers.get("cache-control") ?? "";
      const age = resp.headers.get("age") ?? "";
      const dateHeader = resp.headers.get("date") ?? "";

      fs.appendFileSync(
        LOG_FILE,
        JSON.stringify({
          n: state.totalRequests,
          ts: timestampUtc,
          method,
          host,
          url,
          finalUrl: resp.url,
          status: resp.status,
          latencyMs,
          bytes: Buffer.byteLength(text, "utf8"),
          contentType: contentType.slice(0, 80),
        }) + "\n",
        "utf8"
      );

      if (resp.status === 429 && attempt === 1) {
        logProgress(`http_429_${host}`, "pausing_6s");
        await sleep(RETRY_429_MS);
        continue;
      }

      let json: unknown = null;
      if (contentType.includes("json") || text.trim().startsWith("{") || text.trim().startsWith("[")) {
        try {
          json = JSON.parse(text);
        } catch {
          json = null;
        }
      }

      return {
        url,
        finalUrl: resp.url,
        status: resp.status,
        ok: resp.ok,
        timestampUtc,
        latencyMs,
        contentType,
        cacheControl,
        age,
        dateHeader,
        text,
        json,
      };
    } catch (err) {
      clearTimeout(timer);
      const latencyMs = Date.now() - startMs;
      const msg = err instanceof Error ? err.message : String(err);
      fs.appendFileSync(
        LOG_FILE,
        JSON.stringify({
          n: state.totalRequests,
          ts: timestampUtc,
          method,
          host,
          url,
          status: 0,
          latencyMs,
          error: msg,
        }) + "\n",
        "utf8"
      );
      return {
        url,
        finalUrl: url,
        status: 0,
        ok: false,
        timestampUtc,
        latencyMs,
        contentType: "",
        cacheControl: "",
        age: "",
        dateHeader: "",
        text: "",
        json: null,
        error: msg,
      };
    }
  }

  throw new Error("Unexpected retry exit");
}

export function saveJson(filename: string, data: unknown): string {
  const outPath = path.join(DATA_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(data, null, 2), "utf8");
  return outPath;
}

export function getRequestCount(): number {
  return loadState().totalRequests;
}
