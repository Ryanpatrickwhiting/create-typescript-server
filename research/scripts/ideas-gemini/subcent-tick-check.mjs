// Local universe comparison of Kalshi price_level_structure (linear_cent vs tapered_deci_cent vs deci_cent)
// on spreads and near-certain (>0.95) pricing/floor effects. Zero network calls.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

const rl = createInterface({
  input: createReadStream("C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe/kalshi.jsonl"),
  crlfDelay: Infinity,
});

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };
const stats = new Map();
const highCarry = [];

for await (const line of rl) {
  if (!line) continue;
  const ev = JSON.parse(line);
  for (const m of ev.markets || []) {
    const struct = m.price_level_structure || "(none)";
    if (!stats.has(struct)) stats.set(struct, { mkts: 0, quoted: 0, spreads: [], at99: 0, above99: 0, at01: 0, below01: 0 });
    const st = stats.get(struct);
    st.mkts++;
    const bid = num(m.yes_bid_dollars), ask = num(m.yes_ask_dollars);
    if (bid > 0 && ask < 1 && ask > bid) {
      st.quoted++;
      st.spreads.push(ask - bid);
    }
    if (ask === 0.99) st.at99++;
    if (ask > 0.99 && ask < 1) st.above99++;
    if (bid === 0.01) st.at01++;
    if (bid > 0 && bid < 0.01) st.below01++;
    if ((ev.series_ticker === "KXBTCY" || ev.series_ticker === "KXETHY") && (ask >= 0.95 && ask < 1 || bid > 0 && bid <= 0.05)) {
      highCarry.push({ ticker: m.ticker, bid, ask, bidSz: num(m.yes_bid_size_fp), askSz: num(m.yes_ask_size_fp) });
    }
  }
}

console.log("=== KALSHI PRICE_LEVEL_STRUCTURE COMPARISON (from kalshi.jsonl) ===");
for (const [k, v] of stats.entries()) {
  v.spreads.sort((a, b) => a - b);
  const med = v.spreads.length ? v.spreads[Math.floor(v.spreads.length / 2)] : NaN;
  const p25 = v.spreads.length ? v.spreads[Math.floor(v.spreads.length * 0.25)] : NaN;
  console.log(
    `  ${k.padEnd(28)} | mkts=${String(v.mkts).padStart(6)} twoSided=${String(v.quoted).padStart(6)} | ` +
    `spr p25=${(p25 * 100).toFixed(2)}c med=${(med * 100).toFixed(2)}c | ask==0.99:${v.at99} ask>0.99:${v.above99} | bid==0.01:${v.at01} bid<0.01:${v.below01}`,
  );
}
console.log(`\nZero-fee deci_cent KXBTCY/KXETHY tail quotes (${highCarry.length} mkts):`);
for (const x of highCarry.slice(0, 12)) {
  console.log(`  ${x.ticker.padEnd(32)} bid=${x.bid.toFixed(4)} (${x.bidSz}) / ask=${x.ask.toFixed(4)} (${x.askSz})`);
}
