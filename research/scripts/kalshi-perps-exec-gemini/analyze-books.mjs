import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './http.mjs';

const TICKERS = ['KXGOLDPERP', 'KXSILVERPERP', 'KXBTCPERP', 'KXETHPERP'];

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function quantile(arr, q) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const idx = (s.length - 1) * q;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

// Compute dollar depth within bps of refPrice
// side === 'bid': levels with price >= refPrice * (1 - bps/10000)
// side === 'ask': levels with price <= refPrice * (1 + bps/10000)
function depthWithinBps(levels, refPrice, bps, side) {
  const thresh = side === 'bid' ? refPrice * (1 - bps / 10000) : refPrice * (1 + bps / 10000);
  let usd = 0;
  for (const [p, q] of levels) {
    if (side === 'bid' ? p >= thresh - 1e-12 : p <= thresh + 1e-12) {
      usd += p * q;
    }
  }
  return usd;
}

// Dollar size at which a market order's VWAP reaches targetPrice = mid * (1 +/- bps/10000)
// If even sweeping the entire book doesn't reach targetPrice, returns { usd: totalBookUsd, reached: false }.
function vwapMoveSize(levels, targetPrice, side) {
  let cumQty = 0;
  let cumUsd = 0;
  for (const [p, q] of levels) {
    // Check if adding full level q keeps VWAP better than targetPrice
    // For sell (bid side): want VWAP >= targetPrice (targetPrice < mid). Moving past means VWAP <= targetPrice.
    // For buy (ask side): want VWAP <= targetPrice (targetPrice > mid). Moving past means VWAP >= targetPrice.
    const nextQty = cumQty + q;
    const nextUsd = cumUsd + p * q;
    const nextVwap = nextUsd / nextQty;
    const breached = side === 'bid' ? nextVwap <= targetPrice : nextVwap >= targetPrice;
    if (!breached) {
      cumQty = nextQty;
      cumUsd = nextUsd;
    } else {
      // Solve (cumUsd + p * dq) / (cumQty + dq) = targetPrice
      // => cumUsd - targetPrice * cumQty = dq * (targetPrice - p)
      const denom = targetPrice - p;
      if (Math.abs(denom) < 1e-12) {
        return { usd: nextUsd, reached: true };
      }
      const dq = (cumUsd - targetPrice * cumQty) / denom;
      const dqClamped = Math.max(0, Math.min(q, dq));
      return { usd: cumUsd + p * dqClamped, reached: true };
    }
  }
  return { usd: cumUsd, reached: false };
}

// Simulate executing a market sell of targetUsd dollars across bids
function simulateMarketSell(bids, mid, targetUsd) {
  let remUsd = targetUsd;
  let filledQty = 0;
  let filledUsd = 0;
  let worstPrice = null;
  for (const [p, q] of bids) {
    const levelUsd = p * q;
    if (levelUsd >= remUsd) {
      const takeQty = remUsd / p;
      filledQty += takeQty;
      filledUsd += remUsd;
      worstPrice = p;
      remUsd = 0;
      break;
    } else {
      filledQty += q;
      filledUsd += levelUsd;
      worstPrice = p;
      remUsd -= levelUsd;
    }
  }
  const fullFill = remUsd <= 1e-6;
  const vwap = filledQty > 0 ? filledUsd / filledQty : null;
  const vwapSlipBps = vwap !== null ? ((mid - vwap) / mid) * 10000 : null;
  const worstSlipBps = worstPrice !== null ? ((mid - worstPrice) / mid) * 10000 : null;
  return { fullFill, filledUsd, vwap, worstPrice, vwapSlipBps, worstSlipBps };
}

function main() {
  const samplesDir = path.join(DATA_DIR, 'samples');
  const manifest = JSON.parse(fs.readFileSync(path.join(samplesDir, 'manifest.json'), 'utf8'));

  const perTicker = {};
  for (const t of TICKERS) {
    perTicker[t] = {
      samples: 0,
      spreadBps: [],
      bidDepth5: [],
      bidDepth10: [],
      bidDepth25: [],
      askDepth5: [],
      askDepth10: [],
      askDepth25: [],
      // Marginal move 10 bps from mid = depth within 10 bps of mid; also from best bid/ask:
      bidMove10FromBest: [],
      askMove10FromBest: [],
      // VWAP move 10 bps from mid:
      sellVwap10Usd: [],
      buyVwap10Usd: [],
      sellVwap10Reached: 0,
      buyVwap10Reached: 0,
      // Mid vs published mark / reference (signed bps & abs bps), using simultaneous markets mid AND orderbook mid
      obMidVsRefSigned: [],
      obMidVsRefAbs: [],
      obMidVsSettleMarkSigned: [],
      obMidVsSettleMarkAbs: [],
      obMidVsLiqMarkSigned: [],
      obMidVsLiqMarkAbs: [],
      mktMidVsRefSigned: [],
      mktMidVsRefAbs: [],
      mktMidVsSettleMarkSigned: [],
      mktMidVsSettleMarkAbs: [],
      mktMidVsLiqMarkSigned: [],
      mktMidVsLiqMarkAbs: [],
      // Market metadata (last seen)
      meta: null,
      // Fill simulation for $10k and $100k shorts
      short10k: [],
      short100k: [],
    };
  }

  for (const s of manifest.samples) {
    if (s.orderbooks_status !== 200 || s.markets_status !== 200) continue;
    const obData = JSON.parse(fs.readFileSync(path.join(samplesDir, s.orderbooks_file), 'utf8'));
    const mktData = JSON.parse(fs.readFileSync(path.join(samplesDir, s.markets_file), 'utf8'));

    const obMap = new Map();
    for (const entry of obData.orderbooks ?? []) {
      obMap.set(entry.ticker, entry.orderbook);
    }
    const mktMap = new Map();
    for (const m of mktData.markets ?? []) {
      mktMap.set(m.ticker, m);
    }

    for (const t of TICKERS) {
      const ob = obMap.get(t);
      const mkt = mktMap.get(t);
      if (!ob || !mkt) continue;

      const bids = (ob.bids ?? [])
        .map(([p, q]) => [Number(p), Number(q)])
        .filter(([p, q]) => p > 0 && q > 0)
        .sort((a, b) => b[0] - a[0]);
      const asks = (ob.asks ?? [])
        .map(([p, q]) => [Number(p), Number(q)])
        .filter(([p, q]) => p > 0 && q > 0)
        .sort((a, b) => a[0] - b[0]);

      if (!bids.length || !asks.length) continue;

      const bestBid = bids[0][0];
      const bestAsk = asks[0][0];
      const mid = (bestBid + bestAsk) / 2;
      const spreadBps = ((bestAsk - bestBid) / mid) * 10000;

      const rec = perTicker[t];
      rec.samples++;
      rec.meta = {
        contract_size: mkt.contract_size,
        underlying_multiplier: mkt.underlying_multiplier,
        underlying_ticker: mkt.underlying_ticker,
        tick_size: mkt.tick_size,
        minimum_quantity: mkt.minimum_quantity,
        fractional_trading_enabled: mkt.fractional_trading_enabled,
        funding_deadband: mkt.funding_deadband,
        funding_cap: mkt.funding_cap,
        open_interest_notional_value_dollars: mkt.open_interest_notional_value_dollars,
        volume_24h_notional_value_dollars: mkt.volume_24h_notional_value_dollars,
        short_leverage_estimates: mkt.short_leverage_estimates,
        long_leverage_estimates: mkt.long_leverage_estimates,
      };

      rec.spreadBps.push(spreadBps);
      rec.bidDepth5.push(depthWithinBps(bids, mid, 5, 'bid'));
      rec.bidDepth10.push(depthWithinBps(bids, mid, 10, 'bid'));
      rec.bidDepth25.push(depthWithinBps(bids, mid, 25, 'bid'));
      rec.askDepth5.push(depthWithinBps(asks, mid, 5, 'ask'));
      rec.askDepth10.push(depthWithinBps(asks, mid, 10, 'ask'));
      rec.askDepth25.push(depthWithinBps(asks, mid, 25, 'ask'));

      rec.bidMove10FromBest.push(depthWithinBps(bids, bestBid, 10, 'bid'));
      rec.askMove10FromBest.push(depthWithinBps(asks, bestAsk, 10, 'ask'));

      const sellV = vwapMoveSize(bids, mid * (1 - 10 / 10000), 'bid');
      const buyV = vwapMoveSize(asks, mid * (1 + 10 / 10000), 'ask');
      rec.sellVwap10Usd.push(sellV.usd);
      rec.buyVwap10Usd.push(buyV.usd);
      if (sellV.reached) rec.sellVwap10Reached++;
      if (buyV.reached) rec.buyVwap10Reached++;

      const refP = Number(mkt.reference_price?.price);
      const settleP = Number(mkt.settlement_mark_price?.price);
      const liqP = Number(mkt.liquidation_mark_price?.price);
      const mktBid = Number(mkt.bid);
      const mktAsk = Number(mkt.ask);
      const mktMid = mktBid > 0 && mktAsk > 0 ? (mktBid + mktAsk) / 2 : null;

      if (refP > 0) {
        const dOb = ((mid - refP) / refP) * 10000;
        rec.obMidVsRefSigned.push(dOb);
        rec.obMidVsRefAbs.push(Math.abs(dOb));
        if (mktMid !== null) {
          const dM = ((mktMid - refP) / refP) * 10000;
          rec.mktMidVsRefSigned.push(dM);
          rec.mktMidVsRefAbs.push(Math.abs(dM));
        }
      }
      if (settleP > 0) {
        const dOb = ((mid - settleP) / settleP) * 10000;
        rec.obMidVsSettleMarkSigned.push(dOb);
        rec.obMidVsSettleMarkAbs.push(Math.abs(dOb));
        if (mktMid !== null) {
          const dM = ((mktMid - settleP) / settleP) * 10000;
          rec.mktMidVsSettleMarkSigned.push(dM);
          rec.mktMidVsSettleMarkAbs.push(Math.abs(dM));
        }
      }
      if (liqP > 0) {
        const dOb = ((mid - liqP) / liqP) * 10000;
        rec.obMidVsLiqMarkSigned.push(dOb);
        rec.obMidVsLiqMarkAbs.push(Math.abs(dOb));
        if (mktMid !== null) {
          const dM = ((mktMid - liqP) / liqP) * 10000;
          rec.mktMidVsLiqMarkSigned.push(dM);
          rec.mktMidVsLiqMarkAbs.push(Math.abs(dM));
        }
      }

      rec.short10k.push(simulateMarketSell(bids, mid, 10_000));
      rec.short100k.push(simulateMarketSell(bids, mid, 100_000));
    }
  }

  // Trades analysis (if completed)
  const tradesSummary = {};
  for (const t of TICKERS) {
    const pages = manifest.trades_pages?.[t] ?? [];
    const seen = new Map();
    for (const p of pages) {
      if (p.status !== 200) continue;
      const raw = JSON.parse(fs.readFileSync(path.join(samplesDir, p.file), 'utf8'));
      for (const tr of raw.trades ?? []) {
        const tsMs = Date.parse(tr.created_time);
        if (manifest.start_ts && tsMs < manifest.start_ts * 1000) continue;
        if (manifest.end_ts && tsMs >= manifest.end_ts * 1000) continue;
        seen.set(tr.trade_id, tr);
      }
    }
    const trades = [...seen.values()];
    const sizesUsd = trades.map((tr) => Number(tr.price) * Number(tr.count));
    const totalUsd = sizesUsd.reduce((a, b) => a + b, 0);
    const blockCount = trades.filter((tr) => tr.is_block_trade).length;
    const takerBids = trades.filter((tr) => tr.taker_side === 'bid').length;
    const takerAsks = trades.filter((tr) => tr.taker_side === 'ask').length;
    tradesSummary[t] = {
      count: trades.length,
      block_count: blockCount,
      taker_buy_count: takerBids,
      taker_sell_count: takerAsks,
      dollar_volume: totalUsd,
      median_trade_usd: median(sizesUsd),
      p25_trade_usd: quantile(sizesUsd, 0.25),
      p75_trade_usd: quantile(sizesUsd, 0.75),
      max_trade_usd: sizesUsd.length ? Math.max(...sizesUsd) : null,
    };
  }

  // Candles cross-check
  const candlesSummary = {};
  for (const t of TICKERS) {
    const cInfo = manifest.candles?.[t];
    if (!cInfo || cInfo.status !== 200) continue;
    const raw = JSON.parse(fs.readFileSync(path.join(samplesDir, cInfo.file), 'utf8'));
    const cs = raw.candlesticks ?? [];
    const volUsd = cs.reduce((a, c) => a + Number(c.volume_notional_value_dollars ?? 0), 0);
    candlesSummary[t] = {
      bar_count: cs.length,
      candle_dollar_volume: volUsd,
    };
  }

  // Assemble summary
  const summary = {
    window_start_utc: manifest.start_utc,
    window_end_utc: manifest.end_utc,
    start_ts: manifest.start_ts,
    end_ts: manifest.end_ts,
    total_samples_recorded: manifest.samples.length,
    markets: {},
  };

  for (const t of TICKERS) {
    const r = perTicker[t];
    const s10 = r.short10k;
    const s100 = r.short100k;
    summary.markets[t] = {
      samples: r.samples,
      meta: r.meta,
      spread_bps: {
        median: median(r.spreadBps),
        p25: quantile(r.spreadBps, 0.25),
        p75: quantile(r.spreadBps, 0.75),
        min: r.spreadBps.length ? Math.min(...r.spreadBps) : null,
        max: r.spreadBps.length ? Math.max(...r.spreadBps) : null,
      },
      depth_within_bps_median_usd: {
        bid_5bps: median(r.bidDepth5),
        ask_5bps: median(r.askDepth5),
        bid_10bps: median(r.bidDepth10),
        ask_10bps: median(r.askDepth10),
        bid_25bps: median(r.bidDepth25),
        ask_25bps: median(r.askDepth25),
      },
      depth_within_10bps_range_usd: {
        bid_min: r.bidDepth10.length ? Math.min(...r.bidDepth10) : null,
        bid_p25: quantile(r.bidDepth10, 0.25),
        bid_p75: quantile(r.bidDepth10, 0.75),
        bid_max: r.bidDepth10.length ? Math.max(...r.bidDepth10) : null,
      },
      market_order_move_10bps_median_usd: {
        // Marginal fill crosses mid +/- 10 bps (= depth within 10 bps of mid)
        sell_marginal_from_mid: median(r.bidDepth10),
        buy_marginal_from_mid: median(r.askDepth10),
        // Marginal fill crosses best_bid/best_ask +/- 10 bps
        sell_marginal_from_best: median(r.bidMove10FromBest),
        buy_marginal_from_best: median(r.askMove10FromBest),
        // VWAP reaches mid +/- 10 bps
        sell_vwap_from_mid: median(r.sellVwap10Usd),
        sell_vwap_reached_samples: r.sellVwap10Reached,
        buy_vwap_from_mid: median(r.buyVwap10Usd),
        buy_vwap_reached_samples: r.buyVwap10Reached,
      },
      mid_vs_published_bps: {
        // Using simultaneous bid/ask from GET /margin/markets (same snapshot as reference/marks)
        mkt_mid_vs_ref_signed_median: median(r.mktMidVsRefSigned),
        mkt_mid_vs_ref_abs_median: median(r.mktMidVsRefAbs),
        mkt_mid_vs_settle_mark_signed_median: median(r.mktMidVsSettleMarkSigned),
        mkt_mid_vs_settle_mark_abs_median: median(r.mktMidVsSettleMarkAbs),
        mkt_mid_vs_liq_mark_signed_median: median(r.mktMidVsLiqMarkSigned),
        mkt_mid_vs_liq_mark_abs_median: median(r.mktMidVsLiqMarkAbs),
        // Using orderbook mid (fetched ~1.35s before markets)
        ob_mid_vs_ref_signed_median: median(r.obMidVsRefSigned),
        ob_mid_vs_ref_abs_median: median(r.obMidVsRefAbs),
        ob_mid_vs_settle_mark_signed_median: median(r.obMidVsSettleMarkSigned),
        ob_mid_vs_settle_mark_abs_median: median(r.obMidVsSettleMarkAbs),
        ob_mid_vs_liq_mark_signed_median: median(r.obMidVsLiqMarkSigned),
        ob_mid_vs_liq_mark_abs_median: median(r.obMidVsLiqMarkAbs),
      },
      short_fill_simulation: {
        usd_10k: {
          full_fill_samples: s10.filter((x) => x.fullFill).length,
          worst_within_10bps_samples: s10.filter((x) => x.fullFill && x.worstSlipBps <= 10).length,
          vwap_within_10bps_samples: s10.filter((x) => x.fullFill && x.vwapSlipBps <= 10).length,
          median_worst_slip_bps: median(s10.filter((x) => x.fullFill).map((x) => x.worstSlipBps)),
          median_vwap_slip_bps: median(s10.filter((x) => x.fullFill).map((x) => x.vwapSlipBps)),
          max_worst_slip_bps: s10.filter((x) => x.fullFill).length ? Math.max(...s10.filter((x) => x.fullFill).map((x) => x.worstSlipBps)) : null,
        },
        usd_100k: {
          full_fill_samples: s100.filter((x) => x.fullFill).length,
          worst_within_10bps_samples: s100.filter((x) => x.fullFill && x.worstSlipBps <= 10).length,
          vwap_within_10bps_samples: s100.filter((x) => x.fullFill && x.vwapSlipBps <= 10).length,
          median_worst_slip_bps: median(s100.filter((x) => x.fullFill).map((x) => x.worstSlipBps)),
          median_vwap_slip_bps: median(s100.filter((x) => x.fullFill).map((x) => x.vwapSlipBps)),
          max_worst_slip_bps: s100.filter((x) => x.fullFill).length ? Math.max(...s100.filter((x) => x.fullFill).map((x) => x.worstSlipBps)) : null,
          max_vwap_slip_bps: s100.filter((x) => x.fullFill).length ? Math.max(...s100.filter((x) => x.fullFill).map((x) => x.vwapSlipBps)) : null,
        },
      },
      trades: tradesSummary[t],
      candles: candlesSummary[t] ?? null,
    };
  }

  fs.writeFileSync(path.join(DATA_DIR, 'analysis-summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
