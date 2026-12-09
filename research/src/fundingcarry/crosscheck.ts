/**
 * Independent 3-day candle cross-check against files downloaded by fetch.ts.
 *
 *   node --import tsx src/fundingcarry/crosscheck.ts <data dir> [day1] [day2] [day3]
 *
 * Fetches 1-minute candles for BIP-20DEC30-CDE and BTC-USD for three UTC days
 * (5 chunks/day * 3 days * 2 products = 30 strictly sequential requests, >= 1250 ms apart,
 * User-Agent "research-readonly/1.0") and compares them minute-by-minute against
 * <data dir>/<product>/<YYYY-MM-DD>.jsonl.gz.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const BASE = 'https://api.coinbase.com/api/v3/brokerage/market/products';
const UA = 'research-readonly/1.0';
const PACE_MS = 1250;
const DAY_SEC = 86_400;
const CHUNK_MINUTES = 288; // 5 chunks per 1440-minute day, safely <= 350 candle cap
const PRODUCTS = ['BIP-20DEC30-CDE', 'BTC-USD'] as const;

type CandleRow = [number, number, number, number, number, number];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let lastRequestAt = 0;
let totalRequests = 0;

async function fetchChunk(product: string, startSec: number, endSec: number): Promise<CandleRow[]> {
  const elapsed = Date.now() - lastRequestAt;
  if (lastRequestAt > 0 && elapsed < PACE_MS) {
    await sleep(PACE_MS - elapsed);
  }
  const url = `${BASE}/${product}/candles?start=${startSec}&end=${endSec}&granularity=ONE_MINUTE`;
  lastRequestAt = Date.now();
  totalRequests++;

  const res = await fetch(url, {
    headers: {
      'User-Agent': UA,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${product} [${startSec}, ${endSec}]`);
  }
  const body = (await res.json()) as {
    candles?: Array<{
      start: string;
      open: string;
      high: string;
      low: string;
      close: string;
      volume: string;
    }>;
  };
  const candles = body.candles ?? [];
  return candles.map((c) => [
    Number(c.start),
    Number(c.open),
    Number(c.high),
    Number(c.low),
    Number(c.close),
    Number(c.volume),
  ]);
}

function loadDiskDay(filePath: string): Map<number, CandleRow> {
  if (!existsSync(filePath)) {
    throw new Error(`Missing disk file for cross-check: ${filePath}`);
  }
  const raw = gunzipSync(readFileSync(filePath)).toString('utf8');
  const map = new Map<number, CandleRow>();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const row = JSON.parse(trimmed) as CandleRow;
    map.set(row[0], row);
  }
  return map;
}

interface DayCheckSummary {
  product: string;
  day: string;
  fetchedCount: number;
  diskCount: number;
  exactMatches: number;
  onlyInFetched: number;
  onlyInDisk: number;
  valueMismatches: number;
  sampleDiffs: string[];
}

async function main(): Promise<void> {
  const [dataDir, d1 = '2025-10-15', d2 = '2026-04-15', d3 = '2026-10-15'] = process.argv.slice(2);
  if (!dataDir) {
    console.error('usage: crosscheck.ts <data dir> [day1] [day2] [day3]');
    process.exit(2);
  }
  const days = [d1, d2, d3];
  const results: DayCheckSummary[] = [];

  for (const product of PRODUCTS) {
    for (const day of days) {
      const dayStart = Math.floor(Date.parse(`${day}T00:00:00Z`) / 1000);
      const dayEnd = dayStart + DAY_SEC;
      const fetched = new Map<number, CandleRow>();

      for (let s = dayStart; s < dayEnd; s += CHUNK_MINUTES * 60) {
        const chunkEnd = s + (CHUNK_MINUTES - 1) * 60;
        const rows = await fetchChunk(product, s, chunkEnd);
        for (const r of rows) {
          if (r[0] >= dayStart && r[0] < dayEnd) {
            fetched.set(r[0], r);
          }
        }
      }

      const diskPath = join(dataDir, product, `${day}.jsonl.gz`);
      const disk = loadDiskDay(diskPath);

      let exactMatches = 0;
      let onlyInFetched = 0;
      let onlyInDisk = 0;
      let valueMismatches = 0;
      const sampleDiffs: string[] = [];

      for (const [ts, fRow] of fetched) {
        const dRow = disk.get(ts);
        if (!dRow) {
          onlyInFetched++;
          if (sampleDiffs.length < 5) sampleDiffs.push(`onlyInFetched ts=${ts} ${JSON.stringify(fRow)}`);
        } else {
          const same =
            fRow.length === dRow.length &&
            fRow.every((v, idx) => Math.abs(v - dRow[idx]) <= 1e-12);
          if (same) {
            exactMatches++;
          } else {
            valueMismatches++;
            if (sampleDiffs.length < 5) {
              sampleDiffs.push(`mismatch ts=${ts} fetched=${JSON.stringify(fRow)} disk=${JSON.stringify(dRow)}`);
            }
          }
        }
      }

      for (const [ts, dRow] of disk) {
        if (!fetched.has(ts)) {
          onlyInDisk++;
          if (sampleDiffs.length < 5) sampleDiffs.push(`onlyInDisk ts=${ts} ${JSON.stringify(dRow)}`);
        }
      }

      results.push({
        product,
        day,
        fetchedCount: fetched.size,
        diskCount: disk.size,
        exactMatches,
        onlyInFetched,
        onlyInDisk,
        valueMismatches,
        sampleDiffs,
      });
    }
  }

  const allEqual = results.every(
    (r) => r.onlyInFetched === 0 && r.onlyInDisk === 0 && r.valueMismatches === 0,
  );
  console.log(JSON.stringify({ totalRequests, allEqual, results }, null, 2));
  if (!allEqual) {
    process.exit(1);
  }
}

await main();
