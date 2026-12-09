import { readFileSync } from "node:fs";

export interface Row {
  ticker: string; event: string; series: string; counts: boolean; cent: boolean; status: string;
  vol24: number; close: string; collateral: number; yieldDay: number; rewardDay: number; perDay: number;
  refYes: number; refNo: number; bestYes: number; bestNo: number; shareYes: number; shareNo: number;
}
const source = "C:/Users/Ryanp/Projects/research-ideas-data/liquidity-rewards/snapshot.json";
export const snapshot: { takenAt: string; rows: Row[] } = JSON.parse(readFileSync(source, "utf8"));
export const dayMs = 86_400_000;
const cutoff = Date.parse(snapshot.takenAt) + 30 * dayMs;
export const eligible = snapshot.rows.filter(r => r.counts && r.cent && r.status === "active" &&
  r.collateral > 0 && r.vol24 === 0 && Date.parse(r.close) > cutoff).sort((a,b) => b.yieldDay - a.yieldDay);
export const portfolio: Row[] = [];
let balance = 10_000;
for (const r of eligible) {
  if (r.collateral > balance) continue;
  portfolio.push(r);
  balance -= r.collateral;
}
