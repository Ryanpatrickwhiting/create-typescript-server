import fs from 'node:fs/promises';
import path from 'node:path';
const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const id of ['58018', '56476']) {
  await sleep(1100);
  const html = await (await fetch(`https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts/${id}`, { headers: { 'User-Agent': UA } })).text();
  const pdfs = [...new Set([...html.matchAll(/href="(https?:\/\/[^"]+\.pdf|\/filings\/[^"]+\.pdf)"/gi)].map((m) => m[1]))];
  console.log(`CFTC FEX ${id} PDFs:`, pdfs);
  for (let i = 0; i < Math.min(2, pdfs.length); i++) {
    const u = pdfs[i].startsWith('http') ? pdfs[i] : 'https://www.cftc.gov' + pdfs[i];
    await sleep(1100);
    const buf = Buffer.from(await (await fetch(u, { headers: { 'User-Agent': UA } })).arrayBuffer());
    const fn = `cftc-fex-${id}-${i}.pdf`;
    await fs.writeFile(path.join(DATA_DIR, fn), buf);
    console.log(`  Saved ${fn} (${buf.length} B) from ${u}`);
  }
}
