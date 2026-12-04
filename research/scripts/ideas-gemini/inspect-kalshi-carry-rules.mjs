// Inspect exact rules & strike definitions from local kalshi.jsonl for the high-depth 0.99 weekly shipping & app markets.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

const targets = new Set([
  "KXHORMUZWEEKLY-26DEC06-T10",
  "KXHORMUZWEEKLY-26DEC06-T30",
  "KXSUEZWEEKLY-26DEC06-T350",
  "KXPANAMAWEEKLY-26DEC06-T215",
  "KXBABELMANDEBWEEKLY-26DEC06-T160",
  "KXUBERAPP-26DEC08-T97.5",
  "KXLYFTAPP-26DEC08-T116.5",
  "KXSTREAMARRAY-26DEC08-T85",
  "KXDDSFT-26DEC08-T100",
]);

const rl = createInterface({
  input: createReadStream("C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe/kalshi.jsonl"),
  crlfDelay: Infinity,
});

for await (const line of rl) {
  if (!line) continue;
  const ev = JSON.parse(line);
  for (const m of ev.markets || []) {
    if (targets.has(m.ticker)) {
      console.log(`=== ${m.ticker} (${ev.series_ticker}) ===`);
      console.log(`Title: ${m.title} | Sub: ${m.yes_sub_title} | close: ${m.close_time} | exp: ${m.expected_expiration_time}`);
      console.log(`Bid/Ask: ${m.yes_bid_dollars}(${m.yes_bid_size_fp}) / ${m.yes_ask_dollars}(${m.yes_ask_size_fp}) | vol=${m.volume_fp}`);
      console.log(`rules_primary: ${m.rules_primary}`);
      console.log(`rules_secondary: ${m.rules_secondary}\n`);
    }
  }
}
