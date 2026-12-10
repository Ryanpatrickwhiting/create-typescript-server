import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, pacedFetch, REQUEST_LOG_PATH, USER_AGENT } from './http.mjs';

const outDir = path.join(DATA_DIR, 'part3');
ensureDir(outDir);

const REDIRECTS = [
  ['ibkr-comex-mgc-margin', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHZ1h3CDfnSR2tNjyHy241wGOLw34KJhPnw_IIIVGMLRXcH7lVu8X7eRRr8s7bS7Qjnwjr2dBJwMalf4HwbYj5i4TMZVqnjbpnODvUE2aNJnEq0OADDA_ED9L7ZhE6eH7P9h0Ntas9CWYRDtjZQQlpq2bYxmWMAncfvT40pL2giA82D4ZOfSriei-sOlwGO49iKH1TurDbOGhGXCq_4e8uDfuPBRgVGyxFF2qcch5paF50uQvZc'],
  ['ibkr-comex-1oz-margin', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFECKNGFsK1LY_4WNhU_t3NFs2xBzLxtNwsudGG6HrK7qgLDvQVIGoeE7XQP_PcHfWzRyl6unprxRqOh1RLvyiHKHeAEhz2w_V3_SYRbtk7KjrqlrEaJbf6XsWg6sMA_taEjo-X5oxSweZnyibYe0ub_F7hfKx2udpZPoG52Z4euJad0hFwcQ776SPtW4g-OBDvADAAmhialfyGdyR0ZkW6sPcCLd8Z0pPjURYB1wf_9pCtUN1L'],
  ['cme-mgc-margin-page', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHM25vr5U5XbdBCWbp5yMotif7sCczE1gWre_29SOk75uPM25UbSClEfaauHTeGiTEflFsBJf8Mi2gy7CAPybWJZYqhXGqDmkOTnWtuxr-8uCj2W8IhpGFnO-LSwXaL2yYQnXawpfCYX6T3hTtVTweZyjiWs7J0VzPNOsg='],
  ['cme-1oz-margin-advisory', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGqyrrj_BZfDg_pzq--0sGruUooNzMlWs1cjqlzPaHMj6N6TG10nbZ3wRweqbZfwrCklIHOpXuX4eNy8m_kQAB-AOYdHcf6_dFocKp1pmzpaI08S2Bxfj6Gw2JYy3kVgksu0-Tbb7HTxwUfbqeSNX-IVs4iInuPSXj7DLy_zjMToesTCXplKYcWlNgk'],
  ['cme-1oz-margin-page', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGPjbQ0f6b7v4dVz4XivoI8_HntcKsPV3gDGKxaQLNy7u9T7j5FGjFCqS24b-H0cEoFN0KLpgKAbxBPnNAPeH54gq3WxyKSzfcu1dn31_2Yjby8GKLOp2f2dJQ-xBKLxlubSgrilqCZ0yTKAzrdnVkGqSB6HpUs'],
  ['tt-mgc-page', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEEe9mfU1SK1rYp5tzfK9Bi8hLJgcdkMlijJu0D76QtaHdteD2lOy9BnEWZVzFLP7uGCY0-cwPxMbYScaWLTiFqDkcM2fGC0m9-DQOLB6r1bC0ApagT5I747R5rUIjm3CdNStHWiRkvzpKnRGpq3DJDm42Wa2pSD0xBpzSZh-c2MZ4s5PSlo74='],
  ['tt-1oz-page', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGPKl4nYaR8yP42m47EpykUP-KWC2Vv6XqQx6l0jGUGn6tK1EwluDlEkyG2B0ea6pp0E_vLnrdP5dYjkfjmiVKerKc_aonjbjGQv4jvj-uPUq0pRGwa42hsHaQ57YDXAUZAiiekjc-ppV2TW7bL90zqPNcyvMTlwjzyqDYQmf0gkQ=='],
  ['tt-cash-sweep-1', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHVL3UOQusGfVLnEJgNNn-U0CoWqaCFvZSJYbq0pthAjAvPsJgQVMWrVG2NQaX76nqEaXXC89kMdtDb8KwW5Y3yDMy9ErJ4c9V8d5mdaymyiI7WrbEUGPADiimiI8HXkHxtVZ-qRfCy6xvf1rolKA4pUrgyyUqbKHq8Bi86GNZw_vGkwpeQHhVh0KpUXjSxTPiYNsJtKCzan68Q0wHxFSRxg5s='],
];

async function fetchBinaryOrText(name, url) {
  if (url.toLowerCase().endsWith('.pdf')) {
    await new Promise((r) => setTimeout(r, 1500));
    const startedAt = new Date().toISOString();
    const host = new URL(url).host.toLowerCase();
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(25000) });
    const buf = Buffer.from(await res.arrayBuffer());
    const file = path.join(outDir, `${name}.pdf`);
    fs.writeFileSync(file, buf);
    fs.appendFileSync(REQUEST_LOG_PATH, `${JSON.stringify({ time_utc: startedAt, method: 'GET', url, host, status: res.status, content_type: res.headers.get('content-type') ?? '', bytes: buf.length, error: null })}\n`);
    console.log(`FETCH PDF ${name}: ${res.status} (${buf.length}B) <- ${url}`);
  } else {
    const res = await pacedFetch(url);
    const file = path.join(outDir, `${name}.html`);
    fs.writeFileSync(file, res.text, 'utf8');
    console.log(`FETCH ${name}: ${res.status} (${res.text.length}ch) <- ${url}`);
  }
}

async function main() {
  logProgress('fetch-part3-final', 'started');
  const resolved = {};
  for (const [name, url] of REDIRECTS) {
    await new Promise((r) => setTimeout(r, 1350));
    try {
      const res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
      const loc = res.headers.get('location');
      resolved[name] = loc;
      console.log(`RESOLVE ${name}: ${res.status} -> ${loc}`);
    } catch (e) {
      console.log(`RESOLVE ${name}: ERR ${e.message}`);
    }
  }
  fs.writeFileSync(path.join(DATA_DIR, 'resolved-urls-3.json'), JSON.stringify(resolved, null, 2), 'utf8');

  for (const [name, loc] of Object.entries(resolved)) {
    if (!loc) continue;
    try {
      await fetchBinaryOrText(name, loc);
    } catch (e) {
      console.log(`FETCH ${name} ERR: ${e.message}`);
    }
  }

  // Also fetch CME Settlements (single current snapshot) and CME Margins (corrected param) and Yahoo single-day meta quote for Feb & Apr 2027 gold
  const extra = [
    ['cme-margins-mgc-v2.json', 'https://www.cmegroup.com/CmeWS/mvc/Margins/OUTRIGHT.json?productIds=5224'],
    ['cme-margins-1oz-v2.json', 'https://www.cmegroup.com/CmeWS/mvc/Margins/OUTRIGHT.json?productIds=10907'],
    ['cme-settle-mgc.json', 'https://www.cmegroup.com/CmeWS/mvc/Settlements/Futures/Settlements/5224/FUT'],
    ['cme-settle-1oz.json', 'https://www.cmegroup.com/CmeWS/mvc/Settlements/Futures/Settlements/10907/FUT'],
    ['yahoo-quote-gcg27.json', 'https://query1.finance.yahoo.com/v8/finance/chart/GCG27.CMX?range=1d&interval=1d'],
    ['yahoo-quote-gcj27.json', 'https://query1.finance.yahoo.com/v8/finance/chart/GCJ27.CMX?range=1d&interval=1d'],
  ];

  for (const [fname, url] of extra) {
    const res = await pacedFetch(url);
    fs.writeFileSync(path.join(outDir, fname), res.text, 'utf8');
    console.log(`EXTRA ${fname}: ${res.status} (${res.text.length}ch) ${res.error ?? ''}`);
  }

  logProgress('fetch-part3-final', 'done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
