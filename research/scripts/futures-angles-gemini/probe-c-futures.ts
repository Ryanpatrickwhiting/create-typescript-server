import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_c_start", `reqs_${getRequestCount()}`);

  // 1. Live public quotes for Bitcoin & Ether basis arithmetic (CME via Yahoo Finance, Coinbase Spot, Coinbase CDE dated & perp, Spot ETFs)
  const yfTickers = [
    // CME BTC front & next months + Micro BTC
    "BTC=F", "BTCZ26.CME", "BTCF27.CME", "BTCG27.CME", "BTCH27.CME",
    "MBT=F", "MBTZ26.CME", "MBTF27.CME",
    // CME ETH front & next months + Micro ETH
    "ETH=F", "ETHZ26.CME", "ETHF27.CME", "MET=F",
    // Spot BTC/ETH ETFs
    "IBIT", "FBTC", "ETHA",
    // Equity / Gold / Oil / VIX futures & ETFs for structure checks
    "ES=F", "MES=F", "SPY",
    "GC=F", "MGC=F", "GLD",
    "CL=F", "MCL=F", "USO",
    "^VIX", "VXX", "SVIX", "UVXY",
    "CLF27.NYM", "CLG27.NYM", "CLH27.NYM",
    "GCZ26.CMX", "GCG27.CMX", "GCJ27.CMX",
  ];

  const yfResults: Record<string, unknown> = {};
  for (const sym of yfTickers) {
    const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`;
    const r = await politeFetch(u);
    if (r.ok && r.json) {
      const r0 = (r.json as { chart?: { result?: Array<{ meta?: Record<string, unknown>; indicators?: { quote?: Array<{ volume?: Array<number | null>; close?: Array<number | null> }> } }> } })?.chart?.result?.[0];
      const m = r0?.meta ?? {};
      const vols = r0?.indicators?.quote?.[0]?.volume ?? [];
      const lastVol = vols.filter((v) => v != null).slice(-1)[0] ?? null;
      yfResults[sym] = {
        status: r.status,
        symbol: m.symbol,
        exchangeName: m.exchangeName,
        instrumentType: m.instrumentType,
        price: m.regularMarketPrice,
        prevClose: m.chartPreviousClose,
        timeUtc: m.regularMarketTime ? new Date(Number(m.regularMarketTime) * 1000).toISOString() : null,
        lastDailyVol: lastVol,
        queryTsUtc: r.timestampUtc,
      };
      console.log(
        `YF ${sym.padEnd(13)} | px=${String(m.regularMarketPrice ?? "n/a").padStart(10)} | vol=${String(lastVol ?? "n/a").padStart(10)} | exch=${String(m.exchangeName ?? "").padEnd(6)} | t=${yfResults[sym] && (yfResults[sym] as Record<string, unknown>).timeUtc}`
      );
    } else {
      yfResults[sym] = { status: r.status, ok: false, error: r.error, snippet: r.text.slice(0, 120) };
      console.log(`YF ${sym.padEnd(13)} | HTTP ${r.status}`);
    }
  }
  saveJson("c-yahoo-futures-quotes.json", yfResults);

  // 2. Synchronized Coinbase Spot BTC-USD / ETH-USD and Coinbase CDE dated futures (BIT / ET) + BIP/ETP
  const cbIds = [
    "BTC-USD",
    "ETH-USD",
    "BIT-24DEC26-CDE",
    "BIT-29JAN27-CDE",
    "BIT-26FEB27-CDE",
    "ET-24DEC26-CDE",
    "ET-29JAN27-CDE",
    "BIP-20DEC30-CDE",
    "ETP-20DEC30-CDE",
  ];
  const cbResults: Record<string, unknown> = {};
  for (const id of cbIds) {
    const r = await politeFetch(`https://api.coinbase.com/api/v3/brokerage/market/products/${id}`);
    if (r.ok && r.json) {
      const p = r.json as Record<string, unknown>;
      const fpd = (p.future_product_details ?? {}) as Record<string, unknown>;
      cbResults[id] = {
        status: r.status,
        tsUtc: r.timestampUtc,
        price: p.price,
        volume_24h: p.volume_24h,
        contract_expiry: fpd.contract_expiry ?? null,
        contract_size: fpd.contract_size ?? null,
        overnight_margin_rate: fpd.overnight_margin_rate ?? null,
        perpetual_details: fpd.perpetual_details ?? null,
      };
      console.log(
        `CB ${id.padEnd(18)} | px=${String(p.price).padStart(10)} | vol24h=${String(p.volume_24h).padStart(12)} | exp=${String(fpd.contract_expiry ?? "spot").slice(0, 10)}`
      );
    } else {
      cbResults[id] = { status: r.status, ok: false };
      console.log(`CB ${id.padEnd(18)} | HTTP ${r.status}`);
    }
  }
  saveJson("c-coinbase-basis-quotes.json", cbResults);

  // 3. Check public Cboe VIX futures settlement / historical CSVs (Cboe publishes official VIX futures historical CSVs publicly)
  const extraUrls = [
    { name: "ibkr_futures_comm", url: "https://www.interactivebrokers.com/en/pricing/commissions-futures.php" },
    { name: "ibkr_margin_rates", url: "https://www.interactivebrokers.com/en/trading/margin-rates.php" },
    { name: "cboe_vix_hist_index", url: "https://www.cboe.com/us/futures/market_statistics/historical_data/" },
    { name: "cboe_vix_dec26_csv", url: "https://cdn.cboe.com/data/us/futures/market_statistics/historical_data/VX/VX_2026-12-16.csv" },
    { name: "cboe_vix_jan27_csv", url: "https://cdn.cboe.com/data/us/futures/market_statistics/historical_data/VX/VX_2027-01-20.csv" },
    { name: "cboe_vxm_dec26_csv", url: "https://cdn.cboe.com/data/us/futures/market_statistics/historical_data/VXM/VXM_2026-12-16.csv" },
    { name: "nyfed_effr_latest", url: "https://markets.newyorkfed.org/api/rates/unsecured/effr/last/1.json" },
    { name: "nyfed_sofr_latest", url: "https://markets.newyorkfed.org/api/rates/secured/sofr/last/1.json" },
  ];
  const extraOut: Record<string, unknown> = {};
  for (const x of extraUrls) {
    const r = await politeFetch(x.url);
    const lines = r.text.trim().split(/\r?\n/);
    extraOut[x.name] = {
      url: x.url,
      status: r.status,
      ok: r.ok,
      bytes: r.text.length,
      lineCount: lines.length,
      head: lines.slice(0, 3),
      tail: lines.slice(-3),
    };
    console.log(`EXTRA ${x.name.padEnd(20)} | HTTP ${r.status} | bytes=${String(r.text.length).padStart(7)} | lines=${lines.length}`);
  }
  saveJson("c-extra-sources.json", extraOut);

  logProgress("probe_c_done", `reqs_${getRequestCount()}`);
  console.log(`\nDone probe C. Total requests so far: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_c_error", String(err));
  process.exit(1);
});
