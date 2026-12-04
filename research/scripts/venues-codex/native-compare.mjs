// Offline replay of the 2026-12-04 cross-venue captures. Run from research/.
import { readFileSync } from "node:fs";
import path from "node:path";
const root = path.resolve("C:/Users/Ryanp/Projects/research-ideas-data/codex-venues");
const json = (name) => JSON.parse(readFileSync(path.join(root, name + ".json"), "utf8"));
const centsUp = (amount) => Math.ceil(amount * 100 - 1e-9) / 100;
const numbers = (values) => values.map(Number);
const round = (n) => Number(n.toFixed(8));
function topKalshi(folder, ticker) {
  const book = json(folder + "/books").orderbooks.find((b) => b.ticker === ticker).orderbook_fp;
  const [yesBid, yesBidDepth] = numbers(book.yes_dollars.at(-1));
  const [noBid, noBidDepth] = numbers(book.no_dollars.at(-1));
  return { yes: [1 - noBid, noBidDepth], no: [1 - yesBid, yesBidDepth] };
}
function fetchNativeTop(name, side, isMyriad) {
  const raw = json("native/" + name);
  if (isMyriad) {
    // Both tokens were observed separately. Each amount uses 18 decimal places on BNB.
    return numbers(raw.asks[0]).map((n) => n / 1e18);
  }
  const best = side === "yes" ? raw.asks[0] : raw.bids[0];
  return [side === "yes" ? best.price : 1 - best.price, best.size / 1e6];
}
const myMarkets = json("native/myriad-active");
const limitMarkets = json("native/limitless-active");
console.log("Outcome homepage championship volume in face-value shares", json("native/outcome-snapshot").faceVolume);
console.log("Open CLOB catalog counts", { myriad: myMarkets.pagination.total, limitless: limitMarkets.totalMarketsCount });
console.log("Highest Myriad 24h volume on first sorted page", myMarkets.data[0].title, myMarkets.data[0].volume24h);
for (const name of ["myriad-clob-all", "myriad-amm-active"]) {
  const catalog = json("native/" + name);
  if (new Set(catalog.data.map((m) => m.networkId + "/" + m.id)).size !== catalog.pagination.total) {
    throw new Error("Incomplete catalog " + name);
  }
  const currencies = new Map();
  for (const market of catalog.data) {
    const unit = market.token.symbol;
    const summary = currencies.get(unit) ?? { count: 0, nonzero24h: 0, volume24h: 0 };
    summary.count++;
    if (market.volume24h > 0) summary.nonzero24h++;
    summary.volume24h += market.volume24h;
    currencies.set(unit, summary);
  }
  console.log(name, Object.fromEntries(currencies));
}
const fed = json("native/predict-fed-sync");
const kFed = topKalshi("fed", "KXFEDDECISION-26DEC-H25");
console.log("Predict display", fed, "Kalshi 25 bp hike", kFed, "Predict totals", json("native/predict-about-snapshot"));
for (const [key, ticker, id] of [
  ["cin", "KXMLSCUP-26-CIN", 2962], ["clt", "KXMLSCUP-26-CLT", 2960],
  ["greenland", "KXGREENTERRITORY-29-27"], ["btc", "KXBTC15M-26DEC041645-45"], ["eth", "KXETH15M-26DEC041645-45"],
]) {
  const isMyriad = Boolean(id);
  const isCrypto = ["btc", "eth"].includes(key);
  const kdir = isCrypto ? "native-crypto" : "native-k";
  const kalshi = topKalshi(kdir, ticker);
  const seriesDir = isCrypto ? kdir : "discovery";
  const series = json(seriesDir + "/series-" + ticker.split("-")[0]).series;
  if (!series.fee_type.startsWith("quadratic")) throw new Error("Unexpected Kalshi fee type");
  const kmarket = json(kdir + "/markets-" + ticker).market;
  const native = isMyriad ? myMarkets.data.find((m) => m.id === id)
    : isCrypto ? json(`native/limitless-${key}-market`) : limitMarkets.data.find((m) => m.id === 36723);
  console.log("\n", key, { kalshi, kalshiVolume: kmarket.volume_fp, nativeVolume: native.volumeFormatted ?? native.volume,
    nativeVolume24h: native.volume24h, kalshiStartPrice: kmarket.floor_strike, nativeStartPrice: native.metadata?.openPrice,
    takerDelayMs: native.metadata?.takerDelayMs, nativeFeeRangeBps: isMyriad ?
      [Math.min(...native.fees.taker_fee_bps_array), Math.max(...native.fees.taker_fee_bps_array)] : undefined });
  for (const side of ["yes", "no"]) {
    const kSide = side === "yes" ? "no" : "yes";
    const [kp, ks] = kalshi[kSide];
    for (const sample of ["pre", "post"]) {
      const base = isMyriad ? `myriad-${key}-${side}` : `limitless-${key}`;
      const name = base + "-sync-" + sample;
      const [np, ns] = fetchNativeTop(name, side, isMyriad);
      const qty = Math.floor(Math.min(ks, ns)); // whole matched pairs, no fractional assumptions
      const gross = 1 - kp - np;
      // Greenland uses legacy fees paid in shares on buys. Gross already fails; avoid approximating its exact charge.
      const nf = isMyriad ? np * native.fees.taker_fee_bps_array[Math.round(np * 100) - 1] / 10000 :
        isCrypto && native.venue.feeModuleType === "COLLATERAL" ? 0.05 * np * (1 - np) : undefined;
      const kf = Number(series.fee_multiplier) * 0.07 * kp * (1 - kp);
      console.log({ nativeSide: side, sample, nativePrice: round(np), nativeDepth: round(ns), kPrice: round(kp),
        readTime: json("native/" + name + ".meta").ended, grossCents: round(100 * gross), qty,
        nativeFeeCentsPerContract: nf === undefined ? undefined : round(100 * nf),
        kFeeCentsPerContractBeforeRounding: round(100 * kf),
        nativeFee: nf === undefined ? undefined : round(nf * qty), kFeeRounded: centsUp(qty * kf),
        netDollarsIfOutcomesAgree: qty && nf !== undefined ? round(qty * (gross - nf) - centsUp(qty * kf)) : undefined });
    }
  }
}
