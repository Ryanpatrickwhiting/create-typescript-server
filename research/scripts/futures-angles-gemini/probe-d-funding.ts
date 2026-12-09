import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

interface Candle {
  start: string;
  low: string;
  high: string;
  open: string;
  close: string;
  volume: string;
}

async function main() {
  logProgress("probe_d_start", `reqs_${getRequestCount()}`);

  // 1. Coinbase CDE perpetual-style products list
  const cdeListRes = await politeFetch(
    "https://api.coinbase.com/api/v3/brokerage/market/products?product_type=FUTURE"
  );
  const products = ((cdeListRes.json as { products?: Array<Record<string, unknown>> })?.products ?? []);
  const perpProducts = products.filter((p) => {
    const fpd = p.future_product_details as Record<string, unknown> | undefined;
    return fpd?.perpetual_details != null || /PERP|20DEC30|19DEC30/i.test(String(p.product_id ?? ""));
  });
  console.log(`Coinbase CDE FUTURE products: ${products.length}, perp-style: ${perpProducts.length}`);

  const perpSummary = perpProducts.map((p) => {
    const fpd = (p.future_product_details ?? {}) as Record<string, unknown>;
    const pd = (fpd.perpetual_details ?? {}) as Record<string, unknown>;
    return {
      product_id: p.product_id,
      display_name: p.display_name,
      price: p.price,
      volume_24h: p.volume_24h,
      contract_size: fpd.contract_size,
      contract_expiry: fpd.contract_expiry,
      contract_root_unit: fpd.contract_root_unit,
      funding_rate: pd.funding_rate,
      funding_time: pd.funding_time,
      open_interest: pd.open_interest,
      max_leverage: pd.max_leverage,
      intraday_margin_rate: fpd.intraday_margin_rate,
      overnight_margin_rate: fpd.overnight_margin_rate,
    };
  });
  saveJson("d-coinbase-cde-perps.json", perpSummary);
  for (const p of perpSummary.slice(0, 15)) {
    console.log(
      `${String(p.product_id).padEnd(20)} | px=${String(p.price).padStart(10)} | vol24h=${String(p.volume_24h).padStart(12)} | fund=${String(p.funding_rate).padStart(12)} | time=${p.funding_time}`
    );
  }

  // 2. Test candidate Coinbase funding-history endpoints (public unauthenticated)
  const cbHistoryUrls = [
    "https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE",
    "https://api.coinbase.com/api/v3/brokerage/market/products/ETP-20DEC30-CDE",
    "https://api.coinbase.com/api/v3/brokerage/market/products/SLP-20DEC30-CDE",
    "https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE/funding_rates",
    "https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE/funding",
    "https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE/ticker?limit=5",
    "https://api.coinbase.com/api/v3/brokerage/cfm/products/BIP-20DEC30-CDE",
    "https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE/candles?start=1704067200&end=1735689600&granularity=ONE_DAY",
  ];
  const cbEndpointChecks: Record<string, unknown> = {};
  for (const u of cbHistoryUrls) {
    const r = await politeFetch(u);
    cbEndpointChecks[u] = {
      status: r.status,
      ok: r.ok,
      bytes: r.text.length,
      snippet: r.text.slice(0, 400),
      json: r.ok ? r.json : null,
    };
    console.log(`CB ${u.split("/api/")[1]?.slice(0, 65).padEnd(65)} | HTTP ${r.status} | bytes=${r.text.length}`);
  }
  saveJson("d-coinbase-endpoint-checks.json", cbEndpointChecks);

  // 3. Check how far back Coinbase CDE daily & 1m candles go for BIP, ETP, SLP, US5
  const nowSec = Math.floor(Date.now() / 1000);
  const candleDepthTargets = ["BIP-20DEC30-CDE", "ETP-20DEC30-CDE", "SLP-20DEC30-CDE", "HYP-20DEC30-CDE", "ZEC-20DEC30-CDE", "US5-19DEC30-CDE", "TEK-19DEC30-CDE"];
  const depthResults: Record<string, unknown> = {};
  // Fetch ONE_DAY candles over last 300 days (within 350-candle limit) and also 300-600 days ago
  const d300Ago = nowSec - 300 * 86400;
  const d600Ago = nowSec - 600 * 86400;
  for (const pid of candleDepthTargets) {
    const r1 = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/products/${pid}/candles?start=${d300Ago}&end=${nowSec}&granularity=ONE_DAY`
    );
    const c1 = ((r1.json as { candles?: Candle[] })?.candles ?? []);
    const starts1 = c1.map((c) => Number(c.start)).sort((a, b) => a - b);
    let earliestSec = starts1[0] ?? null;
    let totalDays = c1.length;

    // Also check earlier 300d window if c1 had >= 250 bars
    if (c1.length >= 250) {
      const r2 = await politeFetch(
        `https://api.coinbase.com/api/v3/brokerage/market/products/${pid}/candles?start=${d600Ago}&end=${d300Ago}&granularity=ONE_DAY`
      );
      const c2 = ((r2.json as { candles?: Candle[] })?.candles ?? []);
      const starts2 = c2.map((c) => Number(c.start)).sort((a, b) => a - b);
      if (starts2.length) earliestSec = starts2[0];
      totalDays += c2.length;
    }

    depthResults[pid] = {
      status: r1.status,
      dailyBarsReturned: totalDays,
      earliestUtc: earliestSec ? new Date(earliestSec * 1000).toISOString() : null,
      latestUtc: starts1.length ? new Date(starts1[starts1.length - 1] * 1000).toISOString() : null,
    };
    console.log(
      `Depth ${pid.padEnd(18)} | HTTP ${r1.status} | bars=${String(totalDays).padStart(3)} | earliest=${depthResults[pid] && (depthResults[pid] as Record<string, unknown>).earliestUtc}`
    );
  }
  saveJson("d-coinbase-candle-depth.json", depthResults);

  // 4. Test candle reconstruction of Coinbase hourly funding rate on BIP, ETP, SLP over last 5 hours (300 1m bars <= 350 max)
  // Align to completed UTC hours
  const endHour = Math.floor(nowSec / 3600) * 3600;
  const start5h = endHour - 5 * 3600;
  const pairs = [
    { fut: "BIP-20DEC30-CDE", spot: "BTC-USD" },
    { fut: "ETP-20DEC30-CDE", spot: "ETH-USD" },
    { fut: "SLP-20DEC30-CDE", spot: "SOL-USD" },
  ];
  const reconResults: Record<string, unknown> = {};
  for (const pair of pairs) {
    const prodRes = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/products/${pair.fut}`
    );
    const fRes = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/products/${pair.fut}/candles?start=${start5h}&end=${endHour}&granularity=ONE_MINUTE`
    );
    const sRes = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/products/${pair.spot}/candles?start=${start5h}&end=${endHour}&granularity=ONE_MINUTE`
    );
    const fCandles = ((fRes.json as { candles?: Candle[] })?.candles ?? []);
    const sCandles = ((sRes.json as { candles?: Candle[] })?.candles ?? []);

    const fMap = new Map<number, Candle>();
    for (const c of fCandles) fMap.set(Number(c.start), c);
    const sMap = new Map<number, Candle>();
    for (const c of sCandles) sMap.set(Number(c.start), c);

    // Compute per-hour TWAP of (F - S)/(S * 24) using 1m close (and 3m close blocks)
    const hours: Array<Record<string, unknown>> = [];
    for (let h = start5h; h < endHour; h += 3600) {
      const prem1m: number[] = [];
      const prem3m: number[] = [];
      let matchedMins = 0;
      for (let m = 0; m < 60; m++) {
        const ts = h + m * 60;
        const fc = fMap.get(ts);
        const sc = sMap.get(ts);
        if (fc && sc) {
          matchedMins++;
          const fPx = Number(fc.close);
          const sPx = Number(sc.close);
          const p = (fPx - sPx) / (sPx * 24);
          prem1m.push(p);
          if (m % 3 === 2) prem3m.push(p);
        }
      }
      const mean1m = prem1m.length ? prem1m.reduce((a, b) => a + b, 0) / prem1m.length : null;
      const mean3m = prem3m.length ? prem3m.reduce((a, b) => a + b, 0) / prem3m.length : null;
      hours.push({
        hourStartUtc: new Date(h * 1000).toISOString(),
        hourEndUtc: new Date((h + 3600) * 1000).toISOString(),
        matchedMins,
        premium1m: mean1m,
        premium3m: mean3m,
        premium1mAnnPct: mean1m != null ? +(mean1m * 8760 * 100).toFixed(2) : null,
      });
    }

    // Apply 0.75 / 0.25 exponential smoothing seeded with hour 0
    let smoothed: number | null = null;
    for (const hr of hours) {
      const p = hr.premium1m as number | null;
      if (p != null) {
        smoothed = smoothed == null ? p : 0.75 * p + 0.25 * smoothed;
        hr.smoothedFunding = smoothed;
        hr.smoothedAnnPct = +(smoothed * 8760 * 100).toFixed(2);
      }
    }

    const pd = ((prodRes.json as Record<string, unknown>)?.future_product_details as Record<string, unknown>)?.perpetual_details as Record<string, unknown> | undefined;
    const liveFunding = pd?.funding_rate != null ? Number(pd.funding_rate) : null;
    const liveFundingTime = pd?.funding_time ?? null;

    reconResults[pair.fut] = {
      futCandlesCount: fCandles.length,
      spotCandlesCount: sCandles.length,
      liveFundingRate: liveFunding,
      liveFundingAnnPct: liveFunding != null ? +(liveFunding * 8760 * 100).toFixed(2) : null,
      liveFundingTime,
      hours,
    };
    console.log(
      `Recon ${pair.fut}: futBars=${fCandles.length}, spotBars=${sCandles.length}, live=${liveFunding} (${liveFunding != null ? (liveFunding * 8760 * 100).toFixed(2) : "n/a"}% ann) vs lastSmoothed=${smoothed?.toFixed(7)} (${smoothed != null ? (smoothed * 8760 * 100).toFixed(2) : "n/a"}% ann)`
    );
  }
  saveJson("d-coinbase-formula-recon.json", reconResults);

  // 5. Probe Bitnomial funding rates API with history/filter parameters & rulebook pages
  const bnUrls = [
    "https://bitnomial.com/exchange/api/v1/funding-rates/",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?symbol=PBTCURZ50",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?symbol=PBTCURZ50&limit=500",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?start_time=2026-11-01T00:00:00Z&end_time=2026-12-09T23:59:59Z",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=PBTC&limit=500",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?date=2026-12-01",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?from=2026-11-01&to=2026-12-09",
    "https://bitnomial.com/exchange/api/v1/prod/product/specs/?active=true&type=perpetual",
    "https://bitnomial.com/exchange/api/v1/settlements/",
    "https://bitnomial.com/exchange/api/v1/market-data/settlements/",
    "https://bitnomial.com/exchange/api/v1/daily-settlements/",
    "https://bitnomial.com/exchange/api/web/market/stats/trailing/all-products",
    "https://bitnomial.com/exchange/api/v1/docs",
    "https://bitnomial.com/docs/exchange/api/",
  ];

  const bnOut: Record<string, unknown> = {};
  for (const u of bnUrls) {
    const r = await politeFetch(u);
    let extra: Record<string, unknown> = {};
    if (r.ok && r.json) {
      if (Array.isArray(r.json)) {
        extra = {
          isArray: true,
          len: r.json.length,
          first: r.json[0],
          last: r.json[r.json.length - 1],
        };
      } else if (typeof r.json === "object") {
        const obj = r.json as Record<string, unknown>;
        const keys = Object.keys(obj);
        extra = { keys };
        for (const k of keys) {
          const val = obj[k];
          if (Array.isArray(val)) {
            extra[`${k}_len`] = val.length;
            extra[`${k}_first`] = val[0];
            extra[`${k}_last`] = val[val.length - 1];
          }
        }
      }
    }
    bnOut[u] = {
      status: r.status,
      ok: r.ok,
      bytes: r.text.length,
      extra,
      snippet: !r.json ? r.text.slice(0, 300) : undefined,
    };
    console.log(`BN ${u.replace("https://bitnomial.com", "").padEnd(72)} | HTTP ${r.status} | bytes=${String(r.text.length).padStart(7)} | ${JSON.stringify(extra).slice(0, 110)}`);
  }
  saveJson("d-bitnomial-probes.json", bnOut);

  logProgress("probe_d_done", `reqs_${getRequestCount()}`);
  console.log(`\nDone probe D. Total requests so far: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_d_error", String(err));
  process.exit(1);
});
