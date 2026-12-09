import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_deep_crypto", "started");
  const results: Record<string, unknown> = {};

  // 1. Coinbase CDE individual product details + synchronized L2 books vs Spot & Hyperliquid
  const cbPairs: Array<{ cde: string; spot: string; hl: string; name: string }> = [
    { cde: "BIP-20DEC30-CDE", spot: "BTC-USD", hl: "BTC", name: "BTC Perp-Style" },
    { cde: "ETP-20DEC30-CDE", spot: "ETH-USD", hl: "ETH", name: "ETH Perp-Style" },
    { cde: "SLP-20DEC30-CDE", spot: "SOL-USD", hl: "SOL", name: "SOL Perp-Style" },
    { cde: "HYP-20DEC30-CDE", spot: "HYPE-USD", hl: "HYPE", name: "HYPE Perp-Style" },
    { cde: "ZEC-20DEC30-CDE", spot: "ZEC-USD", hl: "ZEC", name: "ZEC Perp-Style" },
    { cde: "BIT-24DEC26-CDE", spot: "BTC-USD", hl: "BTC", name: "BTC Dec24 Dated" },
    { cde: "ET-24DEC26-CDE", spot: "ETH-USD", hl: "ETH", name: "ETH Dec24 Dated" },
  ];

  // Fetch Hyperliquid metaAndAssetCtxs once
  const hlMeta = await politeFetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  });
  const hlCtxMap = new Map<string, any>();
  if (hlMeta.ok && Array.isArray(hlMeta.json) && hlMeta.json.length === 2) {
    const [meta, ctxs] = hlMeta.json as [any, any[]];
    for (let i = 0; i < (meta.universe ?? []).length; i++) {
      hlCtxMap.set(meta.universe[i].name, ctxs[i]);
    }
  }

  const cbComparisons: any[] = [];
  for (const p of cbPairs) {
    const cdeDetail = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/products/${encodeURIComponent(p.cde)}`
    );
    const cdeBook = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/product_book?product_id=${encodeURIComponent(p.cde)}&limit=5`
    );
    const spotBook = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/product_book?product_id=${encodeURIComponent(p.spot)}&limit=5`
    );
    const hlBook = await politeFetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "l2Book", coin: p.hl }),
    });

    const cdeB = (cdeBook.json as any)?.pricebook;
    const spotB = (spotBook.json as any)?.pricebook;
    const hlL = (hlBook.json as any)?.levels;

    const cdeBid = cdeB?.bids?.[0] ? Number(cdeB.bids[0].price) : null;
    const cdeAsk = cdeB?.asks?.[0] ? Number(cdeB.asks[0].price) : null;
    const spotBid = spotB?.bids?.[0] ? Number(spotB.bids[0].price) : null;
    const spotAsk = spotB?.asks?.[0] ? Number(spotB.asks[0].price) : null;
    const hlBid = hlL?.[0]?.[0] ? Number(hlL[0][0].px) : null;
    const hlAsk = hlL?.[1]?.[0] ? Number(hlL[1][0].px) : null;

    const cdeMid = cdeBid && cdeAsk ? (cdeBid + cdeAsk) / 2 : null;
    const spotMid = spotBid && spotAsk ? (spotBid + spotAsk) / 2 : null;
    const hlMid = hlBid && hlAsk ? (hlBid + hlAsk) / 2 : null;

    const basisVsSpotBps = cdeMid && spotMid ? ((cdeMid - spotMid) / spotMid) * 10000 : null;
    const basisVsHlBps = cdeMid && hlMid ? ((cdeMid - hlMid) / hlMid) * 10000 : null;

    cbComparisons.push({
      name: p.name,
      cde_id: p.cde,
      ts_cde_book: cdeBook.timestampUtc,
      ts_spot_book: spotBook.timestampUtc,
      ts_hl_book: hlBook.timestampUtc,
      cde_detail: cdeDetail.ok
        ? {
            price: (cdeDetail.json as any)?.price,
            volume_24h: (cdeDetail.json as any)?.volume_24h,
            future_product_details: (cdeDetail.json as any)?.future_product_details,
          }
        : { status: cdeDetail.status },
      cde_bbo: { bid: cdeBid, bidSz: cdeB?.bids?.[0]?.size, ask: cdeAsk, askSz: cdeB?.asks?.[0]?.size, spread_bps: (cdeBook.json as any)?.spread_bps },
      spot_bbo: { bid: spotBid, ask: spotAsk, spread_bps: (spotBook.json as any)?.spread_bps },
      hl_bbo: { bid: hlBid, ask: hlAsk, hl_1h_funding: hlCtxMap.get(p.hl)?.funding ?? null, hl_oi: hlCtxMap.get(p.hl)?.openInterest ?? null, hl_day_ntl_vlm: hlCtxMap.get(p.hl)?.dayNtlVlm ?? null },
      basis_cde_vs_spot_bps: basisVsSpotBps !== null ? Number(basisVsSpotBps.toFixed(2)) : null,
      basis_cde_vs_hl_bps: basisVsHlBps !== null ? Number(basisVsHlBps.toFixed(2)) : null,
    });
    console.log(
      `[CB CDE] ${p.cde}: mid=${cdeMid}, spot=${spotMid}, hl=${hlMid}, basis_spot=${basisVsSpotBps?.toFixed(2)}bps, basis_hl=${basisVsHlBps?.toFixed(2)}bps`
    );
  }
  results.coinbase_cde_comparisons = cbComparisons;

  // 2. Bitnomial joined specs + funding + trailing volume
  const bnSpecs = await politeFetch("https://bitnomial.com/exchange/api/v1/prod/product/specs/?active=true");
  const bnFunding = await politeFetch("https://bitnomial.com/exchange/api/v1/funding-rates/");
  const bnStats = await politeFetch("https://bitnomial.com/exchange/api/web/market/stats/trailing/all-products");

  const specMap = new Map<number, any>();
  const specsList = Array.isArray((bnSpecs.json as any)?.data)
    ? (bnSpecs.json as any).data
    : Array.isArray(bnSpecs.json)
    ? (bnSpecs.json as any)
    : [];
  for (const s of specsList) {
    specMap.set(s.product_id ?? s.id, s);
  }

  const statMap = new Map<number, any>();
  if (Array.isArray(bnStats.json)) {
    for (const st of bnStats.json as any[]) statMap.set(st.productId, st);
  }

  const fundingRows = Array.isArray((bnFunding.json as any)?.data) ? (bnFunding.json as any).data : [];
  const bnJoined = fundingRows.slice(0, 30).map((f: any) => {
    const sp = specMap.get(f.product_id);
    const st = statMap.get(f.product_id);
    return {
      product_id: f.product_id,
      symbol: sp?.symbol ?? sp?.product_symbol ?? null,
      name: sp?.product_name ?? sp?.base_symbol ?? null,
      type: sp?.product_type ?? null,
      funding_rate_8h: f.funding_rate,
      funding_ann_pct: typeof f.funding_rate === "number" ? Number((f.funding_rate * 3 * 365 * 100).toFixed(2)) : null,
      interest_rate: f.interest_rate,
      mark_price: f.mark_price,
      interval_start: f.interval_start,
      interval_end: f.interval_end,
      trailing_notional_vol: st?.notionalVolume ?? null,
    };
  });
  // Also list top Bitnomial products by notionalVolume
  const bnTopVol = (Array.isArray(bnStats.json) ? (bnStats.json as any[]) : [])
    .filter((st) => (st.notionalVolume ?? 0) > 0)
    .sort((a, b) => b.notionalVolume - a.notionalVolume)
    .slice(0, 15)
    .map((st) => {
      const sp = specMap.get(st.productId);
      const fr = fundingRows.find((f: any) => f.product_id === st.productId);
      return {
        productId: st.productId,
        symbol: sp?.symbol ?? sp?.product_symbol ?? null,
        type: sp?.product_type ?? null,
        notionalVolume: st.notionalVolume,
        funding_rate_8h: fr?.funding_rate ?? null,
      };
    });

  results.bitnomial_joined = {
    ts: bnFunding.timestampUtc,
    total_active_specs: specsList.length,
    spec_sample_keys: specsList[0] ? Object.keys(specsList[0]) : [],
    funding_joined_sample: bnJoined.slice(0, 15),
    top_notional_volume: bnTopVol,
  };
  console.log(`Bitnomial: specs=${specsList.length}, funding_rows=${fundingRows.length}, top_vol=${bnTopVol.length}`);

  // 3. Hyperliquid HIP-4 Outcome Markets summary + spotMeta check
  const hlOutcome = await politeFetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "outcomeMeta" }),
  });
  const hlSpotCtx = await politeFetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "spotMetaAndAssetCtxs" }),
  });

  const outcomesList = Array.isArray((hlOutcome.json as any)?.outcomes) ? (hlOutcome.json as any).outcomes : [];
  const outcomeByVenue: Record<string, number> = {};
  const outcomeByTemplate: Record<string, number> = {};
  for (const o of outcomesList) {
    outcomeByVenue[o.venue ?? "unknown"] = (outcomeByVenue[o.venue ?? "unknown"] ?? 0) + 1;
    outcomeByTemplate[o.name ?? "unknown"] = (outcomeByTemplate[o.name ?? "unknown"] ?? 0) + 1;
  }

  results.hyperliquid_hip4 = {
    ts: hlOutcome.timestampUtc,
    total_outcomes: outcomesList.length,
    by_venue: outcomeByVenue,
    by_template: outcomeByTemplate,
    sample_non_sports: outcomesList
      .filter((o: any) => !/sports/i.test(o.name ?? ""))
      .slice(0, 10),
    sample_sports: outcomesList
      .filter((o: any) => /sports/i.test(o.name ?? ""))
      .slice(0, 5),
    spot_meta_status: hlSpotCtx.status,
  };
  console.log(`Hyperliquid HIP-4: total_outcomes=${outcomesList.length}, venues=${JSON.stringify(outcomeByVenue)}`);

  // 4. Opinion.trade + Limitless + Myriad live active market inspection
  const opinionMkts = await politeFetch("https://openapi.opinion.trade/openapi/market?limit=20&sortBy=5");
  const myriadActive = await politeFetch("https://api-v2.myriadprotocol.com/markets?state=open&limit=20");
  const limitlessOrderbookSample = await politeFetch("https://api.limitless.exchange/markets/active?limit=15&sortBy=volume");

  results.onchain_detail = {
    opinion: {
      status: opinionMkts.status,
      ts: opinionMkts.timestampUtc,
      preview: opinionMkts.text.slice(0, 1500),
    },
    myriad_open: {
      status: myriadActive.status,
      ts: myriadActive.timestampUtc,
      count: Array.isArray((myriadActive.json as any)?.data) ? (myriadActive.json as any).data.length : null,
      sample: Array.isArray((myriadActive.json as any)?.data)
        ? (myriadActive.json as any).data.slice(0, 8).map((m: any) => ({
            id: m.id,
            networkId: m.networkId,
            title: m.title,
            volume: m.volume,
            volume24h: m.volume24h,
            liquidity: m.liquidity,
            state: m.state,
            outcomes: m.outcomes?.map((o: any) => ({ title: o.title, price: o.price })),
          }))
        : myriadActive.text.slice(0, 800),
    },
    limitless_by_vol: {
      status: limitlessOrderbookSample.status,
      ts: limitlessOrderbookSample.timestampUtc,
      sample: Array.isArray((limitlessOrderbookSample.json as any)?.data)
        ? (limitlessOrderbookSample.json as any).data.slice(0, 8).map((m: any) => ({
            slug: m.slug,
            title: m.title,
            prices: m.prices,
            volumeFormatted: m.volumeFormatted,
            tradeType: m.tradeType,
            expirationDate: m.expirationDate,
          }))
        : limitlessOrderbookSample.text.slice(0, 800),
    },
  };

  saveJson("probe-deep-crypto.json", results);
  logProgress("probe_deep_crypto", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_deep_crypto", `error_${e.message}`);
  process.exit(1);
});
