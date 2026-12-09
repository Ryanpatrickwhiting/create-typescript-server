import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

interface KalshiSeries {
  ticker: string;
  title: string;
  frequency?: string;
  category?: string;
  tags?: string[];
  volume?: number;
  fee_type?: string;
  fee_multiplier?: number;
  settlement_sources?: Array<{ name?: string; url?: string }>;
}

interface KalshiMarket {
  ticker: string;
  event_ticker: string;
  title?: string;
  subtitle?: string;
  yes_sub_title?: string;
  status?: string;
  close_time?: string;
  expiration_time?: string;
  yes_bid?: number;
  yes_ask?: number;
  yes_bid_dollars?: string;
  yes_ask_dollars?: string;
  last_price_dollars?: string;
  volume?: number;
  volume_24h?: number;
  open_interest?: number;
  rules_primary?: string;
  rules_secondary?: string;
  strike_type?: string;
  floor_strike?: number;
  cap_strike?: number;
}

async function main() {
  logProgress("probe_b_start", `reqs_${getRequestCount()}`);

  // 1. Fetch all Kalshi series with volume
  const seriesRes = await politeFetch(
    "https://api.elections.kalshi.com/trade-api/v2/series?include_volume=true",
    { timeoutMs: 30000 }
  );
  if (!seriesRes.ok || !seriesRes.json) {
    throw new Error(`Kalshi series failed: ${seriesRes.status}`);
  }
  const allSeries = ((seriesRes.json as { series?: KalshiSeries[] }).series ?? []);
  console.log(`Total Kalshi series: ${allSeries.length}`);

  const patterns = [
    /INX|SPX|SP500|S&P|NDX|NASDAQ|NASDAQ100|DOW|DJIA|RUT|RUSSELL/i,
    /GOLD|XAU|SILVER|XAG|COPPER|WTI|BRENT|OIL|CRUDE|NATGAS|GAS(?!OLINE)/i,
    /TNOTE|YIELD|10Y|2Y|30Y|TREASURY|US10Y|SOFR/i,
    /EURUSD|USDJPY|GBPUSD|USDCAD|AUDUSD|USDCHF|FX|FOREX|DOLLAR|DXY/i,
  ];

  const matched = allSeries.filter((s) => {
    const hay = `${s.ticker} ${s.title ?? ""} ${(s.tags ?? []).join(" ")} ${s.category ?? ""}`;
    // exclude sports/crypto
    if (/Crypto|Sports|Entertainment|Climate|Weather|Esports/i.test(s.category ?? "")) {
      return false;
    }
    return patterns.some((re) => re.test(hay));
  });

  matched.sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
  console.log(`Matched financial/commodity/FX/rate series: ${matched.length}`);
  saveJson("b-kalshi-series-matched.json", matched);

  // Print top 60 by volume
  console.log("\nTop 50 matched Kalshi series by lifetime volume:");
  for (const s of matched.slice(0, 50)) {
    const srcs = (s.settlement_sources ?? []).map((x) => `${x.name ?? ""}(${x.url ?? ""})`).join("; ");
    console.log(
      `${s.ticker.padEnd(20)} | freq=${String(s.frequency ?? "").padEnd(11)} | vol=${String(s.volume ?? 0).padStart(12)} | fee=${s.fee_type}/${s.fee_multiplier} | ${s.title?.slice(0, 48)} | src=${srcs.slice(0, 60)}`
    );
  }

  // Pick daily & weekly (non-15m/hourly) top series across the 5 asset classes
  const candidateTickers = new Set<string>();
  for (const s of matched) {
    const freq = (s.frequency ?? "").toLowerCase();
    const isShortPyth = /15M|HOURLY|1H/i.test(s.ticker) || freq === "fifteen_min" || freq === "hourly";
    if (!isShortPyth && (s.volume ?? 0) >= 10000) {
      candidateTickers.add(s.ticker);
    }
    if (candidateTickers.size >= 30) break;
  }

  // Also explicitly include key daily/weekly tickers if present even if volume < 10000
  for (const s of matched) {
    if (
      /^(KXINX|KXINXU|KXINXD|KXINXW|KXNASDAQ100|KXNASDAQ100U|KXNASDAQ100W|KXGOLD|KXGLD|KXWTI|KXWTIW|KXWTID|KXTNOTE|KXTNOTEW|KXTNOTED|KXEURUSD|KXUSDJPY|KXEURUSDW|KXUSDJPYW|KXUS10Y|KXBRENT|KXSILVER)/i.test(
        s.ticker
      )
    ) {
      if (!/15M|1H|HOURLY/i.test(s.ticker)) {
        candidateTickers.add(s.ticker);
      }
    }
  }

  const seriesDetails: Record<string, unknown> = {};
  const tickersList = Array.from(candidateTickers).slice(0, 35);
  console.log(`\nInspecting open markets for ${tickersList.length} daily/weekly/monthly candidate series...`);

  for (const ticker of tickersList) {
    const mRes = await politeFetch(
      `https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${encodeURIComponent(ticker)}&status=open&limit=100`
    );
    const markets = ((mRes.json as { markets?: KalshiMarket[] })?.markets ?? []);
    const sMeta = matched.find((x) => x.ticker === ticker);
    let totalVol24h = 0;
    let totalOi = 0;
    let quotedCount = 0;
    const spreads: number[] = [];
    for (const m of markets) {
      totalVol24h += m.volume_24h ?? 0;
      totalOi += m.open_interest ?? 0;
      const bid = m.yes_bid_dollars != null ? Number(m.yes_bid_dollars) : (m.yes_bid != null ? m.yes_bid / 100 : NaN);
      const ask = m.yes_ask_dollars != null ? Number(m.yes_ask_dollars) : (m.yes_ask != null ? m.yes_ask / 100 : NaN);
      if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask < 1 && ask >= bid) {
        quotedCount++;
        spreads.push(ask - bid);
      }
    }
    spreads.sort((a, b) => a - b);
    const medSpread = spreads.length ? spreads[Math.floor(spreads.length / 2)] : null;
    const sample = markets
      .slice()
      .sort((a, b) => (b.volume_24h ?? 0) - (a.volume_24h ?? 0))
      .slice(0, 3)
      .map((m) => ({
        ticker: m.ticker,
        event_ticker: m.event_ticker,
        strike_type: m.strike_type,
        floor_strike: m.floor_strike,
        cap_strike: m.cap_strike,
        bid: m.yes_bid_dollars ?? m.yes_bid,
        ask: m.yes_ask_dollars ?? m.yes_ask,
        vol24h: m.volume_24h,
        oi: m.open_interest,
        close_time: m.close_time,
        rules_primary: m.rules_primary?.slice(0, 260),
      }));

    seriesDetails[ticker] = {
      title: sMeta?.title,
      frequency: sMeta?.frequency,
      lifetime_volume: sMeta?.volume,
      fee_type: sMeta?.fee_type,
      fee_multiplier: sMeta?.fee_multiplier,
      settlement_sources: sMeta?.settlement_sources,
      open_markets: markets.length,
      quoted_two_sided: quotedCount,
      total_vol_24h: totalVol24h,
      total_oi: totalOi,
      median_spread: medSpread,
      sample_markets: sample,
    };

    console.log(
      `${ticker.padEnd(18)} | open=${String(markets.length).padStart(3)} | 2sided=${String(quotedCount).padStart(3)} | vol24h=${String(Math.round(totalVol24h)).padStart(8)} | oi=${String(Math.round(totalOi)).padStart(8)} | medSpr=${medSpread != null ? (medSpread * 100).toFixed(1) + "c" : "n/a".padStart(5)} | freq=${sMeta?.frequency}`
    );
  }
  saveJson("b-kalshi-open-series-summary.json", seriesDetails);

  // 2. Probe free public options, futures, volatility & macro endpoints
  console.log("\nProbing free public options / futures / vol / rates data sources...");
  const probes: Array<{ name: string; url: string; headers?: Record<string, string> }> = [
    // Yahoo Finance charts (futures, indices, vol indices)
    { name: "yf_chart_ES", url: "https://query1.finance.yahoo.com/v8/finance/chart/ES=F?range=5d&interval=5m" },
    { name: "yf_chart_GC", url: "https://query1.finance.yahoo.com/v8/finance/chart/GC=F?range=5d&interval=5m" },
    { name: "yf_chart_CL", url: "https://query1.finance.yahoo.com/v8/finance/chart/CL=F?range=5d&interval=5m" },
    { name: "yf_chart_ZN", url: "https://query1.finance.yahoo.com/v8/finance/chart/ZN=F?range=5d&interval=5m" },
    { name: "yf_chart_EURUSD", url: "https://query1.finance.yahoo.com/v8/finance/chart/EURUSD=X?range=5d&interval=5m" },
    { name: "yf_chart_VIX1D", url: "https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX1D?range=5d&interval=5m" },
    { name: "yf_chart_VIX9D", url: "https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX9D?range=5d&interval=5m" },
    { name: "yf_chart_GVZ", url: "https://query1.finance.yahoo.com/v8/finance/chart/%5EGVZ?range=5d&interval=1d" },
    { name: "yf_chart_OVX", url: "https://query1.finance.yahoo.com/v8/finance/chart/%5EOVX?range=5d&interval=1d" },
    { name: "yf_chart_TNX", url: "https://query1.finance.yahoo.com/v8/finance/chart/%5ETNX?range=5d&interval=5m" },
    // Yahoo options chain (test if unauthenticated works)
    { name: "yf_opt_SPY", url: "https://query1.finance.yahoo.com/v7/finance/options/SPY" },
    { name: "yf_opt_GLD", url: "https://query1.finance.yahoo.com/v7/finance/options/GLD" },
    // Nasdaq public options chain API
    { name: "nasdaq_opt_SPY", url: "https://api.nasdaq.com/api/quote/SPY/option-chain?assetclass=etf&limit=10" },
    { name: "nasdaq_opt_GLD", url: "https://api.nasdaq.com/api/quote/GLD/option-chain?assetclass=etf&limit=10" },
    { name: "nasdaq_opt_USO", url: "https://api.nasdaq.com/api/quote/USO/option-chain?assetclass=etf&limit=10" },
    { name: "nasdaq_opt_TLT", url: "https://api.nasdaq.com/api/quote/TLT/option-chain?assetclass=etf&limit=10" },
    // FRED public CSVs
    { name: "fred_DGS10", url: "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10&cosd=2026-11-01" },
    { name: "fred_DCOILWTICO", url: "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILWTICO&cosd=2026-11-01" },
    { name: "fred_GVZCLS", url: "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GVZCLS&cosd=2026-11-01" },
    { name: "fred_OVXCLS", url: "https://fred.stlouisfed.org/graph/fredgraph.csv?id=OVXCLS&cosd=2026-11-01" },
    // Treasury.gov daily par yield curve
    { name: "treasury_yield_2026", url: "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026&page&_format=csv" },
    // NY Fed EFFR/SOFR
    { name: "nyfed_sofr", url: "https://markets.newyorkfed.org/api/rates/secured/sofr/last/5.json" },
    { name: "nyfed_effr", url: "https://markets.newyorkfed.org/api/rates/unsecured/effr/last/5.json" },
  ];

  const probeOut: Record<string, unknown> = {};
  for (const p of probes) {
    const res = await politeFetch(p.url, { headers: p.headers });
    let summary: Record<string, unknown> = {
      url: p.url,
      status: res.status,
      ok: res.ok,
      bytes: res.text.length,
      timestampUtc: res.timestampUtc,
      error: res.error,
    };
    if (p.name.startsWith("yf_chart_") && res.ok && res.json) {
      const r0 = (res.json as { chart?: { result?: Array<{ meta?: Record<string, unknown>; timestamp?: number[] }> } })?.chart?.result?.[0];
      const ts = r0?.timestamp ?? [];
      const lastTs = ts.length ? new Date(ts[ts.length - 1] * 1000).toISOString() : null;
      summary = {
        ...summary,
        symbol: r0?.meta?.symbol,
        regularMarketPrice: r0?.meta?.regularMarketPrice,
        regularMarketTime: r0?.meta?.regularMarketTime ? new Date(Number(r0.meta.regularMarketTime) * 1000).toISOString() : null,
        dataGranularity: r0?.meta?.dataGranularity,
        bars: ts.length,
        lastBarUtc: lastTs,
      };
    } else if (p.name.startsWith("nasdaq_opt_") && res.ok && res.json) {
      const data = (res.json as { data?: { table?: { rows?: unknown[] }; totalRecord?: number; lastTrade?: string } })?.data;
      summary = {
        ...summary,
        totalRecord: data?.totalRecord,
        lastTrade: data?.lastTrade,
        sampleRow: data?.table?.rows?.[0] ?? null,
      };
    } else if (p.name.startsWith("fred_") || p.name.startsWith("treasury_")) {
      const lines = res.text.trim().split(/\r?\n/);
      summary = {
        ...summary,
        lineCount: lines.length,
        head: lines.slice(0, 3),
        tail: lines.slice(-3),
      };
    } else {
      summary = {
        ...summary,
        snippet: res.text.slice(0, 260),
      };
    }
    probeOut[p.name] = summary;
    console.log(`${p.name.padEnd(22)} | HTTP ${res.status} | bytes=${String(res.text.length).padStart(7)} | ${JSON.stringify(summary).slice(0, 140)}`);
  }

  saveJson("b-public-data-probes.json", probeOut);
  logProgress("probe_b_done", `reqs_${getRequestCount()}`);
  console.log(`\nDone probe B. Total requests so far: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_b_error", String(err));
  process.exit(1);
});
