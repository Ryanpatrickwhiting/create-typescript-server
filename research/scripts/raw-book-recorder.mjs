// Stand-alone raw order-book snapshot collector (stopgap until the research branch is restored).
//
// Read-only. Uses only public, unauthenticated market-data endpoints. Never places orders,
// never authenticates, never reads keys. Stores the venues' responses verbatim so they can be
// imported into research.db later without loss. Nothing is synthesized: a failed request is
// recorded as an error, never filled in.
//
// Usage: node collector.mjs [--interval 20] [--once] [--dir <output folder>] [--config <json file>]
//   --dir     where data/, logs/, status.json and the lock file live (default: this script's folder)
//   --config  JSON overriding which events are collected: kalshiEvents, pmEventSlugs, pmusEventSlugs,
//             pmusSearchQuery (null disables search), pmusSlugPattern, pmYesOnly

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const argVal = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt;
};
const DIR = path.resolve(argVal('--dir', path.dirname(fileURLToPath(import.meta.url))));
const DATA = path.join(DIR, 'data');
const LOGS = path.join(DIR, 'logs');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(LOGS, { recursive: true });
const ONCE = args.includes('--once');
const INTERVAL_MS = Math.max(5, Number(argVal('--interval', '20'))) * 1000;

const CFG = {
  kalshiBase: 'https://api.elections.kalshi.com/trade-api/v2',
  kalshiEvents: ['KXFEDDECISION-26DEC', 'KXFEDDECISION-27JAN'],
  pmGamma: 'https://gamma-api.polymarket.com',
  pmClob: 'https://clob.polymarket.com',
  pmEventSlugs: [
    'fed-decision-in-december-20260729232808632',
    'fed-decision-in-january-20260729233815502',
  ],
  pmusBase: 'https://gateway.polymarket.us/v1',
  pmusEventSlugs: ['usfed-fomc-2026-12-09'],
  // Newly listed Polymarket US Fed-decision events are picked up from search results, never guessed.
  pmusSearchQuery: 'Fed Decision',
  pmusSlugPattern: /^usfed-fomc-\d{4}-\d{2}-\d{2}$/,
  discoveryEveryMs: 30 * 60 * 1000,
  requestTimeoutMs: 8000,
  minFreeBytes: 3 * 1024 ** 3,
  logKeepDays: 14,
  userAgent: 'orderbook-research-collector/1.0 (read-only market data)',
  // true: request only each Polymarket market's YES-token book (the NO book mirrors it)
  pmYesOnly: false,
};
{
  const cfgFile = argVal('--config', null);
  if (cfgFile) {
    const o = JSON.parse(fs.readFileSync(path.resolve(cfgFile), 'utf8'));
    for (const k of ['kalshiEvents', 'pmEventSlugs', 'pmusEventSlugs', 'pmusSearchQuery', 'pmYesOnly']) if (k in o) CFG[k] = o[k];
    if (o.pmusSlugPattern) CFG.pmusSlugPattern = new RegExp(o.pmusSlugPattern);
  }
}

// ---------- logging ----------
const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
function log(msg) {
  const line = `${new Date().toISOString()} ${msg}\n`;
  try {
    fs.appendFileSync(path.join(LOGS, `collector-${utcDay()}.log`), line);
  } catch {
    /* logging must never stop collection */
  }
  if (ONCE) process.stdout.write(line);
}
function pruneLogs() {
  const cutoff = Date.now() - CFG.logKeepDays * 86400e3;
  for (const f of fs.readdirSync(LOGS)) {
    const m = /^collector-(\d{4}-\d{2}-\d{2})\.log$/.exec(f);
    if (m && Date.parse(m[1]) < cutoff) fs.rmSync(path.join(LOGS, f), { force: true });
  }
}

// ---------- single instance ----------
const LOCK = path.join(DIR, 'collector.lock');
function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}
if (!ONCE) {
  if (fs.existsSync(LOCK)) {
    const pid = Number(fs.readFileSync(LOCK, 'utf8').trim());
    if (pid && pid !== process.pid && pidAlive(pid)) {
      log(`another collector is running (pid ${pid}); exiting`);
      process.exit(0);
    }
  }
  fs.writeFileSync(LOCK, String(process.pid));
  const release = () => {
    try {
      if (Number(fs.readFileSync(LOCK, 'utf8')) === process.pid) fs.rmSync(LOCK, { force: true });
    } catch {
      /* ignore */
    }
  };
  process.on('exit', release);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => process.exit(0));
}

// ---------- http ----------
async function http(url, init = {}) {
  const tSend = Date.now();
  try {
    const res = await fetch(url, {
      ...init,
      headers: { 'User-Agent': CFG.userAgent, Accept: 'application/json', ...(init.headers || {}) },
      signal: AbortSignal.timeout(CFG.requestTimeoutMs),
    });
    const text = await res.text();
    const tRecv = Date.now();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return { tSend, tRecv, http: res.status, error: 'non-JSON response', raw: text.slice(0, 500) };
    }
    const out = { tSend, tRecv, http: res.status, body };
    const ra = res.headers.get('retry-after');
    if (ra) out.retryAfter = ra;
    // Polymarket US serves its books through a 30 s CDN cache: tRecv is not the time of the quotes. Keep the
    // cache headers so the time the copy was stored (Last-Modified) can be recovered. Added 2026-12-03.
    const lm = res.headers.get('last-modified');
    if (lm) out.lastModified = lm;
    const cs = res.headers.get('cf-cache-status');
    if (cs) out.cache = cs;
    if (!res.ok) out.error = `HTTP ${res.status}`;
    return out;
  } catch (e) {
    return { tSend, tRecv: Date.now(), http: 0, error: String(e?.cause?.code || e?.name || e) };
  }
}

// ---------- discovery (IDs always come from the venues' own APIs) ----------
let instruments = { kalshi: [], pm: [], pmus: [], discoveredAt: 0, problems: [] };

async function discover() {
  const next = { kalshi: [], pm: [], pmus: [], discoveredAt: Date.now(), problems: [] };

  for (const ev of CFG.kalshiEvents) {
    const r = await http(`${CFG.kalshiBase}/markets?event_ticker=${encodeURIComponent(ev)}&limit=100`);
    if (r.error || !Array.isArray(r.body?.markets)) {
      next.problems.push(`kalshi ${ev}: ${r.error || 'no markets array'}`);
      continue;
    }
    for (const m of r.body.markets) {
      next.kalshi.push({
        event: ev,
        ticker: m.ticker,
        title: m.title,
        yes_sub_title: m.yes_sub_title,
        status: m.status,
        close_time: m.close_time,
        expiration_time: m.expiration_time,
        rules_primary: m.rules_primary,
        rules_secondary: m.rules_secondary,
      });
    }
  }

  for (const slug of CFG.pmEventSlugs) {
    const r = await http(`${CFG.pmGamma}/events?slug=${encodeURIComponent(slug)}`);
    const ev = Array.isArray(r.body) ? r.body[0] : null;
    if (r.error || !ev || !Array.isArray(ev.markets)) {
      next.problems.push(`polymarket ${slug}: ${r.error || 'event not found'}`);
      continue;
    }
    for (const m of ev.markets) {
      let tokens = [];
      try {
        tokens = JSON.parse(m.clobTokenIds);
      } catch {
        next.problems.push(`polymarket ${m.slug}: unreadable clobTokenIds`);
        continue;
      }
      let outcomes = [];
      try {
        outcomes = JSON.parse(m.outcomes);
      } catch {
        /* keep empty */
      }
      next.pm.push({
        event: slug,
        slug: m.slug,
        id: m.id,
        conditionId: m.conditionId,
        groupItemTitle: m.groupItemTitle,
        question: m.question,
        outcomes,
        tokens,
        tick: m.orderPriceMinTickSize,
        negRisk: m.negRisk,
        endDate: m.endDate,
        closed: m.closed,
        description: m.description,
      });
    }
  }

  const usSlugs = new Set(CFG.pmusEventSlugs);
  if (CFG.pmusSearchQuery) {
    const s = await http(`${CFG.pmusBase}/search?query=${encodeURIComponent(CFG.pmusSearchQuery)}`);
    if (s.error) next.problems.push(`polymarket-us search: ${s.error}`);
    for (const e of s.body?.events || []) if (CFG.pmusSlugPattern.test(e.slug || '')) usSlugs.add(e.slug);
  }
  for (const slug of usSlugs) {
    const r = await http(`${CFG.pmusBase}/events/slug/${encodeURIComponent(slug)}`);
    const ev = r.body?.event;
    if (r.error || !ev || !Array.isArray(ev.markets)) {
      next.problems.push(`polymarket-us ${slug}: ${r.error || 'event not found'}`);
      continue;
    }
    for (const m of ev.markets) {
      next.pmus.push({
        event: slug,
        slug: m.slug,
        id: m.id,
        question: m.question,
        description: m.description,
        endDate: m.endDate,
        active: m.active,
        closed: m.closed,
      });
    }
  }

  // Keep the previous list for a venue whose discovery failed outright, so a blip does not stop collection.
  for (const v of ['kalshi', 'pm', 'pmus']) if (next[v].length === 0 && instruments[v].length) next[v] = instruments[v];
  return next;
}

const idsOf = (ins) =>
  JSON.stringify([ins.kalshi.map((x) => x.ticker), ins.pm.map((x) => x.tokens), ins.pmus.map((x) => x.slug)]);

// ---------- output files (hourly, gzip on rollover) ----------
const hourKey = (ms) => new Date(ms).toISOString().slice(0, 13).replace(/[-T]/g, '');
const fileFor = (ms) => path.join(DATA, `ob-${hourKey(ms)}.ndjson`);
let currentFile = null;

function gzipFinished(exceptFile) {
  for (const f of fs.readdirSync(DATA)) {
    if (!f.endsWith('.ndjson')) continue;
    const full = path.join(DATA, f);
    if (full === exceptFile) continue;
    try {
      const gz = zlib.gzipSync(fs.readFileSync(full), { level: 6 });
      fs.writeFileSync(full + '.gz.tmp', gz);
      fs.renameSync(full + '.gz.tmp', full + '.gz');
      fs.rmSync(full);
    } catch (e) {
      log(`gzip failed for ${f}: ${e.message}`);
    }
  }
}

function write(rec, ms) {
  const f = fileFor(ms);
  if (f !== currentFile) {
    currentFile = f;
    // Every hourly file starts with the instrument list, so each file is self-describing.
    fs.appendFileSync(f, JSON.stringify({ type: 'instruments', t: ms, ...instruments }) + '\n');
    setImmediate(() => gzipFinished(f));
    pruneLogs();
  }
  fs.appendFileSync(f, JSON.stringify(rec) + '\n');
}

// ---------- per-venue backoff ----------
const backoff = { kalshi: { fails: 0, skipUntil: 0 }, pm: { fails: 0, skipUntil: 0 }, pmus: { fails: 0, skipUntil: 0 } };
function noteResult(venue, failed, retryAfter) {
  const b = backoff[venue];
  if (!failed) {
    b.fails = 0;
    b.skipUntil = 0;
    return;
  }
  b.fails += 1;
  const ra = Number(retryAfter);
  const waitMs = Number.isFinite(ra) && ra > 0 ? ra * 1000 : Math.min(2 ** b.fails, 15) * INTERVAL_MS;
  if (b.fails >= 3 || retryAfter) b.skipUntil = Date.now() + Math.min(waitMs, 5 * 60 * 1000);
}

// ---------- snapshot ----------
async function snapKalshi() {
  if (!instruments.kalshi.length) return { skipped: 'no instruments' };
  const qs = instruments.kalshi.map((m) => `tickers=${encodeURIComponent(m.ticker)}`).join('&');
  return http(`${CFG.kalshiBase}/markets/orderbooks?${qs}`);
}
async function snapPm() {
  const tokens = instruments.pm.flatMap((m) => (CFG.pmYesOnly ? m.tokens.slice(0, 1) : m.tokens));
  if (!tokens.length) return { skipped: 'no instruments' };
  return http(`${CFG.pmClob}/books`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tokens.map((token_id) => ({ token_id }))),
  });
}
async function snapPmus() {
  if (!instruments.pmus.length) return { skipped: 'no instruments' };
  const tSend = Date.now();
  const books = await Promise.all(
    instruments.pmus.map(async (m) => ({ slug: m.slug, ...(await http(`${CFG.pmusBase}/markets/${encodeURIComponent(m.slug)}/book`)) })),
  );
  const failed = books.filter((b) => b.error);
  return {
    tSend,
    tRecv: Date.now(),
    books,
    ...(failed.length === books.length ? { error: `all ${books.length} book requests failed` } : {}),
    retryAfter: failed.find((b) => b.retryAfter)?.retryAfter,
  };
}

const stats = { started: Date.now(), cycles: 0, ok: { kalshi: 0, pm: 0, pmus: 0 }, err: { kalshi: 0, pm: 0, pmus: 0 }, lastError: {} };
let seq = 0;

function freeBytes() {
  try {
    const s = fs.statfsSync(DATA);
    return s.bavail * s.bsize;
  } catch {
    return Infinity;
  }
}

async function cycle() {
  const t0 = Date.now();
  if (freeBytes() < CFG.minFreeBytes) {
    log(`free disk space below ${CFG.minFreeBytes / 1024 ** 3} GB; skipping snapshot`);
    return;
  }
  const run = (venue, fn) => (Date.now() < backoff[venue].skipUntil ? Promise.resolve({ skipped: 'backoff' }) : fn());
  const [kalshi, pm, pmus] = await Promise.all([run('kalshi', snapKalshi), run('pm', snapPm), run('pmus', snapPmus)]);
  const venues = { kalshi, pm, pmus };
  for (const [v, r] of Object.entries(venues)) {
    if (r.skipped) continue;
    noteResult(v, Boolean(r.error), r.retryAfter);
    if (r.error) {
      stats.err[v] += 1;
      stats.lastError[v] = `${new Date().toISOString()} ${r.error}`;
    } else stats.ok[v] += 1;
  }
  seq += 1;
  stats.cycles += 1;
  write({ type: 'snap', seq, t0, venues }, t0);

  const status = {
    pid: process.pid,
    updated: new Date().toISOString(),
    intervalSec: INTERVAL_MS / 1000,
    uptimeMin: Math.round((Date.now() - stats.started) / 60000),
    cycles: stats.cycles,
    ok: stats.ok,
    err: stats.err,
    lastError: stats.lastError,
    instruments: { kalshi: instruments.kalshi.length, pmTokens: instruments.pm.flatMap((m) => m.tokens).length, pmus: instruments.pmus.length },
    discoveryProblems: instruments.problems,
    currentFile: path.basename(currentFile || ''),
    freeGB: Number((freeBytes() / 1024 ** 3).toFixed(1)),
  };
  try {
    fs.writeFileSync(path.join(DIR, 'status.json.tmp'), JSON.stringify(status, null, 2));
    fs.renameSync(path.join(DIR, 'status.json.tmp'), path.join(DIR, 'status.json'));
  } catch {
    /* ignore */
  }
  if (stats.cycles % Math.max(1, Math.round(300000 / INTERVAL_MS)) === 1) {
    log(`cycles=${stats.cycles} ok=${JSON.stringify(stats.ok)} err=${JSON.stringify(stats.err)} took=${Date.now() - t0}ms`);
  }
  for (const [v, r] of Object.entries(venues)) if (r.error) log(`${v} error: ${r.error}`);
}

async function refreshInstruments(force) {
  if (!force && Date.now() - instruments.discoveredAt < CFG.discoveryEveryMs) return;
  const before = idsOf(instruments);
  instruments = await discover();
  for (const p of instruments.problems) log(`discovery problem: ${p}`);
  if (idsOf(instruments) !== before) {
    log(
      `instruments: kalshi=${instruments.kalshi.length} polymarket=${instruments.pm.length} markets ` +
        `(${instruments.pm.flatMap((m) => m.tokens).length} tokens) polymarket-us=${instruments.pmus.length}`,
    );
    if (currentFile) fs.appendFileSync(currentFile, JSON.stringify({ type: 'instruments', t: Date.now(), ...instruments }) + '\n');
  }
}

async function main() {
  log(`collector starting pid=${process.pid} interval=${INTERVAL_MS / 1000}s once=${ONCE}`);
  gzipFinished(fileFor(Date.now()));
  await refreshInstruments(true);
  if (ONCE) {
    await cycle();
    log('single cycle complete');
    return;
  }
  let nextAt = Math.ceil(Date.now() / INTERVAL_MS) * INTERVAL_MS;
  for (;;) {
    const wait = nextAt - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      await cycle();
      await refreshInstruments(false);
    } catch (e) {
      log(`cycle failed: ${e?.stack || e}`);
    }
    nextAt += INTERVAL_MS;
    if (nextAt < Date.now()) nextAt = Math.ceil(Date.now() / INTERVAL_MS) * INTERVAL_MS;
  }
}

main().catch((e) => {
  log(`fatal: ${e?.stack || e}`);
  process.exit(1);
});
