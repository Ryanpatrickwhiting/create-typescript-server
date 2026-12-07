// Run with an extracted 2025FD.txt and an external output directory.
// Requires Node 22+ and Poppler's pdftotext on PATH. No third-party JS packages.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [indexPath, outDir] = process.argv.slice(2);
if (!indexPath || !outDir) throw new Error('Usage: node disclosure-delay.mjs 2025FD.txt external-directory');
mkdirSync(outDir, { recursive: true });
const lines = readFileSync(indexPath, 'utf8').trimEnd().split(/\r?\n/);
const columns = lines.shift().replace(/^\uFEFF/, '').split('\t');
const filings = lines.map(line => Object.fromEntries(line.split('\t').map((v, i) => [columns[i], v.trim()])))
  .filter(row => row.FilingType === 'P' && row.FilingDate.endsWith('/2025'));
const dayNumber = date => {
  const [m, d, y] = date.split('/').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return NaN;
  return t.getTime() / 86400000;
};
const records = [];
const audit = [];
for (const filing of filings) {
  const { DocID: id, FilingDate: filed, First: first, Last: last } = filing;
  const url = `https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2025/${id}.pdf`;
  const file = join(outDir, id + '.pdf');
  let count = 0;
  let negative = 0;
  let statuses = 0;
  let nonNew = 0;
  let classification;
  try {
    if (!existsSync(file)) {
      await delay(175);
      const response = await fetch(url, { headers: { 'User-Agent': 'research-readonly/1.0' }, signal: AbortSignal.timeout(45000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new Error('non-PDF');
      writeFileSync(file, bytes);
    }
    const pdfText = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', file, '-'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    if (!pdfText.trim()) classification = 'no text';
    else if (!/Status:\s*Member\b/.test(pdfText)) classification = 'no member header';
    else {
      classification = 'member';
      // At three page breaks Poppler places the notification and amount one
      // line above the asset and its transaction date. Restore column order.
      const bodyLines = pdfText.replace(
        /^[ \t]*(\d{2}\/\d{2}\/\d{4})[ \t]+\$[^\n]*\n([^\n]*?[ \t])(\d{2}\/\d{2}\/\d{4})[ \t]*$/gm,
        '$2$3 $1',
      ).split('\n');
      for (const [lineIndex, line] of bodyLines.entries()) {
        const status = line.match(/^\s*F\s+S\s*:\s*(New|Amended|Deleted|Changed)\b/i);
        if (status) statuses++;
        // The first date is transaction date; the second is notification date.
        const match = line.match(/\b(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}\/\d{1,2}\/\d{4})\b/);
        if (!match) continue;
        const days = dayNumber(filed) - dayNumber(match[1]);
        if (!Number.isFinite(days) || days < 0) { negative++; continue; }
        // Mark modifications separately; a later amendment is not a fresh signal.
        let rowStatus = 'unmarked';
        for (const next of bodyLines.slice(lineIndex + 1, lineIndex + 15)) {
          if (/\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}\/\d{1,2}\/\d{4}/.test(next)) break;
          const label = next.match(/^\s*F\s+S\s*:\s*(\w+)/i);
          if (label) { rowStatus = label[1].toLowerCase(); break; }
        }
        if (rowStatus !== 'new') { nonNew++; continue; }
        records.push({ id, first, last, filed, date: match[1], notified: match[2], days });
        count++;
      }
    }
  } catch (err) { classification = String(err.message).split('\n')[0]; }
  audit.push({ id, first, last, filed, url, classification, count, negative, nonNew, statuses });
  if (audit.length % 100 === 0) console.log('Examined', audit.length, 'of', filings.length);
}
writeFileSync(join(outDir, 'rows.json'), JSON.stringify(records));
writeFileSync(join(outDir, 'audit.json'), JSON.stringify(audit, null, 2));
const median = sorted => (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
function summarize(list) {
  if (!list.length) return { rows: 0 };
  const byFile = Map.groupBy(list, x => x.id);
  const lags = list.map(x => x.days).sort((a, b) => a - b);
  return {
    forms: byFile.size, rows: lags.length, median: median(lags),
    q25: lags[Math.ceil(lags.length * .25) - 1], q75: lags[Math.ceil(lags.length * .75) - 1],
    within3: lags.filter(x => x <= 3).length, over45: lags.filter(x => x > 45).length,
    anyWithin3: [...byFile.values()].filter(group => group.some(x => x.days <= 3)).length,
    allWithin3: [...byFile.values()].filter(group => group.every(x => x.days <= 3)).length,
  };
}
const groups = Map.groupBy(records, x => x.first + ' ' + x.last);
const result = {
  includedMembers: groups.size, all: summarize(records),
  byMember: Object.fromEntries([...groups].map(([member, list]) => [member, summarize(list)])),
  status: Object.fromEntries([...Map.groupBy(audit, x => x.classification)].map(([k, v]) => [k, v.length])),
};
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(result, null, 2));
console.log(result.status, result.all);
