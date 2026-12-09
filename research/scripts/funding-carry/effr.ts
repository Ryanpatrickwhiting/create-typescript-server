/**
 * Fetch the Effective Federal Funds Rate (EFFR) from the New York Fed public API
 * and save the raw JSON response to <out file> (default: effr.json in the given dir).
 *
 *   node --import tsx scripts/funding-carry/effr.ts <out file> [startDate] [endDate]
 *
 * Public unauthenticated endpoint, single HTTP GET request.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const [outFile, startDate = '2025-09-01', endDate = '2026-12-09'] = process.argv.slice(2);
if (!outFile) {
  console.error('usage: effr.ts <out file> [startDate] [endDate]');
  process.exit(2);
}

const url = `https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
const res = await fetch(url, {
  headers: {
    'User-Agent': 'research-readonly/1.0',
    Accept: 'application/json',
  },
});

if (!res.ok) {
  console.error(`NY Fed EFFR request failed: HTTP ${res.status} ${res.statusText}`);
  process.exit(1);
}

const text = await res.text();
// Validate JSON before writing
const parsed = JSON.parse(text) as { refRates?: Array<{ effectiveDate?: string; percentRate?: number }> };
const count = Array.isArray(parsed.refRates) ? parsed.refRates.length : 0;
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
console.log(`Saved ${count} EFFR observations to ${outFile} (${startDate}..${endDate})`);
