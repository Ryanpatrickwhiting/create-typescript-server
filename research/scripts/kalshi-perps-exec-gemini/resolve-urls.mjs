import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, pacedFetch } from './http.mjs';

const REDIRECTS = [
  ['kalshi-prime-fee-disclosure', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFXy7nlTx3DhgJWVHKYzE_F0sDOZR5ZzJKz3BRrV5vXO1ScWsQnWBBzabTN6lcvjQNXtzWpgJn3bfsX2R0ObRKTGoVqNug0D3JgFj3bpNjZYUdol_qxE7uYokYCzvy0BwwKYb-86nK9CMvxknqc_BBbUUeXMDG0VSjZmkrFvB9nxzgIOOKpK56nM70vMbqVYDSU3gomueYvNKfkpq-ULEvW'],
  ['kalshi-prime-incentive-program', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE9F0kCtAeCfl4ObgWS5AHffzUwHrWqQwFUD2k0WbcSEPGukzYP5QBOwybIw3gGnguhzVcHF76qmmZPHxPVTqLcCB8u4QSPGgto4A0cj7qalL--wXIgOluQ0M9BKshx87D0sM4Ks3s3sSjGajPEx4dhlZXqPlSNZKrNhRulNcjHTfpScUA7lxj5eU4brx3C9eWcdcGly0TgTkgGnFZPZOQbu87SMmps0qPPvqPy'],
  ['cme-1oz-specs', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHLm6IZGWtjnY1sEDKo9AFxXOaanYrwQ1JlkF-OGObGbbuLweoSodNzVgbGiVQpN0eC-KdrKPFT4xk5pHzl6ztcnL1E6ReYng0rrpLiZXaS23kTbUFiW35qUohcX4kP9QXtC4Fag15B1tZGwVQ2uxpGTZv-oqje'],
  ['cme-mgc-specs', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGxEE4B26e6lW5gMplOib4ayMmfNZZ5f6KP7O6P9doj_pM7bsUX63Rg8xYIK0NHz34vmYbSn2SGbEjwZeD4yNocesHUrBqsvX778eUJTaNLG2lXWsScbmhaSn8MfqBJN6HcbMdnL1_BC9X_Twrw6Y_F6PujYbJEkJO-'],
  ['cme-mgc-calendar', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFTKL4wbscLw6iD3JH055srWxs6xM44r9Kw5HIXUvl3Ylx2G1QCzXdGgaksxQB5iHBQzs-cTknXgehSHgoQn_cYT3wEkacBsd3CPfsfYzdQD_eAF7PG1-dTupa5IgZSu8EEccDarbk1Gg-LQYVmkcKI2T-vP1NAf9thO5dg'],
  ['nt-mgc-comm', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHaPKkGZYAVIYRdc6wNXuedxVgHit8kbOuG9q8pnlfRJr3xOE5eoQaj-uzlGeS5aRwMsdjFEGPqxifPkDS6A9qnApjLMXijGGJx7ixSb3tm83JhoQrxHGNOmo8eEkiG-nwOpva-CA=='],
  ['nt-1oz-comm', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEw5tTUSF6ysa1Mx-wjODxspamYLizUVTaGUpBxXqo8QJxSETKP4yBOahob1YpvmRe2yK0Zj6K5Oxqmo0sUFJFTpQjXgvmoKyXrewiZIA3H0pL1IVXurdsH86TbpQaeKrQ49w=='],
  ['nt-margins', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQDpssPWM_frntCbfjPrlC3rHU1LvNdMMVAD6BY0F2V2IGxD5OZP7PDd0urnOwD81QzJa2D8-eEQTGN_Klg_Vq67DC_TFy-QoM-gYYzGXX6Db0rFZXzPVe1nLoBw98'],
  ['ibkr-interest-comm', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHX3IZUxdHVEtfRwO42tDbtkduwedu2FZTgDRzQBKjDwKAXVVpTTtt_t6Av_q9b1B5kc3tzBvauM1WaGfSoxHaaZr0PQnWIc8eqbJYxqJjw_f9bAbp_DHvWlUvJqGG6HQMFJa5FZ8LsQMhlaIVrTjXfxE9YX56C0ZJ7Z_IF_6U='],
  ['ibkr-interest-rates', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQExQrzAFz5kymI0uIcq2bJiU-lsni07crzamkyJQnpTG3LvexHsxHMYUo-8DX_YbrLCVsf4G6M0WEnThctdbPLOg1yZ4XcB-CXZu9vj-k9YAvvoyvZp-78djoBQATQLjPSfrCEGXNbnZMV8DlZsSI0P1_XSe7sgkpAz6g5gGEgEMvfRLGE='],
  ['tt-commissions', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH3ExbPtI-3AFNli942lQogXSs_WLBB04teoIIY9wrhscCKgVxFMBPI5FAt8m1kUvfqKsrs8aaEVz84wbwQmzce7winjesD8Ero6JzUvNNC3bEsilPSBuOph8zXXBMqeOyGOJ-_DPmGSFZ3tn1thknE-mpCI1d9SKmXxojHiA=='],
  ['tt-margins', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE5eNjeeBR8GbJGwa-amaQo-lEObvJ6Eyxvz5ly5uHEHYPOFgTm59HdN7NrEqq7utSwf4N2tA5arq4YB4DkfdvBoXidPSDNfhRwmy7bvvqquQJJPhMUENo_ANzvLlEJsX_q5sjKu56K9aovbNNU4JBOokQIXvp6Kti5OaR1jA=='],
];

async function main() {
  const resolved = {};
  for (const [label, url] of REDIRECTS) {
    // Use fetch directly with redirect: 'manual' and paced sleep
    const start = new Date().toISOString();
    await new Promise((r) => setTimeout(r, 1350));
    try {
      const res = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': 'research-readonly/1.0' },
        signal: AbortSignal.timeout(15000),
      });
      const loc = res.headers.get('location');
      resolved[label] = { status: res.status, location: loc, utc: start };
      console.log(`${label}: ${res.status} -> ${loc}`);
    } catch (e) {
      resolved[label] = { error: e.message, utc: start };
      console.log(`${label}: ERR ${e.message}`);
    }
  }
  ensureDir(DATA_DIR);
  fs.writeFileSync(path.join(DATA_DIR, 'resolved-urls.json'), JSON.stringify(resolved, null, 2), 'utf8');
}

main();
