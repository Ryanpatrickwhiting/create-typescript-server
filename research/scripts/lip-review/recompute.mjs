// Offline review. Compare score.json only after independently valuing every tape.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const dir = process.argv[2];
const read = (file) => JSON.parse(readFileSync(join(dir, file + ".json"), "utf8"));
const day = 86_400_000;
const programs = read("programs-paid");
const groups = Map.groupBy(programs, (p) => p.market_ticker);
const hash = (t) => createHash("sha1").update(t).digest("hex");
const sample = [...groups.keys()].sort((a, b) => hash(a).localeCompare(hash(b))).slice(0, 2000);
assert.deepEqual(sample, read("sample").tickers);
assert.equal(new Set(programs.map((p) => p.id)).size, programs.length);
for (const p of programs) {
  assert.ok(p.paid_out && p.incentive_type === "liquidity" && Date.parse(p.end_date) >= Date.parse("2026-11-24Z") && Date.parse(p.end_date) < Date.parse("2026-12-08Z"));
}
console.log("USD per listed period", [Math.min, Math.max].map((fn) => fn(...programs.map((p) => p.period_reward / 10000))));
const series = read("series");
const markets = new Map(read("markets").markets.map((m) => [m.ticker, m]));
const rows = [];
const quiet = [];
let maxRows = 0, overlappingPrints = 0, betweenPeriods = 0, outsideWindow = 0;
const emptyFlows = () => ({ cash: 0, yesPosition: 0, fee: 0, trades: 0, contracts: 0 });
function bookTrade(flow, row, rate) {
  const [, price, qty, buyYes] = row;
  // Cash from selling YES or cost of buying YES. NO is represented as short YES.
  const delta = (buyYes ? -1 : 1) * qty;
  flow.yesPosition += delta;
  flow.cash -= price * delta;
  flow.fee += qty * rate * price * (1 - price);
  flow.trades++;
  flow.contracts += qty;
}
function pnl(flow, mark) {
  return flow.cash - flow.fee + flow.yesPosition * mark;
}
function summarize(rs) {
  const events = Array.from(Map.groupBy(rs, (r) => r.event).values(), (group) =>
    group.reduce((sum, r) => sum + r.reward + r.maker, 0));
  const sum = events.reduce((a, b) => a + b, 0);
  const n = events.length;
  const mean = sum / n;
  const variance = events.reduce((ss, x) => ss + (x - mean) ** 2, 0) / (n - 1);
  const t = sum / Math.sqrt(n * variance);
  const reward = rs.reduce((s, r) => s + r.reward, 0);
  return { rows: rs.length, events: n, reward, maker: sum - reward, retention: sum / reward, t, pass: n >= 100 && sum >= reward / 2 && t >= 2.5 };
}
for (const ticker of sample) {
  const market = markets.get(ticker);
  const ps = groups.get(ticker);
  assert.ok(ps.every((p) => p.event_ticker === market.event_ticker && p.series_ticker === ps[0].series_ticker));
  const spans = ps.map((p) => ({ a: Date.parse(p.start_date), b: Date.parse(p.end_date), reward: p.period_reward / 10000 }));
  const start = Math.min(...spans.map((s) => s.a));
  const end = Math.max(...spans.map((s) => s.b));
  const binary = ["yes", "no"].includes(market.result);
  const bid = +market.yes_bid_dollars, ask = +market.yes_ask_dollars, last = +market.last_price_dollars;
  const quoted = bid > 0 && ask > 0 && ask < 1;
  const mark = binary ? Number(market.result === "yes") : quoted ? (bid + ask) / 2 : last > 0 ? last : null;
  const final = market.status === "finalized";
  if (final) assert.ok(typeof market.settlement_value_dollars === "string" && market.settlement_value_dollars.length);
  const fixedMark = final ? Number(market.settlement_value_dollars) : mark;
  const contractSeries = series[ps[0].series_ticker];
  assert.ok(contractSeries && contractSeries.fee_multiplier === 1);
  const fee = contractSeries.fee_type === "quadratic_with_maker_fees" ? 0.0175 : 0;
  const days = new Map(), marketFlow = emptyFlows();
  for (const span of spans) {
    for (let d = Math.floor(span.a / day); d * day < span.b; d++) {
      const r = days.get(d) ?? { reward: 0, flow: emptyFlows() };
      r.reward += span.reward * (Math.min(span.b, (d+1)*day) - Math.max(span.a, d*day)) / (span.b-span.a);
      days.set(d, r);
    }
  }
  const tape = read("tapes/" + ticker), volumes = new Map();
  maxRows = Math.max(maxRows, tape.length);
  for (const row of tape) {
    const [ms, price, qty, taker] = row;
    assert.ok(price >= 0 && price <= 1 && qty > 0 && (taker === 0 || taker === 1));
    if (ms < start || ms >= end) outsideWindow++;
    const d = Math.floor(ms/day);
    volumes.set(d, (volumes.get(d) ?? 0) + qty);
    const matches = spans.filter((s) => s.a <= ms && ms < s.b).length;
    if (!matches) { betweenPeriods++; continue; }
    if (matches > 1) overlappingPrints++;
    bookTrade(marketFlow, row, fee);
    bookTrade(days.get(d).flow, row, fee);
  }
  const reward = spans.reduce((s, p) => s+p.reward, 0);
  const event = market.event_ticker;
  rows.push({ ticker, event, reward, mark, fixedMark, final, scalar: market.result === "scalar", midpoint: !binary && quoted,
    maker: mark === null ? null : pnl(marketFlow,mark), fixed: fixedMark === null && marketFlow.yesPosition !== 0 ? null : pnl(marketFlow, fixedMark ?? 0), ...marketFlow });
  if (mark === null) continue;
  for (const [d,r] of days) {
    if (!days.has(d-1) || volumes.has(d-1)) continue;
    const a = (d-1)*day, b = d*day;
    // Check union coverage, independently of whether a calendar row exists.
    let through = a;
    for (const s of [...spans].sort((x,y) => x.a-y.a)) {
      if (s.a <= through) through = Math.max(through, s.b);
    }
    quiet.push({ event, ticker, reward: r.reward, maker: pnl(r.flow, mark), prevFullTape: start <= a && end >= b,
      prevFullProgram: through >= b, missedOpenHours: Math.max(0,(start - Math.max(a,Date.parse(market.open_time)))/3600000),
      previousStart: a, tapeStart: start });
  }
}
const primary = rows.filter((r) => r.mark !== null);
const stored = read("score");
const storedMarkets = new Map(stored.rows.map((r) => [r.ticker,r]));
const delta = (a,b) => Math.abs(a-b);
assert.equal(primary.length,storedMarkets.size);
for (const r of primary) {
  const saved=storedMarkets.get(r.ticker);
  assert.equal(saved.trades,r.trades);
  assert.ok(delta(saved.reward,r.reward)<1e-7 && delta(saved.maker,r.maker)<1e-6);
}
const asFixed = (rs) => rs.filter((r) => r.fixed !== null).map((r) => ({...r,maker:r.fixed}));
const skipped=rows.filter((r) => r.mark===null);
console.log("primary",summarize(primary),"max market P&L difference",Math.max(...primary.map((r)=>delta(storedMarkets.get(r.ticker).maker,r.maker))));
console.log("recomputed marks only",summarize(asFixed(rows.filter((r)=>r.fixedMark!==null))));
console.log("include mark-independent results too",summarize(asFixed(rows)));
console.log("skipped", {n:skipped.length,reward:skipped.reduce((s,r)=>s+r.reward,0), trades:skipped.reduce((s,r)=>s+r.trades,0),
  scalar:skipped.filter((r)=>r.scalar).length, unresolved:asFixed(rows).length-rows.length});
console.log("all scalar corrected",summarize(asFixed(rows.filter((r)=>r.scalar))));
console.log("settled, corrected",summarize(asFixed(rows.filter((r)=>r.final))));
console.log("open, corrected incl mark-independent",summarize(asFixed(rows.filter((r)=>!r.final))));
console.log("mark sources among included",Object.fromEntries(["final","midpoint","scalar"].map((k)=>[k,primary.filter((r)=>r[k]).length])));
console.log("quiet as written",summarize(quiet),"complete tape",summarize(quiet.filter((r)=>r.prevFullTape)),
  "complete program",summarize(quiet.filter((r)=>r.prevFullProgram)));
const partial = quiet.filter((r)=>!r.prevFullTape && r.missedOpenHours>0);
console.log("partial quiet rows with missing open hours",partial.length,partial.slice(0,6));
console.log("cache checks",{maxRows,overlappingPrints,betweenPeriods,outsideWindow});
const snapshot=read("snapshot").rows;
const openCent=snapshot.filter((r)=>r.cent && r.status==="active");
for (const r of openCent) {
  assert.equal(r.counts,r.depthYes>=r.target && r.depthNo>=r.target);
  if(r.collateral!==null) assert.ok(delta(r.collateral,2.5*(r.refYes+r.refNo))<1e-7);
  const after=r.refYes!==null && r.refNo!==null && r.depthYes+250>=r.target && r.depthNo+250>=r.target;
  assert.ok(delta(r.rewardDay,after?r.perDay*(r.shareYes+r.shareNo)/2:0)<1e-7);
}
console.log("L2",{openCent:openCent.length,countBefore:openCent.filter((r)=>r.counts).length,
  activated:openCent.filter((r)=>!r.counts && r.rewardDay>0).map((r)=>[r.ticker,r.rewardDay,r.collateral]),
  falseRaw:openCent.filter((r)=>(r.depthYes<r.target && r.rawYes>0)||(r.depthNo<r.target && r.rawNo>0)).length});
