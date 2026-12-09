import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe3_crypto_onchain", "started");
  const results: Record<string, unknown> = {};

  // 1. Coinbase Advanced Trade public API: CDE US perpetual-style futures & spot
  const cbFutures = await politeFetch(
    "https://api.coinbase.com/api/v3/brokerage/market/products?product_type=FUTURE&limit=250"
  );
  const cbSpotBtc = await politeFetch(
    "https://api.coinbase.com/api/v3/brokerage/market/products/BTC-USD"
  );
  const cbSpotEth = await politeFetch(
    "https://api.coinbase.com/api/v3/brokerage/market/products/ETH-USD"
  );
  const cbSpotSol = await politeFetch(
    "https://api.coinbase.com/api/v3/brokerage/market/products/SOL-USD"
  );

  let cdePerpStyle: any[] = [];
  let cdeDated: any[] = [];
  if (cbFutures.ok && cbFutures.json && Array.isArray((cbFutures.json as any).products)) {
    const prods = (cbFutures.json as any).products;
    for (const p of prods) {
      const f = p.future_product_details ?? {};
      const item = {
        product_id: p.product_id,
        price: p.price,
        volume_24h: p.volume_24h,
        contract_expiry_type: f.contract_expiry_type,
        contract_expiry: f.contract_expiry,
        contract_size: f.contract_size,
        contract_root_unit: f.contract_root_unit,
        funding_rate: f.perpetual_details?.funding_rate ?? null,
        funding_time: f.perpetual_details?.funding_time ?? null,
        open_interest: f.perpetual_details?.open_interest ?? f.open_interest ?? null,
        venue: f.venue,
        display_name: p.display_name,
      };
      if (f.perpetual_details || /PERP|BIP|EIP|SLP|XLP/i.test(p.product_id) || f.contract_expiry_type === "PERPETUAL") {
        cdePerpStyle.push(item);
      } else {
        cdeDated.push(item);
      }
    }
  }

  // Fetch L2 book for top BTC/ETH CDE perp-style contracts if found
  const cbBooks: Record<string, unknown> = {};
  const topCdeIds = cdePerpStyle
    .filter((x) => /BTC|ETH|BIP|EIP|SOL/i.test(`${x.product_id} ${x.contract_root_unit} ${x.display_name}`))
    .slice(0, 4);
  for (const c of topCdeIds) {
    const b = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/product_book?product_id=${encodeURIComponent(c.product_id)}&limit=5`
    );
    cbBooks[c.product_id] = {
      status: b.status,
      ts: b.timestampUtc,
      book: b.json,
    };
  }
  const cbSpotBtcBook = await politeFetch(
    "https://api.coinbase.com/api/v3/brokerage/market/product_book?product_id=BTC-USD&limit=5"
  );
  const cbSpotEthBook = await politeFetch(
    "https://api.coinbase.com/api/v3/brokerage/market/product_book?product_id=ETH-USD&limit=5"
  );

  results.coinbase_cde = {
    futures_status: cbFutures.status,
    futures_ts: cbFutures.timestampUtc,
    total_futures: Array.isArray((cbFutures.json as any)?.products) ? (cbFutures.json as any).products.length : 0,
    perp_style_count: cdePerpStyle.length,
    perp_style_products: cdePerpStyle.slice(0, 30),
    dated_sample: cdeDated.filter((x) => /BTC|ETH|BIT|ET/i.test(`${x.product_id} ${x.contract_root_unit}`)).slice(0, 12),
    spot_btc: { status: cbSpotBtc.status, ts: cbSpotBtc.timestampUtc, price: (cbSpotBtc.json as any)?.price, book: cbSpotBtcBook.json },
    spot_eth: { status: cbSpotEth.status, ts: cbSpotEth.timestampUtc, price: (cbSpotEth.json as any)?.price, book: cbSpotEthBook.json },
    spot_sol: { status: cbSpotSol.status, ts: cbSpotSol.timestampUtc, price: (cbSpotSol.json as any)?.price },
    cde_books: cbBooks,
  };
  console.log(`Coinbase CDE: total=${(results.coinbase_cde as any).total_futures}, perp_style=${cdePerpStyle.length}, BTC spot=${(cbSpotBtc.json as any)?.price}`);

  // 2. Bitnomial US CFTC Perpetuals
  const bnSpecs = await politeFetch("https://bitnomial.com/exchange/api/v1/prod/product/specs/?active=true");
  const bnFunding = await politeFetch("https://bitnomial.com/exchange/api/v1/funding-rates/");
  const bnStats = await politeFetch("https://bitnomial.com/exchange/api/web/market/stats/trailing/all-products");
  results.bitnomial = {
    specs_status: bnSpecs.status,
    specs_ts: bnSpecs.timestampUtc,
    funding_status: bnFunding.status,
    funding_ts: bnFunding.timestampUtc,
    funding_preview: bnFunding.json ? JSON.stringify(bnFunding.json).slice(0, 1500) : bnFunding.text.slice(0, 800),
    stats_status: bnStats.status,
    stats_ts: bnStats.timestampUtc,
    stats_preview: bnStats.json ? JSON.stringify(bnStats.json).slice(0, 1500) : bnStats.text.slice(0, 800),
  };
  console.log(`Bitnomial: specs=${bnSpecs.status}, funding=${bnFunding.status}, stats=${bnStats.status}`);

  // 3. Delayed CME BTC/ETH futures via Yahoo Finance public chart API
  const yfBtc = await politeFetch("https://query1.finance.yahoo.com/v8/finance/chart/BTC=F?interval=5m&range=1d");
  const yfEth = await politeFetch("https://query1.finance.yahoo.com/v8/finance/chart/ETH=F?interval=5m&range=1d");
  results.cme_yahoo = {
    btc: {
      status: yfBtc.status,
      ts: yfBtc.timestampUtc,
      meta: (yfBtc.json as any)?.chart?.result?.[0]?.meta ?? null,
    },
    eth: {
      status: yfEth.status,
      ts: yfEth.timestampUtc,
      meta: (yfEth.json as any)?.chart?.result?.[0]?.meta ?? null,
    },
  };
  console.log(`CME via Yahoo: BTC=F=${(results.cme_yahoo as any).btc.meta?.regularMarketPrice}, ETH=F=${(results.cme_yahoo as any).eth.meta?.regularMarketPrice}`);

  // 4. Hyperliquid public API (CLOSED to US persons; public data only)
  const hlMeta = await politeFetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  });
  const hlPredFund = await politeFetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "predictedFundings" }),
  });
  const hlBookBtc = await politeFetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "l2Book", coin: "BTC" }),
  });
  const hlOutcomeMeta = await politeFetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "outcomeMeta" }),
  });

  let hlTopCoins: any[] = [];
  if (hlMeta.ok && Array.isArray(hlMeta.json) && hlMeta.json.length === 2) {
    const [meta, ctxs] = hlMeta.json as [any, any[]];
    const universe = meta.universe ?? [];
    for (let i = 0; i < universe.length; i++) {
      const u = universe[i];
      const c = ctxs[i];
      if (["BTC", "ETH", "SOL", "XRP", "HYPE"].includes(u.name)) {
        hlTopCoins.push({ coin: u.name, ...c });
      }
    }
  }
  results.hyperliquid = {
    meta_status: hlMeta.status,
    meta_ts: hlMeta.timestampUtc,
    total_perps: Array.isArray(hlMeta.json) ? (hlMeta.json as any)[0]?.universe?.length : null,
    top_coins: hlTopCoins,
    btc_book_status: hlBookBtc.status,
    btc_book_ts: hlBookBtc.timestampUtc,
    btc_bbo: (hlBookBtc.json as any)?.levels
      ? { bid: (hlBookBtc.json as any).levels[0]?.[0], ask: (hlBookBtc.json as any).levels[1]?.[0] }
      : null,
    predicted_fundings_status: hlPredFund.status,
    predicted_fundings_sample: Array.isArray(hlPredFund.json)
      ? (hlPredFund.json as any[]).filter((x) => ["BTC", "ETH", "SOL"].includes(x[0]))
      : null,
    outcome_meta_status: hlOutcomeMeta.status,
    outcome_meta_preview: hlOutcomeMeta.text.slice(0, 1200),
  };
  console.log(`Hyperliquid: meta=${hlMeta.status}, coins=${hlTopCoins.length}, outcomeMeta=${hlOutcomeMeta.status}`);

  // 5. dYdX v4 public Indexer (CLOSED to US persons; public data only)
  const dydxMkts = await politeFetch("https://indexer.dydx.trade/v4/perpetualMarkets");
  const dydxBtcBook = await politeFetch("https://indexer.dydx.trade/v4/orderbooks/perpetualMarket/BTC-USD");
  const dydxTop: Record<string, unknown> = {};
  if (dydxMkts.ok && (dydxMkts.json as any)?.markets) {
    for (const k of ["BTC-USD", "ETH-USD", "SOL-USD"]) {
      const m = (dydxMkts.json as any).markets[k];
      if (m) {
        dydxTop[k] = {
          oraclePrice: m.oraclePrice,
          nextFundingRate: m.nextFundingRate,
          openInterest: m.openInterest,
          volume24H: m.volume24H,
          trades24H: m.trades24H,
        };
      }
    }
  }
  results.dydx = {
    markets_status: dydxMkts.status,
    markets_ts: dydxMkts.timestampUtc,
    total_markets: (dydxMkts.json as any)?.markets ? Object.keys((dydxMkts.json as any).markets).length : null,
    top_markets: dydxTop,
    btc_book_status: dydxBtcBook.status,
    btc_bbo: dydxBtcBook.json
      ? {
          bid: (dydxBtcBook.json as any).bids?.[0],
          ask: (dydxBtcBook.json as any).asks?.[0],
        }
      : null,
  };
  console.log(`dYdX: markets=${dydxMkts.status}, btc_book=${dydxBtcBook.status}`);

  // 6. On-chain event books: Outcome.xyz, Limitless, Myriad, Drift, Predict.fun, Opinion
  const outcomeHome = await politeFetch("https://outcome.xyz/");
  const limitlessActive = await politeFetch("https://api.limitless.exchange/markets/active?limit=25");
  const myriadMkts = await politeFetch("https://api-v2.myriadprotocol.com/markets?limit=25");
  const driftContracts = await politeFetch("https://data.api.drift.trade/contracts");
  const predictFunAbout = await politeFetch("https://predict.fun/about");
  const predictFunApi = await politeFetch("https://api.predict.fun/v1/markets");
  const opinionApi = await politeFetch("https://openapi.opinion.trade/openapi/market");

  results.onchain_events = {
    outcome_xyz: { status: outcomeHome.status, ts: outcomeHome.timestampUtc, bytes: outcomeHome.text.length, preview: outcomeHome.text.slice(0, 600).replace(/\s+/g, " ") },
    limitless: {
      status: limitlessActive.status,
      ts: limitlessActive.timestampUtc,
      count: Array.isArray((limitlessActive.json as any)?.data) ? (limitlessActive.json as any).data.length : null,
      sample: Array.isArray((limitlessActive.json as any)?.data)
        ? (limitlessActive.json as any).data.slice(0, 5).map((m: any) => ({
            slug: m.slug,
            title: m.title,
            prices: m.prices,
            volumeFormatted: m.volumeFormatted,
            tradeType: m.tradeType,
          }))
        : limitlessActive.text.slice(0, 500),
    },
    myriad: {
      status: myriadMkts.status,
      ts: myriadMkts.timestampUtc,
      preview: myriadMkts.text.slice(0, 800),
    },
    drift: {
      status: driftContracts.status,
      ts: driftContracts.timestampUtc,
      total: Array.isArray((driftContracts.json as any)?.contracts) ? (driftContracts.json as any).contracts.length : null,
      bet_markets: Array.isArray((driftContracts.json as any)?.contracts)
        ? (driftContracts.json as any).contracts.filter((c: any) => /BET|WIN|ELECT|FED|PREC|PRES/i.test(c.ticker_id ?? "")).slice(0, 10)
        : null,
      sample: Array.isArray((driftContracts.json as any)?.contracts)
        ? (driftContracts.json as any).contracts.slice(0, 3)
        : driftContracts.text.slice(0, 500),
    },
    predict_fun: {
      about_status: predictFunAbout.status,
      api_status: predictFunApi.status,
      api_preview: predictFunApi.text.slice(0, 400),
    },
    opinion: {
      api_status: opinionApi.status,
      api_preview: opinionApi.text.slice(0, 400),
    },
  };
  console.log(
    `Onchain: outcome=${outcomeHome.status}, limitless=${limitlessActive.status}, myriad=${myriadMkts.status}, drift=${driftContracts.status}, predict.fun=${predictFunApi.status}, opinion=${opinionApi.status}`
  );

  saveJson("probe3-crypto-onchain.json", results);
  logProgress("probe3_crypto_onchain", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe3_crypto_onchain", `error_${e.message}`);
  process.exit(1);
});
