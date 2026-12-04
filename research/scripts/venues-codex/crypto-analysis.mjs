// Offline replay. Dollar values assume prefunded USDC at parity with USD.
import path from "node:path";
import { readFile } from "node:fs/promises";
import jstat from "jstat";
import { root } from "./capture.mjs";
import { kalshiFeeModel } from "../../src/venues/fees.ts";

const read = async (dir, name) => JSON.parse(await readFile(path.join(root, dir, name + ".json"), "utf8"));
const metadata = (await read("discovery", "series-KXBTCD")).series;
const fee = kalshiFeeModel({ feeType: metadata.fee_type, feeMultiplier: metadata.fee_multiplier });
const inst = (await read("discovery", "instrument")).result;
const discountRate = (await read("discovery", "sofr")).refRates[0].percentRate / 100;
const year = 365 * 86400000;
const expiry = key => {
  const month = key.includes("JAN") ? "01" : "12";
  return Date.parse("20" + key.slice(-2) + "-" + month + "-" + key.split(/[A-Z]/)[0].padStart(2, "0") + "T08:00:00Z");
};
const mid = c => (c.bid_price + c.ask_price) / 2;
const optionFee = (premium, index) => Math.min(inst.taker_commission * index, 0.125 * premium);
const brokerFee = (premium, index) => Math.min(0.001 * index, 0.05 * premium);
const linear = (a, b, w) => a + (b - a) * w;
function top(b) {
  const yes = b.orderbook_fp.yes_dollars?.at(-1)?.map(Number);
  const no = b.orderbook_fp.no_dollars?.at(-1)?.map(Number);
  if (!yes || !no) return;
  return { bid: yes[0], ask: 1 - no[0], bidQty: yes[1], askQty: no[1] };
}
function strip(chain, expiryCode, cp) {
  return chain.filter(c => c.instrument_name.startsWith("BTC_USDC-" + expiryCode + "-") &&
    c.instrument_name.endsWith("-" + cp) && c.bid_price > 0 && c.ask_price >= c.bid_price)
    .map(c => ({ ...c, strike: Number(c.instrument_name.split("-")[2]) })).sort((a, b) => a.strike - b.strike);
}
function slope(a, b) { return (mid(b) - mid(a)) / (b.strike - a.strike); }
function putDigital(chain, expiryCode, k, now) {
  const puts = strip(chain, expiryCode, "P");
  const i = puts.findIndex(p => p.strike === k);
  if (i <= 0 || i + 1 === puts.length) throw new Error("Incomplete put neighborhood");
  const [a, b, c] = puts.slice(i - 1, i + 2);
  const t = (expiry(expiryCode) - now) / year;
  // Derivative at b of the local quadratic through three unequal-spaced strikes.
  const local = linear(slope(a, b), slope(b, c), (b.strike - a.strike) / (c.strike - a.strike));
  return { strikes: [a.strike, b.strike, c.strike], digital: Math.exp(discountRate * t) * local,
    variance: t * (b.mark_iv / 100) ** 2, forward: b.underlying_price, spot: b.estimated_delivery_price };
}
function printBarrier(chain, kal, now) {
  const target = Date.parse("2027-01-01T05:00:00Z");
  const t = (target - now) / year;
  const w = (target - expiry("25DEC26")) / (expiry("29JAN27") - expiry("25DEC26"));
  for (const k of [40000, 45000]) {
    const a = putDigital(chain, "25DEC26", k, now), b = putDigital(chain, "29JAN27", k, now);
    const p = linear(a.digital, b.digital, w);
    const v = linear(a.variance, b.variance, w);
    const s = a.spot, h = Math.log(s / k);
    const logDrift = linear(Math.log(a.forward / s), Math.log(b.forward / s), w) - v / 2;
    const cdf = x => jstat.jStat.normal.cdf(x, 0, 1);
    const hit = cdf((-h - logDrift) / Math.sqrt(v)) + Math.exp(-2 * logDrift * h / v) * cdf((-h + logDrift) / Math.sqrt(v));
    const bbo = top(kal.find(b => b.ticker === "KXBTCMINY-27JAN01-" + k + ".00"));
    console.log("Barrier", k, { ...bbo, strikes: [a.strikes, b.strikes], endDigitals: [a.digital, b.digital],
      spot: s, varianceWeight: w, volatility: Math.sqrt(v / t), terminal: p, doubled: Math.min(1, 2 * p), lognormal: hit });
  }
}
function screen(chain, kal, now, exp, event) {
  const calls = strip(chain, exp, "C");
  const t = (expiry(exp) - now) / year;
  const df = Math.exp(-discountRate * t);
  const rows = [];
  for (const b of kal.filter(b => b.ticker.startsWith(event + "-T"))) {
    const book = top(b);
    if (!book) continue;
    const k = Math.round(Number(b.ticker.split("-T")[1]));
    const i = calls.findIndex(c => c.strike === k);
    if (i < 1 || i >= calls.length - 1) continue;
    const [l, m, h] = calls.slice(i - 1, i + 2);
    const wl = k - l.strike, wh = h.strike - k;
    const notional = m.estimated_delivery_price;
    const sellAbove = (m.bid_price - h.ask_price - optionFee(m.bid_price, notional) - optionFee(h.ask_price, notional)) / wh
      - book.ask - fee.fee(book.ask, wh, "taker") / wh;
    const buyBelow = book.bid - (l.ask_price - m.bid_price + optionFee(l.ask_price, notional) + optionFee(m.bid_price, notional)) / wl
      - fee.fee(1 - book.bid, wl, "taker") / wl;
    // Midpoint of local risk-neutral curve, using the derivative at the central strike.
    const riskNeutral = -linear(slope(l, m), slope(m, h), wl / (wl + wh)) / df;
    rows.push({ k, riskNeutral, sellAbove, buyBelow, bid: book.bid, ask: book.ask });
  }
  if (!rows.length) throw new Error("No matched strikes");
  return { rows, best: rows.toSorted((a, b) => Math.max(b.buyBelow, b.sellAbove) - Math.max(a.buyBelow, a.sellAbove))[0] };
}
async function depth(label, kal) {
  const kBook = top(kal.find(b => b.ticker === "KXBTCD-26DEC0517-T50499.99"));
  const contracts = 500;
  for (const exp of ["5DEC26", "6DEC26"]) {
    const books = [];
    for (const k of [50000, 50500, 51000]) books.push((await read(label, "BTC_USDC-" + exp + "-" + k + "-C")).result);
    const [l, m, h] = books;
    for (const buyLower of [true, false]) {
      const bought = buyLower ? l : h, sold = m;
      const [pay, sizeBought] = bought.asks[0], [receive, sizeSold] = sold.bids[0];
      const kPx = buyLower ? 1 - kBook.bid : kBook.ask;
      const kSize = buyLower ? kBook.bidQty : kBook.askQty;
      const venueFee = optionFee(pay, bought.index_price) + optionFee(receive, sold.index_price);
      const fcm = brokerFee(pay, bought.index_price) + brokerFee(receive, sold.index_price);
      const kFee = fee.fee(kPx, contracts, "taker"), nfa = 2 * 0.02;
      const conditionalNet = (buyLower ? contracts : 0) - (pay - receive + kPx * contracts + kFee + venueFee);
      const topFace = Math.floor(Math.min(sizeBought, sizeSold, kSize / contracts) / inst.min_trade_amount + 1e-8) * inst.min_trade_amount * contracts;
      console.log("One BTC unit economics", exp, buyLower ? "buy lower spread + NO" : "sell upper spread + YES", {
        buy: [pay, sizeBought], sell: [receive, sizeSold], kPx, kSize, kFee, venueFee, fcm, nfa,
        spot: [bought.index_price, sold.index_price], conditionalNet, usEcpNet: conditionalNet - fcm - nfa,
        adverseNet: conditionalNet - contracts - fcm - nfa,
        topFace, oneBtcShown: topFace >= contracts,
      });
    }
  }
}
for (const label of process.argv.slice(2)) {
  const chain = (await read(label, "chain")).result;
  const kal = (await read(label, "kalshi")).orderbooks;
  const cm = await read(label, "chain.meta"), km = await read(label, "kalshi.meta");
  const now = Date.parse(cm.received);
  console.log("Sample", label, km.received, cm.received);
  const btc = chain.filter(c => c.instrument_name.startsWith("BTC_USDC-"));
  console.log("BTC linear chain", btc.length, "24h volume BTC", btc.reduce((s, c) => s + c.volume, 0));
  for (const [exp, event] of [["5DEC26", "KXBTCD-26DEC0517"], ["6DEC26", "KXBTCD-26DEC0517"], ["11DEC26", "KXBTCD-26DEC1117"]]) {
    const { rows, best } = screen(chain, kal, now, exp, event);
    console.log("Option screen", exp, { strikes: rows.length, positive: rows.filter(r => Math.max(r.buyBelow, r.sellAbove) > 0).length, best,
      focus: rows.find(r => r.k === 50500 || (exp === "11DEC26" && r.k === 50000)) });
  }
  printBarrier(chain, kal, now);
  if (label === "crypto-1") await depth(label, kal);
}
// IBKR's published low-volume BFF commission and fee-recovery schedule, two legs.
const bffFee = 2 * (0.25 + 0.35 + 0.01);
console.log("BFF per spread and per $500-wide x 0.02 BTC face", bffFee, bffFee / (500 * 0.02));
