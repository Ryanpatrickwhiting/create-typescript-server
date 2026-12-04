// Print exact rules/descriptions from local pmus.jsonl for candidate decided / near-certain markets.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

const targets = new Set([
  "aachc-cfb-2026-11-28-mostrushtds-calhel",
  "aachc-cfb-2026-11-28-mostrushyds-jacgut",
  "aachc-ufc-lightw-2026-12-31-champ-jusgae",
  "aachc-ufc-welterw-2026-12-31-champ-islmak",
  "aachc-ufc-middlew-2026-12-31-champ-seastr",
  "cpc-btc-hit-h-w-2026-12-04-65000",
]);

const rl = createInterface({
  input: createReadStream("C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe/pmus.jsonl"),
  crlfDelay: Infinity,
});

for await (const line of rl) {
  if (!line) continue;
  const ev = JSON.parse(line);
  for (const m of ev.markets || []) {
    if (targets.has(m.slug)) {
      console.log(`=== ${m.slug} ===`);
      console.log(`Event: ${ev.title} | endDate: ${m.endDate} | payout: ${ev.payoutEstimateTime} (${ev.payoutEstimateMessage || ""})`);
      console.log(`Question: ${m.question}`);
      console.log(`Description: ${m.description}`);
      console.log(`Terms: ${m.contractTermsUrl}\n`);
    }
  }
}
