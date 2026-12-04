// Cross-family strike ordering on Kalshi for the Dec 2 US crypto tape date and its fixed next-day holdout.
// From research/: node --import tsx scripts/ideas-codex/endpoint.mts [--holdout] [--offline]
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { KALSHI_TAKER_COEF, kalshiFeeModel, orderFee } from "../../src/venues/fees.js";
import type { FeeModel, Level } from "../../src/types.js";

interface Market {
  ticker: string;
  open_time: string;
  close_time: string;
  settlement_ts: string;
  rules_primary: string;
  rules_secondary: string;
  strike_type: string;
  floor_strike: number;
  status: string;
  market_type: string;
  notional_value_dollars: string;
  expiration_value: string;
  result: string;
}

interface Candle {
  end_period_ts: number;
  yes_bid?: { close_dollars?: string };
  yes_ask?: { close_dollars?: string };
  volume_fp: string;
}

interface Print extends Level {
  t: number;
}

const data = process.env.IDEAS_DATA ?? "C:/Users/Ryanp/Projects/research-ideas-data/codex";
const holdout = process.argv.includes("--holdout");
const offline = process.argv.includes("--offline");
const dir = holdout ? join(data, "endpoint", "holdout") : join(data, "endpoint");
const marketDir = holdout ? join(data, "holdout") : data;
const base = "https://api.elections.kalshi.com/trade-api/v2";
const start = Date.parse(holdout ? "2026-12-02T22:00:00Z" : "2026-12-01T22:00:00Z") / 1000;
const end = start + 24 * 3600;
const manifest = new Map<string, number>();
mkdirSync(dir, { recursive: true });

const local = (p: string) => JSON.parse(readFileSync(p, "utf8"));

async function get(route: string, qs: Record<string, string | number> = {}) {
  const url = new URL(base + route);
  for (const [key, val] of Object.entries(qs)) url.searchParams.set(key, String(val));
  const name = createHash("sha256").update(url.href).digest("hex");
  const path = join(dir, name + ".json");
  if (!existsSync(path)) {
    if (offline) throw new Error("Offline endpoint cache missing " + url.href);
    for (let attempt = 0; ; attempt++) {
      await sleep(750);
      const response = await fetch(url, { headers: { "User-Agent": "research-readonly/1.0" }, signal: AbortSignal.timeout(60000) });
      if (response.status === 429) {
        await sleep(Math.max(5500 * (attempt + 1), 1000 * Number(response.headers.get("retry-after") ?? 0)));
        if (attempt < 6) continue;
      }
      if (!response.ok) throw new Error(`${url.href} returned ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      JSON.parse(bytes.toString());
      writeFileSync(path + ".part", bytes);
      renameSync(path + ".part", path);
      break;
    }
  }
  const bytes = readFileSync(path);
  manifest.set(url.href, bytes.length);
  return JSON.parse(bytes.toString());
}

async function listings(series: string) {
  const markets: Market[] = [];
  let cursor = "";
  do {
    const query = { series_ticker: series, status: "settled", min_close_ts: start + 1, max_close_ts: end, limit: 1000 };
    const page = await get("/markets", cursor ? { ...query, cursor } : query);
    markets.push(...page.markets);
    cursor = page.cursor;
  } while (cursor);
  return markets;
}

function model(s: {ticker: string; fee_type: string; fee_multiplier: number}) {
  assert.equal(s.fee_type, "quadratic");
  assert.equal(s.fee_multiplier, 1);
  return kalshiFeeModel({ticker: s.ticker, feeType: s.fee_type, feeMultiplier: s.fee_multiplier});
}

function prices(candle?: Candle) {
  if (!candle || candle.yes_ask?.close_dollars == null || candle.yes_bid?.close_dollars == null) return null;
  const bid = Number(candle.yes_bid.close_dollars), ask = Number(candle.yes_ask.close_dollars);
  return bid >= 0 && bid <= ask && ask <= 1 ? { bid, ask } : null;
}

function checkRule(m: Market, asset: string, updown: boolean) {
  assert.match(m.rules_primary, /simple average of the sixty seconds of CF Benchmarks'/);
  assert.match(m.rules_secondary, /60 RTI prices are collected/);
  assert.match(m.rules_primary, asset === "BTC" ? /\bBRTI\b/ : updown ? /\bETHUSDRTI\b/ : /Ethereum Real-Time Index \(ERTI\)/);
  assert.equal(m.strike_type, updown ? "greater_or_equal" : "greater");
  assert.equal(m.status, "finalized");
  assert.equal(m.market_type, "binary");
  assert.equal(Number(m.notional_value_dollars), 1);
  assert.equal(typeof m.floor_strike, "number");
  if (updown) {
    assert.match(m.rules_primary, /is at least the simple average/);
    assert.match(m.rules_secondary, /rounded to the nearest 2 decimal places/);
  } else {
    assert.equal(m.rules_primary.includes("is above " + m.floor_strike + " at "), true);
  }
  const value = Number(m.expiration_value);
  assert.ok(m.expiration_value && Number.isFinite(value));
  assert.equal(m.result === "yes", updown ? value >= m.floor_strike : value > m.floor_strike);
}

// Only download the tape around candles with a positive after-fee floor. No authentication.
async function takerPrints(ticker: string, t: number, side: "yes"|"no") {
  let cursor = "";
  const seen = new Set<string>();
  const prints: Print[] = [];
  do {
    const query = { ticker, min_ts: t-5, max_ts: t+11, limit: 1000 };
    const page = await get("/markets/trades", cursor ? { ...query, cursor } : query);
    for (const trade of page.trades) {
      assert.ok(trade.trade_id);
      if (seen.has(trade.trade_id)) continue;
      seen.add(trade.trade_id);
      if (trade.taker_side !== side) continue;
      const [whole, fraction = ""] = trade.created_time.replace(/Z$/, "").split(".");
      const at = Date.parse(whole + "Z") / 1000 + Number("0." + fraction);
      const price = Number(side === "yes" ? trade.yes_price_dollars : trade.no_price_dollars);
      const size = Number(trade.count_fp);
      assert.ok(Number.isFinite(at) && price > 0 && price < 1 && size > 0);
      if (at >= t-5 && at < t+10) prints.push({t: at, price, size});
    }
    cursor = page.cursor;
  } while (cursor);
  return prints;
}

// Upper bound on net floor seen in a time bin: retrospectively pick cheapest observed
// YES and NO taker fills. Coincidence of executions grants no queue or remaining depth.
function optimisticPair(yes: Level[], no: Level[], yesFee: FeeModel, noFee: FeeModel) {
  const cheapFirst = (levels: Level[]) => levels.map(level => ({...level})).sort((a, b) => a.price - b.price);
  const yesLevels = cheapFirst(yes), noLevels = cheapFirst(no);
  const yesFills = [], noFills = [];
  let i = 0, j = 0, contracts = 0, cost = 0;
  while (i < yesLevels.length && j < noLevels.length) {
    const x = yesLevels[i], y = noLevels[j];
    const unitFee = KALSHI_TAKER_COEF * (x.price * (1 - x.price) + y.price * (1 - y.price));
    if (x.price + y.price + unitFee >= 1) break;
    const size = Math.min(x.size, y.size);
    contracts += size;
    cost += size * (x.price + y.price);
    yesFills.push({price: x.price, size});
    noFills.push({price: y.price, size});
    x.size -= size;
    y.size -= size;
    if (x.size < 1e-8) i++;
    if (y.size < 1e-8) j++;
  }
  const feesWithoutRounding = [...yesFills, ...noFills].reduce(
    (n, fill) => n + KALSHI_TAKER_COEF * fill.price * (1 - fill.price) * fill.size, 0
  );
  const upperBound = contracts - cost - feesWithoutRounding;
  cost += orderFee(yesFee, yesFills) + orderFee(noFee, noFills);
  return {contracts, net: contracts - cost, upperBound};
}

// Assume every observed qualifying taker print can be intercepted, up to the fixed limit.
// When the legs fill unequally, the smaller quantity is the guaranteed settlement payout.
function fixedLimit(prints: Print[], limit: number, count: number, fee: FeeModel) {
  const fills = [];
  let quantity = 0;
  for (const p of [...prints].sort((x,y)=>x.t-y.t)) {
    if (p.price > limit+1e-9) continue;
    const n = Math.min(p.size,count-quantity);
    fills.push({price:p.price,size:n});
    quantity+=n;
    if (count-quantity < 1e-9) break;
  }
  const cost = fills.reduce((c,f)=>c+f.price*f.size,0) + orderFee(fee,fills);
  return {quantity,cost};
}

const output: Record<string, unknown> = {};
for (const asset of ["BTC", "ETH"]) {
  const series = "KX" + asset + "D";
  const hourly = await listings(series);
  const hourlyFee = (await get("/series/" + series)).series;
  const feeChanges = await get("/series/fee_changes", { series_ticker: series, show_historical: "true" });
  assert.equal(feeChanges.series_fee_change_arr.length, 0);
  assert.deepEqual(local(join(data, "event-fees.json")).event_fee_changes, []);
  const hFee = model(hourlyFee);
  const uFee = model(local(join(data, `series-KX${asset}15M.json`)).series);
  const listed: Market[] = local(join(marketDir, `markets-KX${asset}15M.json`)).markets;
  const updowns = listed.filter(m => {
    const timestamp = Date.parse(m.close_time) / 1000;
    return timestamp > start && timestamp <= end && m.close_time.endsWith(":00:00Z");
  }).sort((a, b) => a.close_time.localeCompare(b.close_time));
  const scheduled = Array.from({length: 24}, (_, i) => (start + (i + 1) * 3600) * 1000);
  const closeTimes = new Set(updowns.map(m => Date.parse(m.close_time)));
  assert.equal(closeTimes.size, updowns.length, asset + " duplicate hourly close");
  const missingFixings = scheduled.filter(ts => !closeTimes.has(ts)).map(ts => new Date(ts).toISOString());
  const observations = [], selections = [], missingBrackets = [];
  for (const u of updowns) {
    const close = Date.parse(u.close_time) / 1000, open = Date.parse(u.open_time) / 1000;
    const strikes = hourly.filter(m => m.close_time === u.close_time && Date.parse(m.open_time) / 1000 <= open);
    strikes.sort((a,b) => a.floor_strike - b.floor_strike);
    // Robust to strict 'above' on the hourly contract and rounding of the 15-minute fixing.
    // Work in cents and require a full cent of separation on both sides.
    const target = Math.round(100 * u.floor_strike);
    const lo = strikes.filter(m => Math.round(100 * m.floor_strike) < target).at(-1);
    const hi = strikes.find(m => Math.round(100 * m.floor_strike) > target);
    if (!lo || !hi) {
      missingBrackets.push({ ticker: u.ticker, lower: lo?.ticker, higher: hi?.ticker });
    }
    const bounds = [lo, hi].filter((m): m is Market => m !== undefined);
    if (!bounds.length) continue;
    checkRule(u, asset, true);
    for (const leg of bounds) {
      checkRule(leg, asset, false);
      assert.equal(Number(leg.expiration_value), Number(u.expiration_value), leg.ticker + " fixing discrepancy");
    }
    assert.equal(close-open, 900);
    if (lo) assert.ok(Number(lo.result === "yes") >= Number(u.result === "yes"));
    if (hi) assert.ok(Number(u.result === "yes") >= Number(hi.result === "yes"));
    selections.push({ end: u.close_time, ticker: u.ticker, lo: lo?.ticker, hi: hi?.ticker,
      pairs: bounds.length, floor: u.floor_strike, value: u.expiration_value });
    const resp = await get("/markets/candlesticks", {
      market_tickers: [lo?.ticker, u.ticker, hi?.ticker].filter(Boolean).join(","), start_ts: open, end_ts: close, period_interval: 1,
    });
    const candles = new Map<string, Map<number, Candle>>();
    for (const market of resp.markets) {
      candles.set(market.market_ticker, new Map(market.candlesticks.map((c: Candle) => [c.end_period_ts, c])));
    }
    const pairs: [Market, Market, FeeModel, FeeModel][] = [];
    if (lo) pairs.push([lo, u, hFee, uFee]);
    if (hi) pairs.push([u, hi, uFee, hFee]);
    for (let t = open+60; t < close; t+=60) {
      for (const [lower, higher, lowFee, highFee] of pairs) {
        const lc = candles.get(lower.ticker)?.get(t), hc = candles.get(higher.ticker)?.get(t);
        const l = prices(lc), h = prices(hc);
        if (!l || !h || l.ask <= 0 || l.ask >= 1 || h.bid <= 0 || h.bid >= 1) continue;
        const gross = h.bid-l.ask;
        // An arbitrarily large order cannot cost less per contract in fees than this unrounded limit.
        const asymptotic = gross - KALSHI_TAKER_COEF * (l.ask * (1-l.ask) + h.bid * (1-h.bid));
        const lot = 1000;
        const rounded = lot * gross - lowFee.fee(l.ask,lot,"taker") - highFee.fee(1-h.bid,lot,"taker");
        observations.push({ t, lower: lower.ticker, higher: higher.ticker, ask: l.ask, bid: h.bid, gross, asymptotic, rounded,
          bothTraded: Number(lc?.volume_fp) > 0 && Number(hc?.volume_fp) > 0 });
      }
    }
  }
  const sorted = observations.sort((a,b)=>b.asymptotic-a.asymptotic);
  const pairedStrikes = selections.reduce((n, s) => n + s.pairs, 0);
  const summary = {
    series, hourlyListings: hourly.length, scheduledFixings: scheduled.length, missingFixings, missingBrackets,
    fixings: selections.length, first: updowns[0]?.close_time, last: updowns.at(-1)?.close_time,
    pairedStrikes, candidateMinutes: pairedStrikes * 14, usableMinutes: observations.length,
    bothTraded: observations.filter(r => r.bothTraded).length,
    grossPositive: observations.filter(r=>r.gross > 1e-9).length, netPositive: observations.filter(r=>r.asymptotic > 1e-9).length,
    best: sorted[0], bestGross: Math.max(...observations.map(r=>r.gross)),
    limitedToBothTraded: sorted.find(r=>r.bothTraded),
  };
  console.log(JSON.stringify(summary,null,2));
  const onTape = [];
  for (const signal of sorted.filter(r=>r.asymptotic > 1e-9)) {
    const lower = [...hourly,...updowns].find(m=>m.ticker === signal.lower);
    const higher = [...hourly,...updowns].find(m=>m.ticker === signal.higher);
    assert.ok(lower && higher);
    const lowerFee = lower.ticker.startsWith(series+"-") ? hFee : uFee;
    const higherFee = higher.ticker.startsWith(series+"-") ? hFee : uFee;
    const netAt = (n: number) => n*signal.gross-lowerFee.fee(signal.ask,n,"taker")-higherFee.fee(1-signal.bid,n,"taker");
    // Start at the no-rounding lower bound and walk integer sizes. Rounded fees make net nonmonotone.
    let count = Math.floor(20/signal.asymptotic);
    while (netAt(count)<20-1e-9) count++;
    const holdingSeconds = Math.max(Date.parse(lower.settlement_ts),Date.parse(higher.settlement_ts))/1000-signal.t;
    const annualizedAtCount = netAt(count) / (count-netAt(count)) * 365*86400/holdingSeconds;
    const a = await takerPrints(signal.lower, signal.t, "yes");
    const b = await takerPrints(signal.higher, signal.t, "no");
    const bins = [];
    for (let offset=-5; offset<5; offset++) {
      const aa = a.filter(p=>Math.floor(p.t)-signal.t===offset);
      const bb = b.filter(p=>Math.floor(p.t)-signal.t===offset);
      const sum = (xs:typeof a)=>xs.reduce((n,x)=>n+x.size,0);
      bins.push({ offset, lowYesPrints: aa.length, highNoPrints: bb.length, lowYesQty: sum(aa), highNoQty: sum(bb),
        goodLowYesQty: sum(aa.filter(x=>x.price<=signal.ask+1e-9)), goodHighNoQty: sum(bb.filter(x=>x.price<=1-signal.bid+1e-9)),
        ...optimisticPair(aa,bb,lowerFee,higherFee) });
    }
    const postA = a.filter(p=>p.t >= signal.t && p.t < signal.t+5);
    const postB = b.filter(p=>p.t >= signal.t && p.t < signal.t+5);
    const quarters = [];
    for (let ms=0; ms<5000; ms+=250) {
      const from = signal.t+ms/1000, to = from+0.25;
      const aa = postA.filter(p=>p.t >= from && p.t < to);
      const bb = postB.filter(p=>p.t >= from && p.t < to);
      quarters.push({ms, ...optimisticPair(aa,bb,lowerFee,higherFee)});
    }
    // A price burst can straddle a clock-second boundary. Check every distinct print
    // timestamp as a prospective window start. Keep the richest realized window.
    const rolling = [0.25, 1].map(duration => {
      const starts = new Set([signal.t, ...postA.map(p => p.t), ...postB.map(p => p.t)]);
      let best = { offsetMs: 0, contracts: 0, net: 0, upperBound: 0 };
      for (const first of starts) {
        const aa = postA.filter(p => p.t >= first && p.t < first + duration);
        const bb = postB.filter(p => p.t >= first && p.t < first + duration);
        const fill = optimisticPair(aa, bb, lowerFee, higherFee);
        if (fill.upperBound > best.upperBound) best = { offsetMs: Math.round((first-signal.t)*1000), ...fill };
      }
      return { duration, ...best };
    });
    const delayed = [0,1,5].map(delay => {
      const first = signal.t+delay;
      const aa = a.filter(p=>p.t >= first && p.t<first+5);
      const bb = b.filter(p=>p.t >= first && p.t<first+5);
      const yes = fixedLimit(aa,signal.ask,count,lowerFee), no = fixedLimit(bb,1-signal.bid,count,higherFee);
      return {delay, optimistic: optimisticPair(aa,bb,lowerFee,higherFee), yes, no,
        guaranteed: Math.min(yes.quantity,no.quantity)-yes.cost-no.cost};
    });
    const detail = { ...signal, isoTime: new Date(signal.t*1000).toISOString(), countFor20: count,
      floorAtCount: netAt(count), lowerStrike: lower.floor_strike, higherStrike: higher.floor_strike,
      holdSeconds: holdingSeconds, annualizedPctAtCount: annualizedAtCount*100, bins,
      bestQuarterSecond: quarters.sort((x,y)=>y.net-x.net)[0], optimisticFiveSeconds: optimisticPair(postA,postB,lowerFee,higherFee),
      fiveSecondsAtQuotedOrBetter: optimisticPair(postA.filter(p=>p.price <= signal.ask+1e-9),
        postB.filter(p=>p.price <= 1-signal.bid+1e-9),lowerFee,higherFee), delayed, rolling };
    console.log("Candle corroboration",JSON.stringify(detail,null,2));
    onTape.push(detail);
  }
  output[asset] = { summary, selections, onTape };
}
writeFileSync(join(dir,"result.json"), JSON.stringify(output,null,2));
writeFileSync(join(dir, "manifest.json"), JSON.stringify(Object.fromEntries(manifest), null, 2));
console.log("Source responses", manifest.size, "body bytes", [...manifest.values()].reduce((s,v)=>s+v,0));
