import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, pacedFetch, REQUEST_LOG_PATH, USER_AGENT } from './http.mjs';

const outDir = path.join(DATA_DIR, 'part3');
ensureDir(outDir);

const REDIRECTS = [
  ['cme-adv-2', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE86rN2t9BCQM9zzddecG3z83GoSI0QNLsOyMBDZhRzcFDQj8XhUkVxGSEEIV0nFBUmIrscPVEA1sm0ZcbgFctfonAqhXIa33ANKdawsyxM_QcsJVJ8WwR_Ctp18lRmaHOXkaYL0Tty3G5oSvGzZoKU2cOyW26LR4sWRVSOxQR7N-TrO2-qd4f1ci-BrOj1'],
  ['cme-adv-3', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGf2KtVZq4FKr30XZIuARn-gTBsYLHtEZ7klYzAiJCngCK0yBzIqMzyIVt1Qr8OSIMy8l5k9WPMdKcax9puHET5tmyjryuhAT4tcEDVHyUiXabLHLloWxPKF97LzeHof9jr1ni8u9WmNsqBWVzQovrXmg8ST1kNhxOeD2mpOz_rLWHrcLHiLINcS-pWNA=='],
  ['cme-adv-4', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFJdXihmYowG1G4SkfsSEKMuP-JH3v1r9wcL_Th43iZQmWTWL8fmjtzO8lzHk3f3qJNL_MB-BCIDnDsCle43H4OSc-0hIjr0yRfJzgmySGmhSqf4DsKDY9gWT-vUKwvB2rLBgfqZ6WaA2cDiAKmDDKmHdGNTmO8EQo2ix4yViJSK7efGY62VZKOjNTFzg=='],
  ['cme-adv-5', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFTa0xoNslI8nYT1F_hyg-yxiKwAm48r-vubxDnjLOHknUz9nvNwAjfLJKDMy4Hul9iedCqJK7NxlsgU7Pau5CeIOKOERx-tQu2-B2GkDKahWoLMmcY77gxE4CI4ss-MyT03ibzNamhPmaX5LzOvYOwoVsVH_RtM2RuaaWObt2bzRW-lYE8bHQxwyLrkA=='],
  ['nt-disc-1', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHyQlAurvoY1xWxzRMSi5rhfVcqQpbUVtkPy8d-C-FXWjJwvv_9NnoWslzpWYbvKBTVFgnzX12haGOtN5GxvLmi17HI0EPZazHsXhg_QcXjrIs-NfZzJ3iQI0U='],
  ['nt-disc-2', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGuYdSMIRGBSt5TM1p9r4-WxZ8E-kiCMZSoytc2doaUDZFdoelBjsaVBIw3S4-whT_iZGnmUm4HuQGNFQqXll9rBxmz8WNMZPTfI9DWwOGjCqvWyogyJfeZMXTq55W1m6mC1KvRX3b2Df2PJzZQzZdtPzV9co_q7wSGW5XVNiOpxn8VfZS_dJwpFksz7xq8zCw8YbL0BFzMKAkoqwDZWqrR9iFeqRbxz-BqxGWEM4jVIh9n_6K58KsG'],
  ['nt-disc-3', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEJcFt6hVf3W4RDismLpVAXOy0t9DCw366Dkc1et5XJnnpoDoKqbso4pn55lpRxg8dRtPuVCRlBNJmxg0HlGe5N94ZyVfFychR_oyU1qjpQwEY3E7cC-VkA3vZGBX1U_qpoOuyQYiQZ'],
  ['wb-fut-1', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_FNW5ba_M76mRsVBBtZhBJ2mt2tY58LRIlWvz_uPgVlGNJ4NQJihFZT7mxzH-8Y6Ai4bye5mUmo15i77-KHXzYKZPhhBz6EYeRdvJYc6S6ZsxgO6Rw1fsrOBHso0NtVdN'],
  ['wb-fut-2', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGqINn9wqu0eqAInyAoL-naorkZdQ_BzQPA9LxoEAICDmODVjyzTKhJmirMs0-daalzbhfQ4YaRBuud6Dfndg94AK-eMHiohsuqkNmTXyWRNqb2Ihc52b7OYL0RGZFRl1zw7DfirXeRBYEGqeDuQyzV8QvXc-whVT7dDp_8YUe0b_ZSCU6BSPX3qPq0VEz4BPqMkRfI'],
  ['wb-fut-5', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQExS0fTfLQb5ySVNm1ldhzy9bXAUyjTNIige6Nvj-NsJddb4R3HQYsWLGVCpjw2dtA3f8Ts8Vbjzflvk5R_N8qUSig9FAKKGJw6K4so-3p4_8fJHFAQoJ0FT87K5y7kCanpgAWdQbQ='],
  ['tt-125', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH0gXnECcFKKyzO-Rkt_zSRSNlTO7Bd4B4XFVpF55ADhXXR0WuktlFGWd_BTtKNn766juiAbkJYOsmMbI_wJXFXa_-spMNz5PfUgk2jabXZJDAAMGGaUuen9QkoZWFd6i5TdmJ-s7GVfbhoCKtD8NO_4LD6Yho0RXcz3HexiA=='],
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
  logProgress('fetch-part3-advisories', 'started');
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
  fs.writeFileSync(path.join(DATA_DIR, 'resolved-urls-4.json'), JSON.stringify(resolved, null, 2), 'utf8');

  for (const [name, loc] of Object.entries(resolved)) {
    if (!loc) continue;
    try {
      await fetchBinaryOrText(name, loc);
    } catch (e) {
      console.log(`FETCH ${name} ERR: ${e.message}`);
    }
  }
  logProgress('fetch-part3-advisories', 'done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
