import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, REQUEST_LOG_PATH, USER_AGENT } from './http.mjs';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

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

const PDFS = [
  ['kalshi-prime-fee-disclosure-statement.pdf', 'https://kalshi-public-docs.s3.amazonaws.com/regulatory-kinetics/documents/Fee%20Disclosure%20Statement.pdf'],
  ['kalshi-prime-perpetual-futures-interest-program.pdf', 'https://kalshi-public-docs.s3.amazonaws.com/regulatory-kinetics/documents/Perpetual%20Futures%20Interest%20Program.pdf'],
];

const EXTRA_REDIRECTS = [
  ['cme-fee-1', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEG9bY3HG_h3AnMmwYpMwUGDgXzlMwmTgMFbzWQFxkzu47xyU53k8LF3Gz22TRLcWAkJXxCXH6DOo7Zhc1yIZhMFOsZ6x7g0SkAekVckCRm0uEgU6_B7KdpeJukfEL1w99H4rSsR5-KhixAy85Bk9MVTprAT6nEcIB23qQSAHYSiJ22aT5rjQGQDsjHqr80OOt01_-H'],
  ['cme-fee-2', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFFXNM1iU8DMrw5bznRtMMISwEKXZq-0fNd93jLs8c28yfn-N2bMv41VpZZshtZlpWW0pE_iZwf6-tP66S1tunMINIeB2mz4DI8Rrwkg13GkuDEBi_aIJ7SiZSLQYFnBY6049UkkybYo7Dk3tg6bI0Hnaie4ALAIF5-KRaAnrK75nVhVw=='],
  ['ibkr-comm-futures', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH8grOxaOhYOMa7ygyU2k1sMSxO-CAl-9pV5x6z_f3iqwker7Q9T2BIjPWmL1F45bV9CGbVx3KzE8RL5H8s3AToWHzQPvqapsuZecSSgYtAXXV3TpcCcpLxXvapn9LM5xzdovAiBdLibUqOm1HyDQBOK27wFQivBhS9aaY7X2Df2g=='],
  ['kalshi-s3-reg-2', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGh4Betk8aCi_NNrZBoRJnfgrPawtE5MdJ88CTdcgaOpwZfm32Z-eUHuF7Qa-A8wiSn0BUepVSgb6beMMBzvs1F4eDto26Juq5UsSH04I0a87raDnSAMC2nNYzNXEV-kBN2fUl7LniBWGnZr6niyahZYP6j579YISdo-kiGCztjsDygIESRO6g4qNms3n52yntdNVqRKImwaNbU3vU='],
  ['kalshi-fee-web-4', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGfNFFEh6flXAY6Hfxc2avHUvR5BmhBwyixzekPNuLVm1WFfGj6vG0-PRG69p38Poo4exwIseszsl8xauVyZtTIsYn82MZ68wujOpB1t4GriviuIIZwWJXb_427AuS85Lfw5ixqHg=='],
];

async function main() {
  const outDir = path.join(DATA_DIR, 'pdfs');
  ensureDir(outDir);
  logProgress('fetch-kalshi-pdfs', 'started');
  for (let i = 0; i < PDFS.length; i++) {
    if (i > 0) await sleep(1350);
    await fetchBinary(PDFS[i][1], path.join(outDir, PDFS[i][0]));
  }
  const extraResolved = {};
  for (const [label, url] of EXTRA_REDIRECTS) {
    await sleep(1350);
    try {
      const res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
      extraResolved[label] = { status: res.status, location: res.headers.get('location') };
      console.log(`${label}: ${res.status} -> ${res.headers.get('location')}`);
    } catch (e) {
      extraResolved[label] = { error: e.message };
      console.log(`${label}: ERR ${e.message}`);
    }
  }
  fs.writeFileSync(path.join(DATA_DIR, 'resolved-urls-2.json'), JSON.stringify(extraResolved, null, 2), 'utf8');
  logProgress('fetch-kalshi-pdfs', 'done');
}

main();
