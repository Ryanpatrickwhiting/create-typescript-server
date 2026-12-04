// Fetch ForecastEx CFTC filing pages 62538 (Bitcoin Threshold), 62478 (Crypto Threshold), 67423 (Bitcoin Price)
// and download the attached official CFTC PDF rule texts!
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const id of ['62538', '62478', '67423']) {
  await sleep(1100);
  const url = `https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts/${id}`;
  const html = await (await fetch(url, { headers: { 'User-Agent': UA } })).text();
  const pdfs = [...new Set([...html.matchAll(/href="([^"]*(?:\.pdf|Download|files)[^"]*)"/gi)].map((m) => m[1]))];
  const clean = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  console.log(`\n=== CFTC FEX ${id} ===`);
  console.log('PDF links:', pdfs.filter((p) => /pdf|Download|File/i.test(p)));
  console.log('Page text:', clean.slice(clean.indexOf('Industry Filings'), clean.indexOf('Industry Filings') + 1000));
  for (const p of pdfs.filter((x) => /\.pdf/i.test(x) || /DownloadFile/i.test(x)).slice(0, 2)) {
    const full = p.startsWith('http') ? p : 'https://www.cftc.gov' + p;
    await sleep(1100);
    const res = await fetch(full, { headers: { 'User-Agent': UA } });
    const buf = Buffer.from(await res.arrayBuffer());
    const fn = `cftc-fex-${id}-${pdfs.indexOf(p)}.pdf`;
    await fs.writeFile(path.join(DATA_DIR, fn), buf);
    console.log(`  Saved ${fn} (${buf.length} B) from ${full}`);
  }
}
