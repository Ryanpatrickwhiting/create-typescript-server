import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&quot;/g, '"')
    .replace(/&#x2F;/g, "/")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{2,}/g, "\n");
}

async function main() {
  logProgress("probe_ef_start", `reqs_${getRequestCount()}`);

  // =========================================================================
  // PART 1: Bitnomial docs exact routes (Funding Rates, Digital Asset Perp Pricing, Securities Perp Pricing, Charts)
  // =========================================================================
  const bnDocIdx = await politeFetch("https://bitnomial.com/docs/exchange/");
  const allHrefs = Array.from(
    new Set(
      (bnDocIdx.text.match(/href="([^"]+)"/gi) ?? []).map((m) =>
        m.replace(/^href="/i, "").replace(/"$/, "")
      )
    )
  );
  const bnRelevantHrefs = allHrefs.filter((h) =>
    /funding|perpetual|pricing|chart|index|settlement|rest/i.test(h)
  );
  console.log("Bitnomial relevant doc hrefs:", bnRelevantHrefs);

  const bnDocPages: Record<string, unknown> = {};
  for (const h of bnRelevantHrefs.slice(0, 10)) {
    const u = h.startsWith("http")
      ? h
      : h.startsWith("/")
      ? `https://bitnomial.com${h}`
      : `https://bitnomial.com/docs/exchange/${h}`;
    const r = await politeFetch(u);
    const plain = stripHtml(r.text);
    const idx = plain.lastIndexOf("Upcoming Changes");
    const body = idx >= 0 ? plain.slice(idx + 16).trim() : plain.slice(0, 4000);
    bnDocPages[h] = { url: u, status: r.status, bodyLen: body.length, body: body.slice(0, 6000) };
    console.log(`BNDOC ${h.padEnd(55)} | HTTP ${r.status} | bodyLen=${body.length}`);
  }
  saveJson("d-bitnomial-exact-docs.json", { bnRelevantHrefs, bnDocPages });

  // =========================================================================
  // PART 2: ForecastEx public daily data (pairs, prices, summary) for 2026-12-08 & 2026-12-09
  // =========================================================================
  const fxSummary08 = await politeFetch("https://forecastex.com/api/download?type=summary&date=20261208");
  const fxPrices08 = await politeFetch("https://forecastex.com/api/download?type=prices&date=20261208");
  const fxPairs09 = await politeFetch("https://forecastex.com/api/download?type=pairs&date=20261209");
  const fxSummary09 = await politeFetch("https://forecastex.com/api/download?type=summary&date=20261209");

  console.log(`ForecastEx summary 12/08: HTTP ${fxSummary08.status}, ${fxSummary08.text.length} bytes`);
  console.log(`ForecastEx prices  12/08: HTTP ${fxPrices08.status}, ${fxPrices08.text.length} bytes`);
  console.log(`ForecastEx pairs   12/09: HTTP ${fxPairs09.status}, ${fxPairs09.text.length} bytes`);
  console.log(`ForecastEx summary 12/09: HTTP ${fxSummary09.status}, ${fxSummary09.text.length} bytes`);

  const sumLines = fxSummary08.text.trim().split(/\r?\n/);
  const priceLines = fxPrices08.text.trim().split(/\r?\n/);
  const pairLines09 = fxPairs09.text.trim().split(/\r?\n/);

  console.log("\nForecastEx summary 12/08 header:", sumLines[0]);
  console.log("ForecastEx summary 12/08 rows:", sumLines.length - 1);
  console.log("ForecastEx prices  12/08 header:", priceLines[0]);
  console.log("ForecastEx prices  12/08 rows:", priceLines.length - 1);
  console.log("ForecastEx pairs   12/09 header:", pairLines09[0]);
  console.log("ForecastEx pairs   12/09 rows:", pairLines09.length - 1);

  // Filter summary 12/08 for futures/financial/commodity/FX/crypto/rates contracts
  const futKeywords = /S&P|SP500|US 500|NASDAQ|DOW|RUSSELL|GOLD|SILVER|COPPER|OIL|BRENT|WTI|CRUDE|GAS|BITCOIN|ETHER|BTC|ETH|SOL|YIELD|TREASURY|FED|SOFR|EUR|JPY|GBP|FX|DOLLAR|VIX|FES|FNQ|GC|CL|CB|CFBTC|YXLBT|YXLET/i;
  const matchedSummary = sumLines.slice(1).filter((l) => futKeywords.test(l));
  console.log(`\nForecastEx 12/08 summary rows matching financial/futures keywords (${matchedSummary.length}):`);
  for (const l of matchedSummary.slice(0, 45)) console.log(" ", l.slice(0, 140));

  // Count pairs 12/09 by product prefix
  const prefixCounts: Record<string, { prints: number; qty: number; sample: string }> = {};
  for (const l of pairLines09.slice(1)) {
    const parts = l.split(",");
    const contract = parts[1] ?? "";
    const qty = Number(parts[3] ?? 0);
    const prefix = contract.split("_")[0] ?? contract;
    if (!prefixCounts[prefix]) prefixCounts[prefix] = { prints: 0, qty: 0, sample: l };
    prefixCounts[prefix].prints++;
    prefixCounts[prefix].qty += Number.isFinite(qty) ? qty : 0;
  }
  const topPrefixes = Object.entries(prefixCounts)
    .sort((a, b) => b[1].qty - a[1].qty)
    .slice(0, 35);
  console.log("\nForecastEx 12/09 intraday pairs top 35 product codes by qty:");
  for (const [pref, st] of topPrefixes) {
    console.log(`  ${pref.padEnd(14)} | prints=${String(st.prints).padStart(5)} | qty=${String(Math.round(st.qty)).padStart(9)} | sample=${st.sample.slice(0, 85)}`);
  }

  saveJson("e-forecastex-data-summary.json", {
    summary08Header: sumLines[0],
    summary08Count: sumLines.length - 1,
    summary08AllRows: sumLines.slice(1),
    prices08Header: priceLines[0],
    prices08Count: priceLines.length - 1,
    prices08Sample: priceLines.slice(1, 30),
    pairs09Header: pairLines09[0],
    pairs09Count: pairLines09.length - 1,
    pairs09TopPrefixes: topPrefixes,
    summary09Status: fxSummary09.status,
    summary09Count: fxSummary09.text.trim().split(/\r?\n/).length - 1,
  });

  // =========================================================================
  // PART 3: Question B follow-up — check recent settled/closed daily Kalshi SPX, NDX, 10Y Treasury, EURUSD volume & candlestick structure (NO outcome joins!)
  // =========================================================================
  const kalshiCheckSeries = ["KXINX", "KXINXU", "KXNASDAQ100", "KXNASDAQ100U", "KXTNOTEW", "KXTNOTED", "KXWTI", "KXGOLDD", "KXEURUSD", "KXUSDJPY"];
  const kalshiRecentVol: Record<string, unknown> = {};
  for (const st of kalshiCheckSeries) {
    const r = await politeFetch(
      `https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=${st}&limit=5&with_nested_markets=true`
    );
    const events = ((r.json as { events?: Array<Record<string, unknown>> })?.events ?? []);
    const evSummaries = events.map((ev) => {
      const mkts = (ev.markets as Array<Record<string, unknown>>) ?? [];
      const sumVol = mkts.reduce((acc, m) => acc + Number(m.volume_fp ?? 0), 0);
      const sumOi = mkts.reduce((acc, m) => acc + Number(m.open_interest_fp ?? 0), 0);
      return {
        event_ticker: ev.event_ticker,
        title: ev.title,
        strike_date: ev.strike_date,
        market_count: mkts.length,
        total_volume: Math.round(sumVol),
        total_oi: Math.round(sumOi),
        statuses: Array.from(new Set(mkts.map((m) => m.status))),
        sample_ticker: mkts[Math.floor(mkts.length / 2)]?.ticker,
        sample_rules: String(mkts[0]?.rules_primary ?? "").slice(0, 220),
      };
    });
    kalshiRecentVol[st] = evSummaries;
    const latest = evSummaries[0];
    const second = evSummaries[1];
    console.log(
      `K-EVENT ${st.padEnd(14)} | ev0=${String(latest?.event_ticker ?? "none").padEnd(26)} vol=${String(latest?.total_volume ?? 0).padStart(9)} | ev1=${String(second?.event_ticker ?? "none").padEnd(26)} vol=${String(second?.total_volume ?? 0).padStart(9)}`
    );
  }
  saveJson("b-kalshi-recent-event-volumes.json", kalshiRecentVol);

  // Also test Kalshi candlesticks API on one active open KXWTI market (fields check only, no settlement outcomes!)
  const wtiOpen = await politeFetch("https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXWTI&status=open&limit=5");
  const wtiFirst = ((wtiOpen.json as { markets?: Array<Record<string, unknown>> })?.markets ?? [])[0];
  let candleCheck: Record<string, unknown> = {};
  if (wtiFirst?.ticker) {
    const nowSec = Math.floor(Date.now() / 1000);
    const cRes = await politeFetch(
      `https://api.elections.kalshi.com/trade-api/v2/series/KXWTI/markets/${wtiFirst.ticker}/candlesticks?start_ts=${nowSec - 86400}&end_ts=${nowSec}&period_interval=60`
    );
    const candles = ((cRes.json as { candlesticks?: unknown[] })?.candlesticks ?? []);
    candleCheck = { ticker: wtiFirst.ticker, status: cRes.status, count: candles.length, sample: candles.slice(-2) };
    console.log(`Kalshi candle check (${wtiFirst.ticker}): HTTP ${cRes.status}, count=${candles.length}`);
  }
  saveJson("b-kalshi-candle-fields.json", candleCheck);

  // =========================================================================
  // PART 4: Question C follow-up — exact 21:20 UTC Coinbase BTC-USD & ETH-USD 1m candle for zero-skew CME basis arithmetic + Cboe VX Dec/Jan settlement rows
  // =========================================================================
  const t2120 = Math.floor(new Date("2026-12-09T21:20:00Z").getTime() / 1000);
  const btcSpot2120 = await politeFetch(
    `https://api.coinbase.com/api/v3/brokerage/market/products/BTC-USD/candles?start=${t2120 - 600}&end=${t2120 + 600}&granularity=ONE_MINUTE`
  );
  const ethSpot2120 = await politeFetch(
    `https://api.coinbase.com/api/v3/brokerage/market/products/ETH-USD/candles?start=${t2120 - 600}&end=${t2120 + 600}&granularity=ONE_MINUTE`
  );
  const ibkrCmeFees = await politeFetch("https://portal.interactivebrokers.com/en/accounts/fees/CME.php");
  const vxDec = await politeFetch("https://cdn.cboe.com/data/us/futures/market_statistics/historical_data/VX/VX_2026-12-16.csv");
  const vxJan = await politeFetch("https://cdn.cboe.com/data/us/futures/market_statistics/historical_data/VX/VX_2027-01-20.csv");
  const vxmDec = await politeFetch("https://cdn.cboe.com/data/us/futures/market_statistics/historical_data/VXM/VXM_2026-12-16.csv");

  const btcCandles = ((btcSpot2120.json as { candles?: Array<Record<string, string>> })?.candles ?? []);
  const ethCandles = ((ethSpot2120.json as { candles?: Array<Record<string, string>> })?.candles ?? []);
  const btcExact = btcCandles.find((c) => Number(c.start) === t2120) ?? btcCandles[0];
  const ethExact = ethCandles.find((c) => Number(c.start) === t2120) ?? ethCandles[0];
  console.log("Coinbase BTC-USD at 21:20 UTC:", JSON.stringify(btcExact));
  console.log("Coinbase ETH-USD at 21:20 UTC:", JSON.stringify(ethExact));
  console.log("Cboe VX Dec 2026 last 2 rows:", vxDec.text.trim().split(/\r?\n/).slice(-2));
  console.log("Cboe VX Jan 2027 last 2 rows:", vxJan.text.trim().split(/\r?\n/).slice(-2));
  console.log("Cboe VXM Dec 2026 last 2 rows:", vxmDec.text.trim().split(/\r?\n/).slice(-2));

  // Extract MBT / BTC / MES / ES / MGC / MCL / VXM fee mentions from IBKR CME fee page
  const ibkrPlain = stripHtml(ibkrCmeFees.text);
  const ibkrFeeLines = ibkrPlain
    .split("\n")
    .filter((l) => /\b(MBT|BTC|MET|ETH|MES|ES|MGC|GC|MCL|CL|Event|Micro Bitcoin|Bitcoin Friday|BFF)\b/i.test(l))
    .slice(0, 60);
  console.log("IBKR CME fee page status:", ibkrCmeFees.status, "matched lines:", ibkrFeeLines.length);

  saveJson("c-basis-exact-and-fees.json", {
    btcSpot2120: btcExact,
    ethSpot2120: ethExact,
    btcSpotWindow: btcCandles,
    vxDecLast5: vxDec.text.trim().split(/\r?\n/).slice(-5),
    vxJanLast5: vxJan.text.trim().split(/\r?\n/).slice(-5),
    vxmDecLast5: vxmDec.text.trim().split(/\r?\n/).slice(-5),
    ibkrCmeStatus: ibkrCmeFees.status,
    ibkrFeeLines,
  });

  // =========================================================================
  // PART 5: Question F — Border of futures & event markets (Coinbase Equity/Gold Perps, Bitnomial Single-Stock Perps, CME Micro Treasury Yields, Nadex/CDNA index/commodity binaries)
  // =========================================================================
  const fCbIds = ["US5-19DEC30-CDE", "TEK-19DEC30-CDE", "AIP-19DEC30-CDE", "DEF-19DEC30-CDE", "CHN-19DEC30-CDE", "PAU-20DEC30-CDE", "GOL-27JAN27-CDE"];
  const fCbOut: Record<string, unknown> = {};
  for (const id of fCbIds) {
    const r = await politeFetch(`https://api.coinbase.com/api/v3/brokerage/market/products/${id}`);
    const j = (r.json ?? {}) as Record<string, unknown>;
    const fpd = (j.future_product_details ?? {}) as Record<string, unknown>;
    fCbOut[id] = {
      status: r.status,
      price: j.price,
      volume_24h: j.volume_24h,
      approx_quote_24h_vol: j.approximate_quote_24h_volume,
      new_at: j.new_at,
      display_name: j.display_name,
      contract_size: fpd.contract_size,
      contract_expiry: fpd.contract_expiry,
      twenty_four_by_seven: fpd.twenty_four_by_seven,
      funding_interval: fpd.funding_interval,
      funding_rate: fpd.funding_rate,
      funding_time: fpd.funding_time,
      index_price: fpd.index_price,
      open_interest: fpd.open_interest,
      overnight_margin_rate: fpd.overnight_margin_rate,
      sector: fpd.sector,
    };
    console.log(
      `F-CB ${id.padEnd(18)} | px=${String(j.price).padStart(9)} | qvol24h=${String(Math.round(Number(j.approximate_quote_24h_volume ?? 0))).padStart(10)} | fund=${String(fpd.funding_rate ?? "").padStart(10)} | 24x7=${fpd.twenty_four_by_seven} | oi=${fpd.open_interest}`
    );
  }

  // Check CME Micro Treasury Yield futures on Yahoo Finance (10Y=F, 2YY=F) + Nadex/CDNA Dec 2026 reports index
  const fMiscUrls = [
    { name: "yf_10Y_yield_fut", url: "https://query1.finance.yahoo.com/v8/finance/chart/10Y=F?range=5d&interval=1d" },
    { name: "yf_2YY_yield_fut", url: "https://query1.finance.yahoo.com/v8/finance/chart/2YY=F?range=5d&interval=1d" },
    { name: "yf_BFF_btc_fri", url: "https://query1.finance.yahoo.com/v8/finance/chart/BFF=F?range=5d&interval=1d" },
    { name: "nadex_dec2026_idx", url: "https://www.nadex.com/market-data/2026-12/" },
  ];
  const fMiscOut: Record<string, unknown> = {};
  for (const m of fMiscUrls) {
    const r = await politeFetch(m.url);
    fMiscOut[m.name] = {
      status: r.status,
      bytes: r.text.length,
      snippet: r.text.slice(0, 400),
    };
    console.log(`F-MISC ${m.name.padEnd(20)} | HTTP ${r.status} | bytes=${r.text.length}`);
  }

  saveJson("f-border-angles.json", { fCbOut, fMiscOut });

  logProgress("probe_ef_done", `reqs_${getRequestCount()}`);
  console.log(`\nDone probe E/F/B/C/D-docs. Total requests so far: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_ef_error", String(err));
  process.exit(1);
});
