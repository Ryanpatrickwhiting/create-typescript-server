import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

interface KalshiSeries {
  ticker: string;
  title: string;
  frequency?: string;
  category?: string;
  tags?: string[];
  volume_fp?: string;
  fee_type?: string;
  fee_multiplier?: number;
  settlement_sources?: Array<{ name?: string; url?: string }>;
  contract_terms_url?: string;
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
  yes_bid_dollars?: string;
  yes_ask_dollars?: string;
  last_price_dollars?: string;
  volume_fp?: string;
  volume_24h_fp?: string;
  open_interest_fp?: string;
  rules_primary?: string;
  strike_type?: string;
  floor_strike?: number;
  cap_strike?: number;
}

async function main() {
  logProgress("probe_b_fix_start", `reqs_${getRequestCount()}`);
  const matched = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "b-kalshi-series-matched.json"), "utf8")
  ) as KalshiSeries[];

  // Filter strictly to Financials/Economics price/level series (drop unrelated elections/AAA gas/politics)
  const priceSeries = matched.filter((s) => {
    const cat = s.category ?? "";
    if (!/Financials|Economics|Commodities/i.test(cat)) return false;
    if (/AAAGAS|JETFUEL|OILPROD|SPRUSE|GOLDMAN|GOLDCARD|SP500INDEXREMOVE|NDXREMOVE/i.test(s.ticker)) return false;
    return true;
  });

  priceSeries.sort((a, b) => Number(b.volume_fp ?? 0) - Number(a.volume_fp ?? 0));

  console.log(`Filtered Financials/Economics price series: ${priceSeries.length}`);
  console.log("\nTop 45 by lifetime volume_fp:");
  for (const s of priceSeries.slice(0, 45)) {
    const vol = Number(s.volume_fp ?? 0);
    const srcs = (s.settlement_sources ?? []).map((x) => x.name ?? x.url ?? "").join("; ");
    console.log(
      `${s.ticker.padEnd(20)} | freq=${String(s.frequency ?? "").padEnd(11)} | vol=${Math.round(vol).toLocaleString("en-US").padStart(14)} | fee=${s.fee_type}/${s.fee_multiplier} | ${s.title?.slice(0, 42).padEnd(42)} | src=${srcs.slice(0, 45)}`
    );
  }

  // Pick top daily & weekly (and monthly for rates/gold/oil if relevant) non-15m/non-hourly series with lifetime vol >= 100k
  const dailyWeekly = priceSeries.filter((s) => {
    const freq = (s.frequency ?? "").toLowerCase();
    if (/15M|HOURLY|1H$/i.test(s.ticker) || freq === "fifteen_min" || freq === "hourly") return false;
    return Number(s.volume_fp ?? 0) >= 50000;
  });

  console.log(`\nChecking open markets for ${Math.min(dailyWeekly.length, 32)} high-volume daily/weekly/monthly series:`);
  const summary: Record<string, unknown> = {};
  for (const s of dailyWeekly.slice(0, 32)) {
    const mRes = await politeFetch(
      `https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${encodeURIComponent(s.ticker)}&status=open&limit=100`
    );
    const markets = ((mRes.json as { markets?: KalshiMarket[] })?.markets ?? []);
    let vol24h = 0;
    let totalVol = 0;
    let oi = 0;
    let twoSided = 0;
    const spreads: number[] = [];
    const nearMidSpreads: number[] = [];
    for (const m of markets) {
      vol24h += Number(m.volume_24h_fp ?? 0);
      totalVol += Number(m.volume_fp ?? 0);
      oi += Number(m.open_interest_fp ?? 0);
      const bid = Number(m.yes_bid_dollars ?? NaN);
      const ask = Number(m.yes_ask_dollars ?? NaN);
      if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask < 1 && ask >= bid) {
        twoSided++;
        const sp = ask - bid;
        spreads.push(sp);
        const mid = (bid + ask) / 2;
        if (mid >= 0.15 && mid <= 0.85) nearMidSpreads.push(sp);
      }
    }
    spreads.sort((a, b) => a - b);
    nearMidSpreads.sort((a, b) => a - b);
    const medSp = spreads.length ? spreads[Math.floor(spreads.length / 2)] : null;
    const medNearSp = nearMidSpreads.length ? nearMidSpreads[Math.floor(nearMidSpreads.length / 2)] : null;

    const top3 = markets
      .slice()
      .sort((a, b) => Number(b.volume_24h_fp ?? 0) - Number(a.volume_24h_fp ?? 0))
      .slice(0, 3)
      .map((m) => ({
        ticker: m.ticker,
        event_ticker: m.event_ticker,
        strike_type: m.strike_type,
        floor_strike: m.floor_strike,
        cap_strike: m.cap_strike,
        bid: m.yes_bid_dollars,
        ask: m.yes_ask_dollars,
        vol24h: m.volume_24h_fp,
        oi: m.open_interest_fp,
        close_time: m.close_time,
        rules_primary: m.rules_primary?.slice(0, 300),
      }));

    summary[s.ticker] = {
      title: s.title,
      frequency: s.frequency,
      lifetime_volume: Number(s.volume_fp ?? 0),
      fee_type: s.fee_type,
      fee_multiplier: s.fee_multiplier,
      settlement_sources: s.settlement_sources,
      contract_terms_url: s.contract_terms_url,
      open_markets: markets.length,
      two_sided: twoSided,
      vol_24h: vol24h,
      open_mkt_total_vol: totalVol,
      oi,
      median_spread: medSp,
      median_near_mid_spread: medNearSp,
      top3,
    };

    console.log(
      `${s.ticker.padEnd(18)} | freq=${String(s.frequency ?? "").padEnd(8)} | life=${String(Math.round(Number(s.volume_fp ?? 0))).padStart(10)} | open=${String(markets.length).padStart(3)} | 2s=${String(twoSided).padStart(3)} | v24h=${String(Math.round(vol24h)).padStart(8)} | oi=${String(Math.round(oi)).padStart(8)} | medSp=${medSp != null ? (medSp * 100).toFixed(1) + "c" : "n/a".padStart(5)} | midSp=${medNearSp != null ? (medNearSp * 100).toFixed(1) + "c" : "n/a".padStart(5)}`
    );
  }
  saveJson("b-kalshi-daily-weekly-detail.json", summary);

  // Also inspect Nasdaq option-chain actual rows + SPX/NDX/QQQ/FXE/FXY + check one settled Kalshi candlestick endpoint
  const optProbes = [
    { name: "nasdaq_SPY", url: "https://api.nasdaq.com/api/quote/SPY/option-chain?assetclass=etf&limit=15&money=at" },
    { name: "nasdaq_QQQ", url: "https://api.nasdaq.com/api/quote/QQQ/option-chain?assetclass=etf&limit=15&money=at" },
    { name: "nasdaq_GLD", url: "https://api.nasdaq.com/api/quote/GLD/option-chain?assetclass=etf&limit=15&money=at" },
    { name: "nasdaq_USO", url: "https://api.nasdaq.com/api/quote/USO/option-chain?assetclass=etf&limit=15&money=at" },
    { name: "nasdaq_TLT", url: "https://api.nasdaq.com/api/quote/TLT/option-chain?assetclass=etf&limit=15&money=at" },
    { name: "nasdaq_FXE", url: "https://api.nasdaq.com/api/quote/FXE/option-chain?assetclass=etf&limit=15&money=at" },
    { name: "nasdaq_SPX", url: "https://api.nasdaq.com/api/quote/SPX/option-chain?assetclass=index&limit=15&money=at" },
    { name: "nasdaq_NDX", url: "https://api.nasdaq.com/api/quote/NDX/option-chain?assetclass=index&limit=15&money=at" },
    { name: "nasdaq_robots", url: "https://www.nasdaq.com/robots.txt" },
  ];
  const optOut: Record<string, unknown> = {};
  for (const p of optProbes) {
    const r = await politeFetch(p.url);
    if (p.name === "nasdaq_robots") {
      optOut[p.name] = { status: r.status, text: r.text.slice(0, 1500) };
      console.log(`nasdaq_robots: HTTP ${r.status}, ${r.text.length} bytes`);
      continue;
    }
    const d = (r.json as { data?: { totalRecord?: number; lastTrade?: string; table?: { rows?: Array<Record<string, unknown>> } } })?.data;
    const rows = (d?.table?.rows ?? []).filter((row) => row.strike != null);
    optOut[p.name] = {
      url: p.url,
      status: r.status,
      totalRecord: d?.totalRecord,
      lastTrade: d?.lastTrade,
      nonNullRows: rows.length,
      sampleRows: rows.slice(0, 4),
    };
    console.log(
      `${p.name.padEnd(14)} | HTTP ${r.status} | total=${d?.totalRecord ?? 0} | rows=${rows.length} | lastTrade=${d?.lastTrade ?? "n/a"} | sample=${JSON.stringify(rows[0] ?? null).slice(0, 130)}`
    );
  }
  saveJson("b-nasdaq-options-detail.json", optOut);

  logProgress("probe_b_fix_done", `reqs_${getRequestCount()}`);
  console.log(`Done probe B fix. Total requests: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_b_fix_error", String(err));
  process.exit(1);
});
