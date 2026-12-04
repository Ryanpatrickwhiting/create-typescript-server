// Download Rothera Fee Schedule PDF for primary verification & print full data-folder inventory
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';

const rothUrl = 'https://cdn.prod.website-files.com/6a99b37483d294062ea71053/6a99b37483d294062ea71193_Rothera%20Fee%20Schedule_20260520.pdf';
const r = await fetch(rothUrl, { headers: { 'User-Agent': UA } });
if (r.ok) {
  const buf = Buffer.from(await r.arrayBuffer());
  await fs.writeFile(path.join(DATA_DIR, 'rothera-fee-schedule-20260520.pdf'), buf);
  console.log(`Saved rothera-fee-schedule-20260520.pdf (${buf.length} B)`);
}

// Inventory all files in DATA_DIR
const files = await fs.readdir(DATA_DIR);
let totalBytes = 0;
const inv = [];
for (const f of files.sort()) {
  const st = await fs.stat(path.join(DATA_DIR, f));
  totalBytes += st.size;
  inv.push({ file: f, bytes: st.size });
}
console.log(`\nTotal files in data folder: ${inv.length}, total bytes: ${totalBytes.toLocaleString()} (${(totalBytes / 1048576).toFixed(2)} MB)`);
for (const x of inv.filter((i) => i.bytes >= 100_000).sort((a, b) => b.bytes - a.bytes)) {
  console.log(`  ${x.file.padEnd(42)} ${(x.bytes / 1024).toFixed(1).padStart(9)} KB (${x.bytes} B)`);
}
