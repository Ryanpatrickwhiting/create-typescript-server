import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_d_bn_hist_start", `reqs_${getRequestCount()}`);

  // Test Bitnomial historical funding-rates API with begin_time & limit & order=asc/desc!
  // Product IDs & base symbols from Bitnomial specs:
  // PBTCURZ50 (base_symbol=BTCUR, high volume $300.5M)
  // PBTCUCZ50 (base_symbol=BTCUC, product_id=5614)
  // PETHULZ50 (base_symbol=ETHUL)
  // PSOLUIZ50 (base_symbol=SOLUI)
  // NVDA-PERP (product_id=6925)
  const urls = [
    { name: "BTCUR_asc_earliest", url: "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&begin_time=2025-01-01T00:00:00Z&limit=1000&order=asc" },
    { name: "BTCUR_desc_latest", url: "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&begin_time=2026-11-01T00:00:00Z&limit=1000&order=desc" },
    { name: "BTCUC_asc_earliest", url: "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUC&begin_time=2025-01-01T00:00:00Z&limit=1000&order=asc" },
    { name: "ETHUL_asc_earliest", url: "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=ETHUL&begin_time=2025-01-01T00:00:00Z&limit=1000&order=asc" },
    { name: "SOLUI_asc_earliest", url: "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=SOLUI&begin_time=2025-01-01T00:00:00Z&limit=1000&order=asc" },
    { name: "NVDA_6925_asc", url: "https://bitnomial.com/exchange/api/v1/funding-rates/?product_id=6925&begin_time=2026-11-01T00:00:00Z&limit=1000&order=asc" },
    { name: "BTCUR_estimated", url: "https://bitnomial.com/exchange/api/v1/funding-rates/estimated/BTCUR" },
    { name: "BTCUC_price_chart", url: "https://bitnomial.com/exchange/api/web/charts/price/5614?begin_time=2026-05-01T00:00:00Z&end_time=now" },
    { name: "ALL_count_test", url: "https://bitnomial.com/exchange/api/v1/funding-rates/?begin_time=2026-12-01T00:00:00Z&limit=1000&order=desc" },
  ];

  const out: Record<string, unknown> = {};
  for (const t of urls) {
    const r = await politeFetch(t.url);
    if (r.ok && r.json) {
      if (Array.isArray(r.json)) {
        out[t.name] = {
          url: t.url,
          status: r.status,
          count: r.json.length,
          first: r.json[0],
          last: r.json[r.json.length - 1],
        };
        console.log(`${t.name.padEnd(20)} | HTTP ${r.status} | array len=${r.json.length}`);
      } else {
        const j = r.json as { data?: Array<Record<string, unknown>>; pagination?: Record<string, unknown> };
        const arr = j.data ?? [];
        // Count how many funding_rate != 0.0001 just to see variation (NOT computing returns!)
        const nonBaseline = arr.filter((x) => x.funding_rate !== 0.0001).length;
        const distinctRates = Array.from(new Set(arr.map((x) => x.funding_rate))).slice(0, 10);
        out[t.name] = {
          url: t.url,
          status: r.status,
          count: arr.length,
          pagination: j.pagination ?? null,
          nonBaselineCount: nonBaseline,
          distinctRatesSample: distinctRates,
          first3: arr.slice(0, 3),
          last3: arr.slice(-3),
          rawIfNoData: !j.data ? j : undefined,
        };
        console.log(
          `${t.name.padEnd(20)} | HTTP ${r.status} | len=${String(arr.length).padStart(4)} | non0.0001=${String(nonBaseline).padStart(4)} | first=${arr[0]?.interval_start} | last=${arr[arr.length - 1]?.interval_start} | cursor=${j.pagination?.cursor ? "YES" : "no"}`
        );
      }
    } else {
      out[t.name] = { url: t.url, status: r.status, err: r.text.slice(0, 300) };
      console.log(`${t.name.padEnd(20)} | HTTP ${r.status} | ${r.text.slice(0, 120)}`);
    }
  }

  // Follow pagination cursor once on BTCUR_asc_earliest if cursor exists (just to verify total rows & pages!)
  const btcur = out.BTCUR_asc_earliest as { pagination?: { cursor?: string }; count?: number } | undefined;
  if (btcur?.pagination?.cursor) {
    const r2 = await politeFetch(
      `https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&begin_time=2025-01-01T00:00:00Z&limit=1000&order=asc&cursor=${encodeURIComponent(btcur.pagination.cursor)}`
    );
    const j2 = r2.json as { data?: Array<Record<string, unknown>>; pagination?: Record<string, unknown> };
    out.BTCUR_page2 = {
      status: r2.status,
      count: j2?.data?.length ?? 0,
      first: j2?.data?.[0] ?? null,
      last: j2?.data?.[j2.data.length - 1] ?? null,
      pagination: j2?.pagination ?? null,
    };
    console.log(
      `BTCUR_page2          | HTTP ${r2.status} | len=${j2?.data?.length ?? 0} | first=${j2?.data?.[0]?.interval_start} | last=${j2?.data?.[j2.data.length - 1]?.interval_start}`
    );
  }

  saveJson("d-bitnomial-history-verified.json", out);
  logProgress("probe_d_bn_hist_done", `reqs_${getRequestCount()}`);
  console.log(`\nDone Bitnomial history check. Total requests: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_d_bn_hist_error", String(err));
  process.exit(1);
});
