import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, pacedFetch, REQUEST_LOG_PATH, USER_AGENT } from './http.mjs';

const outDir = path.join(DATA_DIR, 'part3');
ensureDir(outDir);

const TARGETS = [
  // CME Group
  ['cme-1oz-faq.html', 'https://www.cmegroup.com/articles/faqs/faq-1-oz-gold-futures.html'],
  ['cme-1oz-specs.html', 'https://www.cmegroup.com/markets/metals/precious/1-ounce-gold.contractSpecs.html'],
  ['cme-1oz-calendar.html', 'https://www.cmegroup.com/markets/metals/precious/1-ounce-gold.calendar.html'],
  ['cme-1oz-margins.html', 'https://www.cmegroup.com/markets/metals/precious/1-ounce-gold.margins.html'],
  ['cme-mgc-specs.html', 'https://www.cmegroup.com/markets/metals/precious/e-micro-gold.contractSpecs.html'],
  ['cme-mgc-calendar.html', 'https://www.cmegroup.com/markets/metals/precious/e-micro-gold.calendar.html'],
  ['cme-mgc-margins.html', 'https://www.cmegroup.com/markets/metals/precious/e-micro-gold.margins.html'],
  ['cme-clearing-fees.html', 'https://www.cmegroup.com/company/clearing-fees.html'],
  // Interactive Brokers
  ['ibkr-comm-futures.html', 'https://www.interactivebrokers.com/en/pricing/commissions-futures.php'],
  ['ibkr-micro-futures.html', 'https://www.interactivebrokers.com/en/trading/micro-futures-comparison.php'],
  ['ibkr-margin-futures.html', 'https://www.interactivebrokers.com/en/trading/margin-futures-fops.php'],
  ['ibkr-interest-rates.html', 'https://www.interactivebrokers.com/en/accounts/fees/pricing-interest-rates.php'],
  ['ibkr-interest-compare.html', 'https://www.interactivebrokers.com/en/pricing/interest-rates-compare.php'],
  // NinjaTrader
  ['nt-commissions.html', 'https://ninjatrader.com/pricing/commissions/'],
  ['nt-margins.html', 'https://ninjatrader.com/pricing/margins/'],
  // tastytrade
  ['tt-pricing.html', 'https://tastytrade.com/pricing/'],
  ['tt-support-comm.html', 'https://support.tastytrade.com/support/s/solutions/articles/43000435233'],
  ['tt-support-margins.html', 'https://support.tastytrade.com/support/s/solutions/articles/43000503071'],
];

const PDF_TARGETS = [
  ['cme-ser-9477.pdf', 'https://www.cmegroup.com/content/dam/cmegroup/notices/ser/2024/12/ser-9477.pdf'],
  ['cme-filing-24-474.pdf', 'https://www.cmegroup.com/content/dam/cmegroup/market-regulation/rule-filings/2024/12/24-474.pdf'],
];

async function fetchBinary(url, outFile) {
  const startedAt = new Date().toISOString();
  const host = new URL(url).host.toLowerCase();
  let status = 0;
  let contentType = '';
  let bytes = 0;
  let error = null;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(25000),
    });
    status = res.status;
    contentType = res.headers.get('content-type') ?? '';
    const buf = Buffer.from(await res.arrayBuffer());
    bytes = buf.length;
    fs.writeFileSync(outFile, buf);
  } catch (e) {
    error = e.message;
  }
  fs.appendFileSync(REQUEST_LOG_PATH, `${JSON.stringify({ time_utc: startedAt, method: 'GET', url, host, status, content_type: contentType, bytes, error })}\n`);
  console.log(`${path.basename(outFile)}: ${status} ${contentType} (${bytes} B) ${error ?? ''}`);
}

async function main() {
  logProgress('fetch-part3', 'started');
  for (const [name, url] of TARGETS) {
    const res = await pacedFetch(url);
    fs.writeFileSync(path.join(outDir, name), res.text, 'utf8');
    console.log(`${name}: ${res.status} (${res.text.length} ch) ${res.error ?? ''}`);
  }
  for (const [name, url] of PDF_TARGETS) {
    await new Promise((r) => setTimeout(r, 1500));
    await fetchBinary(url, path.join(outDir, name));
  }
  logProgress('fetch-part3', 'done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
