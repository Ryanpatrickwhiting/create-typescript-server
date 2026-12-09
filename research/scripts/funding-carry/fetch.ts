/**
 * Test C data: one-minute candles for one Coinbase product, one gzip file per UTC day.
 *
 *   node --import tsx scripts/funding-carry/fetch.ts <product> <out dir> [first day] [last day]
 *
 * Public market endpoint, no key. Resumable: a day already on disk is skipped, except the two most
 * recent days, which may have been incomplete when first read. Each file is JSON lines of
 * [start seconds, open, high, low, close, volume], oldest first. A minute with no trade has no line.
 */
import { existsSync, mkdirSync, renameSync, statfsSync, writeFileSync, appendFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const [product, outDir, firstDay = '2025-09-24', lastDay = '2026-12-09'] = process.argv.slice(2);
if (!product || !outDir) {
  console.error('usage: fetch.ts <product> <out dir> [first day] [last day]');
  process.exit(2);
}
const BASE = 'https://api.coinbase.com/api/v3/brokerage/market/products';
const UA = { 'User-Agent': 'research-readonly/1.0' };
const PACE_MS = 1200;
const MIN_FREE_GIB = 10;
const dir = join(outDir, product);
mkdirSync(dir, { recursive: true });
const ledger = join(outDir, `${product}.ledger.log`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const freeGib = () => {
  const s = statfsSync(outDir);
  return (Number(s.bavail) * Number(s.bsize)) / 1024 ** 3;
};

let requests = 0;
async function chunk(start: number, end: number): Promise<number[][]> {
  for (let attempt = 1; ; attempt++) {
    await sleep(PACE_MS);
    requests++;
    let status = 0;
    try {
      const r = await fetch(`${BASE}/${product}/candles?start=${start}&end=${end}&granularity=ONE_MINUTE`, { headers: UA });
      status = r.status;
      if (r.ok) {
        const j = (await r.json()) as { candles: Record<string, string>[] };
        return j.candles.map((c) => [+c.start, +c.open, +c.high, +c.low, +c.close, +c.volume]);
      }
    } catch {
      status = -1;
    }
    appendFileSync(ledger, `${new Date().toISOString()} ${product} ${start} status ${status} attempt ${attempt}\n`);
    if (attempt >= 6) throw new Error(`${product} ${start}: status ${status} after ${attempt} attempts`);
    await sleep(status === 429 ? 30_000 : 5_000 * attempt);
  }
}

const DAY = 86_400;
const first = Date.parse(`${firstDay}T00:00:00Z`) / 1000;
const last = Date.parse(`${lastDay}T00:00:00Z`) / 1000;
const now = Math.floor(Date.now() / 1000);
let done = 0;
let skipped = 0;
for (let d = first; d <= last; d += DAY) {
  const name = new Date(d * 1000).toISOString().slice(0, 10);
  const file = join(dir, `${name}.jsonl.gz`);
  const recent = d + DAY > now - DAY; // may still be filling in
  if (existsSync(file) && !recent) {
    skipped++;
    continue;
  }
  if (d > now) break;
  if (done % 20 === 0 && freeGib() < MIN_FREE_GIB) {
    console.error(`stopping: free space below ${MIN_FREE_GIB} GiB`);
    process.exit(3);
  }
  const rows = new Map<number, number[]>();
  for (let s = d; s < d + DAY; s += 288 * 60) {
    if (s > now) break;
    for (const c of await chunk(s, s + 287 * 60)) if (c[0] >= d && c[0] < d + DAY) rows.set(c[0], c);
  }
  const sorted = [...rows.values()].sort((a, b) => a[0] - b[0]);
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, gzipSync(sorted.map((r) => JSON.stringify(r)).join('\n') + '\n'));
  renameSync(tmp, file);
  done++;
  if (done % 25 === 0) appendFileSync(ledger, `${new Date().toISOString()} ${product} progress ${name} days ${done} requests ${requests}\n`);
}
appendFileSync(ledger, `${new Date().toISOString()} ${product} DONE days ${done} skipped ${skipped} requests ${requests}\n`);
console.log(`${product} DONE days ${done} skipped ${skipped} requests ${requests}`);
