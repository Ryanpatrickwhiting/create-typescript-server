/**
 * Synthetic verification scripts for defects and edge cases in research/src/venues/fees.ts.
 * No DB, no network.
 */
import { ceilCents, kalshiFeeModel, kalshiRawFee, polymarketFeeModel } from "../src/venues/fees.js";

console.log("=== F1: ceilCents rounds DOWN when sub-microdollar excess above exact cent is < 5e-7 ===");
{
  const cases = [
    { label: "0.0000004 (tiny positive fee)", x: 0.0000004, exactCeilCent: 0.01 },
    { label: "0.0100004 (just above 1c)", x: 0.0100004, exactCeilCent: 0.02 },
    { label: "0.07 * 0.05 * 0.0001 * 0.9999 (fractional C=0.05, P=0.0001)", x: kalshiRawFee(0.0001, 0.05, "taker", "quadratic", 1), exactCeilCent: 0.01 },
  ];
  for (const c of cases) {
    console.log(c.label, "-> raw =", c.x, "| ceilCents =", ceilCents(c.x), "| exactCeilCent =", c.exactCeilCent);
  }
}

console.log("\n=== F2: Kalshi direct-member ($0.0001) vs ceilCents ($0.01) precision ===");
{
  const k = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1, ticker: "SYNTH" });
  // 1 contract at $0.10: raw = 0.0063. Direct Kalshi member pays $0.0063 ($0.0001 grid); model charges $0.01.
  const raw = kalshiRawFee(0.10, 1, "taker", "quadratic", 1);
  console.log("1c @ $0.10: raw =", raw, "| kalshiFeeModel =", k.fee(0.10, 1, "taker"), "| direct ($0.0001 ceil) =", Math.ceil(raw * 1e4) / 1e4);
}

console.log("\n=== F3: Kalshi 'flat' feeType falls back to quadratic; out-of-bounds price gives negative fee ===");
{
  const flatModel = kalshiFeeModel({ feeType: "flat", feeMultiplier: 1, ticker: "SYNTH-FLAT" });
  console.log("flat feeType (100 @ 0.50):", flatModel.fee(0.50, 100, "taker"), "| notes:", flatModel.notes);
  const stdModel = kalshiFeeModel({ feeType: "quadratic", feeMultiplier: 1, ticker: "SYNTH" });
  console.log("Kalshi out-of-bounds price=1.05 (100c):", stdModel.fee(1.05, 100, "taker"));
  const polyModel = polymarketFeeModel({ feesEnabled: true, feeSchedule: { rate: 0.01, exponent: 1, takerOnly: true } });
  console.log("Polymarket out-of-bounds price=1.05 (100c):", polyModel.fee(1.05, 100, "taker"));
}

console.log("\n=== F4: Polymarket exponent=2 formula vs pre-V2 formula ===");
{
  const pmExp2 = polymarketFeeModel({ feesEnabled: true, feeSchedule: { rate: 0.25, exponent: 2, takerOnly: true } });
  const p = 0.50, c = 100;
  const modelFee = pmExp2.fee(p, c, "taker");
  const preV2Formula = c * p * 0.25 * Math.pow(p * (1 - p), 2); // 1.5625% of $50 trade value = $0.78125
  console.log("100 @ $0.50, rate=0.25, exp=2: polymarketFeeModel =", modelFee, "| pre-V2 (C*p*r*(p(1-p))^2) =", preV2Formula);
}
