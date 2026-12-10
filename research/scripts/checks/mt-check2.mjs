import { readFileSync } from "node:fs";
const b = JSON.parse(readFileSync("C:/Users/Ryanp/Projects/research-ideas-data/maker-taker/score.json", "utf8"));
const man = JSON.parse(readFileSync("C:/Users/Ryanp/Projects/research-ideas-data/maker-taker/manifest.json", "utf8"));
const prim = b.fills.filter((f) => f.scenario === "primary" && f.strategy === "A");
// two A fills: the largest and one chosen by position
const picks = [[...prim].sort((x, y) => y.net - x.net)[0], prim[Math.floor(prim.length / 2)]];
const text = JSON.stringify(man);
for (const f of picks) {
  const m = text.match(new RegExp(`"${f.pair}"[^}]*?"(KX[A-Z0-9.\-]+)"`)) ?? text.match(new RegExp(`(KX[A-Z0-9.\-]+)[^}]*?"${f.pair}"`));
  console.log("fill", f.pair, f.side, "join", f.joinTime, "queueAhead", f.queueAhead, "entry", f.entryPrice, "size", f.size, "trade", f.tradeId, "tradeYes", f.tradeYesPrice, "taker", f.taker, "tradeSize", f.tradeSize, "rule", f.rule, "hedge", f.hedgePrice, "@", f.hedgeTime, "net", f.net.toFixed(4), "ticker?", m?.[1]);
  if (!m) continue;
  const t = Math.floor(Date.parse(f.fillTime) / 1000);
  const r = await fetch(`https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=${m[1]}&limit=200&min_ts=${t - 30}&max_ts=${t + 30}`, { headers: { "user-agent": "research-readonly/1.0" } });
  const j = await r.json();
  for (const tr of j.trades ?? []) console.log("   api:", tr.trade_id, tr.created_time, "yes", tr.yes_price_dollars, "count", tr.count_fp, "taker", tr.taker_side, tr.trade_id === f.tradeId ? "<== the fill's trade" : "");
  await new Promise((r) => setTimeout(r, 1100));
}
console.log(Object.keys(man), JSON.stringify(man).slice(0, 400));
