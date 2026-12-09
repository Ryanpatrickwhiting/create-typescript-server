/**
 * Test C correction data: Coinbase's published hourly funding rate, recorded a few minutes after
 * each hour, because the exchange does not publish its history.
 *
 *   node --import tsx scripts/funding-carry/log-published.ts <out file> [hours, 0 = until stopped]
 *
 * Public market endpoint, no key. One request per product per hour. Appends JSON lines.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const [outFile, hoursArg = '0'] = process.argv.slice(2);
if (!outFile) {
  console.error('usage: log-published.ts <out file> [hours]');
  process.exit(2);
}
mkdirSync(dirname(outFile), { recursive: true });
const PRODUCTS = ['BIP-20DEC30-CDE', 'ETP-20DEC30-CDE', 'SLP-20DEC30-CDE', 'PAU-20DEC30-CDE', 'US5-19DEC30-CDE', 'TEK-19DEC30-CDE'];
const BASE = 'https://api.coinbase.com/api/v3/brokerage/market/products';
const UA = { 'User-Agent': 'research-readonly/1.0' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const maxHours = Number(hoursArg);

async function once(): Promise<void> {
  for (const id of PRODUCTS) {
    await sleep(1200);
    const at = new Date().toISOString();
    try {
      const r = await fetch(`${BASE}/${id}`, { headers: UA });
      if (!r.ok) {
        appendFileSync(outFile, JSON.stringify({ at, id, error: r.status }) + '\n');
        continue;
      }
      const j = (await r.json()) as Record<string, unknown> & { future_product_details?: Record<string, unknown> };
      const d = j.future_product_details ?? {};
      const m = (d.overnight_margin_rate ?? {}) as Record<string, unknown>;
      appendFileSync(
        outFile,
        JSON.stringify({
          at,
          id,
          fundingRate: d.funding_rate,
          fundingTime: d.funding_time,
          indexPrice: d.index_price,
          price: j.price,
          shortMargin: m.short_margin_rate,
        }) + '\n',
      );
    } catch (e) {
      appendFileSync(outFile, JSON.stringify({ at, id, error: String(e) }) + '\n');
    }
  }
}

for (let n = 0; maxHours === 0 || n < maxHours; n++) {
  await once();
  const now = Date.now();
  const next = Math.floor(now / 3_600_000) * 3_600_000 + 3_600_000 + 4 * 60_000; // four minutes past the next hour
  await sleep(next - now);
}
