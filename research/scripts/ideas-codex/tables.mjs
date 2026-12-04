// Compact views of the full replay outputs. From research/: node scripts/ideas-codex/tables.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
const root = process.env.IDEAS_DATA ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex";
const read = (...path) => JSON.parse(readFileSync(join(root, ...path), "utf8"));
const f = (v, d = 2) => v == null ? "—" : v.toLocaleString("en-US", {minimumFractionDigits: d, maximumFractionDigits: d});
const pair = (x, y, d = 2) => f(x, d) + " / " + f(y, d);
const row = (...cells) => console.log("| " + cells.join(" | ") + " |");
const heading = title => console.log("\n" + title);
const days = process.argv.includes("--discovery") ? ["Discovery"] : ["Discovery", "Holdout"];
const samples = days.flatMap(day => {
  const dir = day === "Discovery" ? "" : "holdout";
  const maker = read(dir, "maker-output.json"), posted = read(dir, "maker-post-output.json");
  const spot = read(dir, "spot-tape-results.json"), candles = read(dir, "spot-candles-results.json");
  return ["BTC", "ETH"].map((asset, i) => ({day, asset, m: maker[i], post: posted[i], s: spot[asset], c: candles[asset]}));
});

heading("Maker markouts in cents, one row per sample and asset");
for (const {day,asset,m} of samples) {
  row(day, asset, f(m.settlement.markets,0), f(m.settlement.prints,0), f(m.settlement.qty,2),
    ...m.horizons.map(h => f(h.lastCents,3)), f(m.settlement.cents,3),
    m.settlement.ci95cents.map(v => f(v,3)).join(" to "), f(m.settlement.dollarsPerPrint));
}
heading("Discovery joint cells, 1/5/30/60 seconds and settlement, cents");
for (const [i,b] of samples[0].m.priceAndTime.entries()) {
  const vals = a => [...a.lastCents,a.settleCents].map(x => f(x,2)).join(" / ");
  row(b.time,b.yesPrice,vals(b),vals(samples[1].m.priceAndTime[i]));
}
heading("Historical early-tail screen at cap, including selection on observed incoming size");
for (const {day,asset,m} of samples) {
  const a = m.earlyTimeExtremePassingScreenAt1000Cap, all = m.earlyTimeExtremePricesAt1000Cap;
  row(day, asset, f(m.trainingEarlyTailCents,3), f(m.minTailSizeAtTrainingMean,0), f(a.prints,0),
    f(a.dollarsPerPrint), f(all.dollarsPerPrint), pair(...a.ci95DollarsPerPrint));
}
heading("Clocked maker orders: strict price-through");
for (const {day,asset,post} of samples) {
  const v = post.variants[0];
  row(day,asset,f(v.attempts,0),f(v.filledOrders,0),f(v.filledQty),f(v.pnl),f(v.meanDollarsPerFilledOrder),
    v.mean95ClusterInterval.map(p => f(p)).join(" to "),pair(v.realizedBoth,v.negative20,0),f(v.annualizedPct,0));
}
heading("Spot fixing basis, selected windows. Raw signed/MAE/RMSE/max and anchored MAE, reversed results");
for (const {day,asset,s} of samples) {
  const p = s.proxySummary;
  row(day,asset,f(p.n,0),...[p.raw.signed,p.raw.mae,p.raw.rmse,p.raw.maxAbs,p.anchored.mae].map(n=>f(n,3)),
    pair(p.rawWrong,p.anchoredWrong,0));
}
heading("Mean market correlation of one-second changes, Kalshi leads one / same / spot leads one / spot leads five");
for (const {day,asset,s} of samples)
  row(day,asset,...[-1,0,1,5].map(lag=>f(s.meanCorrelation[lag].mean,3)));
heading("Lagged spot against actual aggressor prints. Positive/assessed, net realized cents on screened quantity");
for (const phase of ["pre","fix"]) for (const {day,asset,s} of samples) {
  const a = s.printScan[phase+"1"], b = s.printScan[phase+"5"];
  row(phase,day,asset,pair(a.positive,a.assessed,0),f(100*a.net/a.qty),pair(b.positive,b.assessed,0),
    f(100*b.net/b.qty),pair(b.modelsPass,b.bothPass,0));
}
heading("Clocked dollar screen, lagged execution. Delay 1 / 5 seconds in each column");
for (const phase of ["pre","fix"]) for (const {day,asset,s} of samples) {
  const a = s.policies[phase+"Alert_1"], b = s.policies[phase+"Alert_5"];
  row(phase,day,asset,pair(a.n,b.n,0),pair(a.medianQ,b.medianQ),pair(a.largestModel,b.largestModel),
    pair(a.net,b.net),pair(a.expectedPass,b.expectedPass,0),pair(a.bothPass,b.bothPass,0),pair(a.exitNet,b.exitNet));
}
heading("Minute-candle validation. At five minutes after open, then at the next minute");
for (const {day,asset,c} of samples)
  row(day,asset,c.considered,c.withCandles,c.scored,pair(c.brierModel,c.brierMid,4),c.signal,c.persistent,f(c.realizedCents));
heading("Final-minute Brier scores. N, partial average / terminal spot / Kalshi");
for (const {day,asset,s} of samples) {
  const result = left => {
    const r = s.reliability[left];
    return [r.n, ...[r.fair,r.terminal,r.tape].map(v=>f(v,5))].join(" / ");
  };
  row(day,asset,...[60,30,10].map(result));
}
