import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = 'C:\\Users\\Ryanp\\Projects\\research-ideas-data\\kalshi-perps-exec';
export const REQUEST_LOG_PATH = path.join(DATA_DIR, 'request-log.jsonl');
export const PROGRESS_LOG_PATH = 'C:\\Users\\Ryanp\\Projects\\create-typescript-server\\.holding\\perps-exec-progress.log';
export const USER_AGENT = 'research-readonly/1.0';
export const MIN_GAP_MS = 1350;

const lastHostTime = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function logProgress(step, status) {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const line = `${hh}:${mm}:${ss} ${step} ${status}\n`;
  ensureDir(path.dirname(PROGRESS_LOG_PATH));
  fs.appendFileSync(PROGRESS_LOG_PATH, line, 'utf8');
}

export async function pacedFetch(url, options = {}) {
  ensureDir(DATA_DIR);
  const parsed = new URL(url);
  const host = parsed.host.toLowerCase();
  const prev = lastHostTime.get(host) ?? 0;
  const now = Date.now();
  const waitMs = Math.max(0, MIN_GAP_MS - (now - prev));
  if (waitMs > 0) {
    await sleep(waitMs);
  }
  const startedAt = new Date().toISOString();
  lastHostTime.set(host, Date.now());

  const headers = {
    'User-Agent': USER_AGENT,
    ...(options.headers ?? {}),
  };

  let status = 0;
  let bodyText = '';
  let ok = false;
  let error = null;
  let contentType = '';

  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      redirect: options.redirect ?? 'follow',
      signal: options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : AbortSignal.timeout(25000),
    });
    status = res.status;
    ok = res.ok;
    contentType = res.headers.get('content-type') ?? '';
    bodyText = await res.text();
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  } finally {
    lastHostTime.set(host, Date.now());
  }

  const entry = {
    time_utc: startedAt,
    method: options.method ?? 'GET',
    url,
    host,
    status,
    content_type: contentType,
    bytes: Buffer.byteLength(bodyText, 'utf8'),
    error,
  };
  fs.appendFileSync(REQUEST_LOG_PATH, `${JSON.stringify(entry)}\n`, 'utf8');

  return {
    ok,
    status,
    contentType,
    text: bodyText,
    timeUtc: startedAt,
    error,
  };
}
