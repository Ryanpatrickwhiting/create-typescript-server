import fs from 'node:fs';
const j = JSON.parse(fs.readFileSync('C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues/live-test-gemini.json', 'utf8'));
for (const r of j.results) {
  if (r.takerTaker.netProfit > 0 || r.bestGrossEdgeCents >= 0 || r.category === 'Crypto-15m') {
    console.log(`\n=== ${r.label} (${r.kalshiTicker} vs ${r.geminiSymbol}) ===`);
    console.log(`  K BBO: ${r.kalshiBBO.bid}(${r.kalshiBBO.bidSize}) / ${r.kalshiBBO.ask}(${r.kalshiBBO.askSize}) | feeMult=${r.kalshiFeeMult}`);
    console.log(`  G BBO: ${r.geminiBBO.bid}(${r.geminiBBO.bidSize}) / ${r.geminiBBO.ask}(${r.geminiBBO.askSize})`);
    console.log(`  TT fill:`, r.takerTaker);
    console.log(`  K rules_primary:`, r.kalshiRulesPrimary);
    console.log(`  K rules_secondary:`, r.kalshiRulesSecondary.slice(0, 350));
    console.log(`  G description:`, r.geminiDescription);
  }
}
