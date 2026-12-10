import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, pacedFetch, REQUEST_LOG_PATH, USER_AGENT } from './http.mjs';

const outDir = path.join(DATA_DIR, 'part3');
ensureDir(outDir);

// Inspect ibkr-margin-futures.html for how exchange margin tables are loaded
const ibMarg = fs.readFileSync(path.join(outDir, 'ibkr-margin-futures.html'), 'utf8');
const ibScripts = [...new Set([...ibMarg.matchAll(/(?:url|href|src|fetch|load|ajax|comex)[^"'\n]{0,120}/gi)].map((m) => m[0]))].filter((s) => /comex|margin|fut|json|php/i.test(s));
console.log('IBKR margin-futures hints:', ibScripts.slice(0, 20));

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
  logProgress('fetch-cme-brokers2', 'started');

  // 1. Download CME NYMEX/COMEX fee schedule XLSX
  await fetchBinary(
    'https://www.cmegroup.com/company/files/nymex-fee-schedule-2026-12-07.xlsx',
    path.join(outDir, 'nymex-fee-schedule-2026-12-07.xlsx')
  );

  // 2. CME ProductSlate lookup for 1OZ and MGC
  const cmeLookups = [
    ['cme-slate-1oz.json', 'https://www.cmegroup.com/CmeWS/mvc/ProductSlate/V2/List?pageNumber=1&search=1OZ'],
    ['cme-slate-mgc.json', 'https://www.cmegroup.com/CmeWS/mvc/ProductSlate/V2/List?pageNumber=1&search=MGC'],
    ['nt-pricing.html', 'https://ninjatrader.com/pricing/'],
    ['nt-margin-1oz.html', 'https://ninjatrader.com/margin-details/?symbol=1OZ'],
    ['nt-margin-mgc.html', 'https://ninjatrader.com/margin-details/?symbol=MGC'],
    ['schwab-futures-pricing.html', 'https://www.schwab.com/futures/pricing'],
    ['schwab-futures-margins.html', 'https://www.schwab.com/futures/margin-requirements'],
  ];

  const productIds = {};
  for (const [name, url] of cmeLookups) {
    const res = await pacedFetch(url);
    fs.writeFileSync(path.join(outDir, name), res.text, 'utf8');
    console.log(`${name}: ${res.status} (${res.text.length} ch) ${res.error ?? ''}`);
    if (name.startsWith('cme-slate-') && res.ok) {
      try {
        const j = JSON.parse(res.text);
        const prods = j.products ?? [];
        for (const p of prods) {
          if (p.globex === '1OZ' || p.globex === 'MGC' || p.clearing === '1OZ' || p.clearing === 'MGC') {
            productIds[p.globex || p.clearing] = { id: p.id, name: p.name, exch: p.exch, cleared: p.cleared };
          }
        }
      } catch {}
    }
  }
  console.log('CME productIds found:', productIds);

  // 3. Fetch CME ProductCalendar, Margins, and ONE current Quote snapshot for 1OZ and MGC
  for (const [sym, info] of Object.entries(productIds)) {
    const pid = info.id;
    const endpoints = [
      [`cme-calendar-${sym}.json`, `https://www.cmegroup.com/CmeWS/mvc/ProductCalendar/Future/${pid}`],
      [`cme-margins-${sym}.json`, `https://www.cmegroup.com/CmeWS/mvc/Margins/OUTRIGHT.json?productIds=${pid}&sortField=exchange&sortAsc=true&pageSize=50&pageNumber=1`],
      [`cme-quotes-${sym}.json`, `https://www.cmegroup.com/CmeWS/mvc/Quotes/Future/${pid}/G`],
      [`cme-specs-${sym}.json`, `https://www.cmegroup.com/CmeWS/mvc/ProductSpecs/Future/${pid}`],
    ];
    for (const [name, url] of endpoints) {
      const res = await pacedFetch(url);
      fs.writeFileSync(path.join(outDir, name), res.text, 'utf8');
      console.log(`${name}: ${res.status} (${res.text.length} ch) ${res.error ?? ''}`);
    }
  }

  logProgress('fetch-cme-brokers2', 'done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
