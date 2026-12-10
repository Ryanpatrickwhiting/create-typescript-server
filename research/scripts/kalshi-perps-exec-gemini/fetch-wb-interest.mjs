import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, pacedFetch, USER_AGENT } from './http.mjs';

const d = path.join(DATA_DIR, 'part3');
const url1 = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGXIWTodPNFKQbijW1jxaCh8aKD6VQ-JVOZQphxvVoaZ39kgeErGPJ52vvLDfAwab91BpWdoCjMbnmmiunm6hiNJtqqkidYrmHVHDFKYotIzjMvlQSvsO5KDiB8bHD1UvAcl7JqZP6zA6jUeKUVoyRpu1pLzeKX-eWOUas=';
const url2 = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGHKO0-qNp84gVx7bD3PCDpPodemAZFQ8S1-73GIMPI5BXkeZ5DkNH1WohUr2VF7bkxcrPRVqotQf-2_EkwUyn5OSR0PVeBqs3d_ZfLRRNHSITV_lJJD2e29Zo4Itx1DlMdQsbFt1A6d4BcIt9ol-DDoLiA-g==';

async function main() {
  for (const [name, u] of [['wb-help-fut-interest', url1], ['wb-help-cash-mgmt', url2]]) {
    await new Promise((r) => setTimeout(r, 1350));
    const r0 = await fetch(u, { redirect: 'manual', headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
    const loc = r0.headers.get('location');
    console.log(name, r0.status, '->', loc);
    if (!loc) continue;
    const res = await pacedFetch(loc);
    fs.writeFileSync(path.join(d, `${name}.html`), res.text, 'utf8');
    const txt = res.text.replace(/<script[\s\S]*?<\/script>/gi, '\n').replace(/<style[\s\S]*?<\/style>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    console.log(`=== ${name} (${res.status}) ===`);
    for (const m of txt.matchAll(/.{0,120}(?:interest|futures|cash|earn|Cash Management).{0,180}/gi)) {
      if (/interest|earn/i.test(m[0])) console.log(' ', m[0].trim());
    }
  }
}

main();
