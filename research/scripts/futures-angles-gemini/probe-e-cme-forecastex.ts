import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_e_start", `reqs_${getRequestCount()}`);

  // 1. Probe ForecastEx public website, API, daily market data / trade reports, and product listings
  const fxUrls = [
    "https://forecastex.com/",
    "https://forecastex.com/markets/",
    "https://forecastex.com/market-data/",
    "https://forecastex.com/rules/",
    "https://api.forecastex.com/",
    "https://api.forecastex.com/v1/markets",
    "https://forecastex.com/api/markets",
    "https://forecastex.com/sitemap.xml",
    "https://forecastex.com/robots.txt",
    // Known IBKR / ForecastEx public daily data / settlement endpoints (from ForecastEx website)
    "https://forecastex.com/market-data/daily-market-data/",
    "https://forecastex.com/market-data/historical-data/",
    "https://forecastex.com/assets/",
    "https://cdn.forecastex.com/",
  ];

  const fxOut: Record<string, unknown> = {};
  for (const u of fxUrls) {
    const r = await politeFetch(u);
    // Extract interesting links or API hints from HTML/XML
    const links: string[] = [];
    if (r.ok && r.text) {
      const matches = r.text.match(/https?:\/\/[^\s"'<>]+(?:csv|json|zip|pdf|market-data|api|settlement|rulebook)[^\s"'<>]*/gi) ?? [];
      for (const m of matches.slice(0, 20)) links.push(m);
    }
    fxOut[u] = {
      status: r.status,
      ok: r.ok,
      finalUrl: r.finalUrl,
      bytes: r.text.length,
      contentType: r.contentType,
      links: Array.from(new Set(links)),
      snippet: r.text.slice(0, 400),
    };
    console.log(`FX ${u.padEnd(55)} | HTTP ${r.status} | bytes=${String(r.text.length).padStart(7)} | links=${links.length}`);
  }
  saveJson("e-forecastex-discovery.json", fxOut);

  // 2. Check CME Event Contracts public pages & CFTC/rulebook specs (respecting CME data notice: NO scraping of CME quote APIs!)
  const cmeUrls = [
    "https://www.cmegroup.com/markets/event-contracts.html",
    "https://www.cmegroup.com/content/dam/cmegroup/rulebook/CME/I/23/23.pdf",
    "https://www.cmegroup.com/content/dam/cmegroup/notices/clearing/2023/12/Chadv23-364.pdf",
    "https://www.fanduel.com/predicts",
    "https://www.cftc.gov/MarketReports/index.htm",
    // Check if Yahoo Finance has any CME Event Contract tickers (e.g. EC=F? No, EC is Euro FX)
    "https://query1.finance.yahoo.com/v8/finance/chart/ES=F?range=1d&interval=1m",
    "https://query1.finance.yahoo.com/v8/finance/chart/GC=F?range=1d&interval=1m",
    "https://query1.finance.yahoo.com/v8/finance/chart/CL=F?range=1d&interval=1m",
  ];
  const cmeOut: Record<string, unknown> = {};
  for (const u of cmeUrls) {
    const r = await politeFetch(u);
    let extra: Record<string, unknown> = {};
    if (u.includes("finance.yahoo.com") && r.ok && r.json) {
      const r0 = (r.json as { chart?: { result?: Array<{ meta?: Record<string, unknown>; timestamp?: number[] }> } })?.chart?.result?.[0];
      extra = {
        symbol: r0?.meta?.symbol,
        regularMarketPrice: r0?.meta?.regularMarketPrice,
        regularMarketTime: r0?.meta?.regularMarketTime ? new Date(Number(r0.meta.regularMarketTime) * 1000).toISOString() : null,
        bars1m: r0?.timestamp?.length ?? 0,
      };
    }
    cmeOut[u] = {
      status: r.status,
      ok: r.ok,
      finalUrl: r.finalUrl,
      bytes: r.text.length,
      contentType: r.contentType,
      extra,
      snippet: !u.endsWith(".pdf") ? r.text.slice(0, 350) : "(PDF binary)",
    };
    console.log(`CME ${u.slice(0, 62).padEnd(62)} | HTTP ${r.status} | bytes=${String(r.text.length).padStart(7)} | ${JSON.stringify(extra)}`);
  }
  saveJson("e-cme-event-discovery.json", cmeOut);

  logProgress("probe_e_done", `reqs_${getRequestCount()}`);
  console.log(`\nDone probe E. Total requests so far: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_e_error", String(err));
  process.exit(1);
});
