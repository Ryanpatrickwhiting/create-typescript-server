// Compare the same eight years for each member in Ballotpedia's historical disclosure workbook.
// Run with Node 20+. An optional path replays a saved response from the URL below.
import { readFile } from 'node:fs/promises';

const sheetUrl = 'https://docs.google.com/spreadsheets/d/1upcHJ20HLtgZBPzCc68a0_pzdql_9LujAPkd3DEOlsw/gviz/tq?tqx=out:json&sheet=Raw%20data&headers=1';

async function fetchSheet() {
  const response = await fetch(sheetUrl, {
    headers: { 'User-Agent': 'research-readonly/1.0' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Google Sheets returned HTTP ${response.status}`);
  return response.text();
}

const body = process.argv[2] ? await readFile(process.argv[2], 'utf8') : await fetchSheet();
const wrapped = body.trim().match(/^(?:\/\*O_o\*\/\s*)?google\.visualization\.Query\.setResponse\(([\s\S]+)\);$/);
if (!wrapped) throw new Error('Expected the public Google Sheets visualization response');
const payload = JSON.parse(wrapped[1]);
if (payload.status !== 'ok') throw new Error('Google Sheets did not return the requested table');

const { cols, rows } = payload.table;
if (cols[1]?.label !== 'f' || cols[6]?.label !== 'Year' || cols[7]?.label !== 'Avg Value (2012$)') {
  throw new Error('Unexpected workbook columns');
}

const recordsById = new Map();
for (const { c: cells } of rows) {
  const id = cells[1]?.v;
  const year = cells[6]?.v;
  if (typeof id !== 'string' || !id.startsWith('N') || !Number.isInteger(year)) continue;
  if (!recordsById.has(id)) recordsById.set(id, []);
  recordsById.get(id).push({ year, amount: cells[7]?.v });
}

const cohort = [];
for (const records of recordsById.values()) {
  if (records.length !== 2) continue;
  const start = records.find(row => row.year === 2004)?.amount;
  const end = records.find(row => row.year === 2012)?.amount;
  if (Number.isFinite(start) && Number.isFinite(end)) cohort.push({ start, end });
}

function summarize(minimumStartingWealth) {
  const ratios = cohort.filter(row => row.start > minimumStartingWealth)
    .map(row => row.end / row.start).sort((a, b) => a - b);
  const count = ratios.length;
  if (!count) throw new Error('No observations meet the wealth threshold');
  const median = (ratios[Math.floor((count - 1) / 2)] + ratios[Math.floor(count / 2)]) / 2;
  return {
    members: count,
    declined: ratios.filter(value => value < 1).length,
    atLeastDoubled: ratios.filter(value => value >= 2).length,
    atLeastQuintupled: ratios.filter(value => value >= 5).length,
    atLeastTenfold: ratios.filter(value => value >= 10).length,
    medianEndingToStartingRatio: median,
  };
}

console.log(JSON.stringify({
  source: sheetUrl,
  pairedMembers: cohort.length,
  nonpositiveStartingWealth: cohort.filter(row => row.start <= 0).length,
  positiveStartingWealth: summarize(0),
  startingWealthOverOneMillion: summarize(1_000_000),
}, null, 2));
