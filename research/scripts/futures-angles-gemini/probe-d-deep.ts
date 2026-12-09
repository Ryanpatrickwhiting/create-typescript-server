import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_d_deep_start", `reqs_${getRequestCount()}`);

  // 1. Inspect Bitnomial funding-rates pagination & error message + API docs
  const rFr = await politeFetch("https://bitnomial.com/exchange/api/v1/funding-rates/");
  const frJson = rFr.json as { pagination?: Record<string, unknown>; data?: Array<Record<string, unknown>> };
  console.log("Bitnomial /funding-rates/ pagination:", JSON.stringify(frJson?.pagination));
  console.log("Bitnomial data_len:", frJson?.data?.length);

  const rBad = await politeFetch("https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=PBTC&limit=500");
  console.log("Bitnomial 400 body:", rBad.text);

  const rDocs = await politeFetch("https://bitnomial.com/docs/exchange/api/");
  // Look for funding-rates, ohlc, candles, settlement, pagination params in docs HTML/JS
  const docMatches = rDocs.text.match(/funding[-_]?rates[^"'<>]{0,250}|\/exchange\/api\/v1\/[a-zA-Z0-9_\-\/{}?&=]+|pagination[^"'<>]{0,200}|next_cursor|cursor|product_id|interval_start|settlement/gi) ?? [];
  const uniqueDocMatches = Array.from(new Set(docMatches)).slice(0, 80);
  console.log("Bitnomial API doc matches:", uniqueDocMatches.slice(0, 25));

  // If pagination has a cursor/next link, follow 3 pages and also test filtering by product_id (find PBTCURZ50 product_id first)
  const rSpecs = await politeFetch("https://bitnomial.com/exchange/api/v1/prod/product/specs/?active=true");
  const specs = (rSpecs.json as Array<Record<string, unknown>>) ?? [];
  const perpSpecs = specs.filter((s) => String(s.type ?? "").includes("perpetual"));
  const pbtc = perpSpecs.find((s) => String(s.symbol ?? "").includes("PBTC"));
  const peth = perpSpecs.find((s) => String(s.symbol ?? "").includes("PETH"));
  const nvda = perpSpecs.find((s) => String(s.symbol ?? "").includes("NVDA"));
  console.log("Bitnomial PBTC spec:", JSON.stringify({ product_id: pbtc?.product_id, symbol: pbtc?.symbol, first_trading_day: pbtc?.first_trading_day, funding_interval_hours: pbtc?.funding_interval_hours }));
  console.log("Bitnomial PETH spec:", JSON.stringify({ product_id: peth?.product_id, symbol: peth?.symbol, first_trading_day: peth?.first_trading_day }));
  console.log("Bitnomial NVDA spec:", JSON.stringify({ product_id: nvda?.product_id, symbol: nvda?.symbol, first_trading_day: nvda?.first_trading_day }));

  const bnDeep: Record<string, unknown> = {
    defaultPagination: frJson?.pagination,
    badParamError: rBad.text,
    docMatches: uniqueDocMatches,
    perpCount: perpSpecs.length,
    samplePerpSpecs: [pbtc, peth, nvda],
  };

  // Test filtering by product_id and pagination params
  const pag = frJson?.pagination as Record<string, unknown> | undefined;
  const cursor = pag?.next_cursor ?? pag?.cursor ?? pag?.next ?? null;
  const testParams: string[] = [];
  if (pbtc?.product_id) {
    testParams.push(`?product_id=${pbtc.product_id}`);
    testParams.push(`?product_id=${pbtc.product_id}&max_results=100`);
    testParams.push(`?product_id=${pbtc.product_id}&limit=100`);
    testParams.push(`?product_id=${pbtc.product_id}&day=2026-11-01`);
    testParams.push(`?product_id=${pbtc.product_id}&start_date=2026-10-01&end_date=2026-12-09`);
  }
  if (cursor) {
    testParams.push(`?cursor=${encodeURIComponent(String(cursor))}`);
  }
  const bnParamResults: Record<string, unknown> = {};
  for (const qp of testParams) {
    const r = await politeFetch(`https://bitnomial.com/exchange/api/v1/funding-rates/${qp}`);
    const j = r.json as { pagination?: Record<string, unknown>; data?: Array<Record<string, unknown>> } | null;
    bnParamResults[qp] = {
      status: r.status,
      pagination: j?.pagination ?? null,
      len: j?.data?.length ?? 0,
      first: j?.data?.[0] ?? null,
      last: j?.data?.[j.data.length - 1] ?? null,
      err: !r.ok ? r.text.slice(0, 300) : undefined,
    };
    console.log(`BN param ${qp.padEnd(48)} | HTTP ${r.status} | len=${j?.data?.length ?? 0} | first=${j?.data?.[0]?.interval_start} | last=${j?.data?.[j.data.length - 1]?.interval_start} | pag=${JSON.stringify(j?.pagination)}`);
  }
  bnDeep.paramTests = bnParamResults;

  // Also check Bitnomial rulebook / exchange data download pages
  const bnDocUrls = [
    "https://bitnomial.com/exchange/rules/",
    "https://bitnomial.com/exchange/data/",
    "https://bitnomial.com/exchange/api/v1/market-data/",
    "https://bitnomial.com/exchange/api/v1/prod/product/specs/?base_symbol=PBTC",
  ];
  const bnExtraPages: Record<string, unknown> = {};
  for (const u of bnDocUrls) {
    const r = await politeFetch(u);
    const pdfLinks = Array.from(new Set(r.text.match(/https?:\/\/[^\s"'<>]+(?:\.pdf|funding|rulebook|settlement|csv)[^\s"'<>]*/gi) ?? [])).slice(0, 20);
    bnExtraPages[u] = { status: r.status, bytes: r.text.length, pdfLinks, snippet: r.text.slice(0, 300) };
    console.log(`BN page ${u.padEnd(55)} | HTTP ${r.status} | bytes=${r.text.length} | pdfLinks=${pdfLinks.length}`);
  }
  bnDeep.extraPages = bnExtraPages;
  saveJson("d-bitnomial-deep.json", bnDeep);

  // 2. Coinbase: check earliest ONE_MINUTE candles for BIP-20DEC30-CDE (July 2025!) & check max candle limit (350 vs 300) & check Coinbase Derivatives public rulebook / daily bulletin pages
  const july2025Start = Math.floor(new Date("2025-07-19T00:00:00Z").getTime() / 1000);
  const july2025End = july2025Start + 300 * 60; // 5 hours = 300 1m candles
  const rOld1m = await politeFetch(
    `https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE/candles?start=${july2025Start}&end=${july2025End}&granularity=ONE_MINUTE`
  );
  const old1mCandles = ((rOld1m.json as { candles?: unknown[] })?.candles ?? []);

  // Test 350 vs 360 candles max limit
  const nowSec = Math.floor(Date.now() / 1000);
  const r350 = await politeFetch(
    `https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE/candles?start=${nowSec - 350 * 60}&end=${nowSec}&granularity=ONE_MINUTE`
  );
  const r360 = await politeFetch(
    `https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE/candles?start=${nowSec - 360 * 60}&end=${nowSec}&granularity=ONE_MINUTE`
  );

  // Also test spot BTC-USD 1m candles in July 2025
  const rSpotOld1m = await politeFetch(
    `https://api.coinbase.com/api/v3/brokerage/market/products/BTC-USD/candles?start=${july2025Start}&end=${july2025End}&granularity=ONE_MINUTE`
  );
  const spotOld1m = ((rSpotOld1m.json as { candles?: unknown[] })?.candles ?? []);

  // Also check Coinbase Derivatives public web pages for rulebook & daily settlement/bulletin links
  const cbPages = [
    "https://www.coinbase.com/derivatives",
    "https://www.coinbase.com/derivatives/market-references",
    "https://www.coinbase.com/derivatives/perpetual-style-futures",
    "https://www.coinbase.com/derivatives/products",
  ];
  const cbPageOut: Record<string, unknown> = {};
  for (const u of cbPages) {
    const r = await politeFetch(u);
    const links = Array.from(new Set(r.text.match(/https?:\/\/[^\s"'<>]+(?:\.pdf|rulebook|settlement|bulletin|funding|cftc)[^\s"'<>]*/gi) ?? [])).slice(0, 25);
    cbPageOut[u] = { status: r.status, bytes: r.text.length, links, snippet: r.text.slice(0, 350) };
    console.log(`CB page ${u.padEnd(55)} | HTTP ${r.status} | bytes=${r.text.length} | links=${links.length}`);
  }

  // Pull live funding_rate directly from the already saved endpoint checks for BIP, ETP, SLP
  const prevEp = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "d-coinbase-endpoint-checks.json"), "utf8")) as Record<string, { json?: { future_product_details?: Record<string, unknown>; price?: string } }>;
  const liveRates: Record<string, unknown> = {};
  for (const id of ["BIP-20DEC30-CDE", "ETP-20DEC30-CDE", "SLP-20DEC30-CDE"]) {
    const u = `https://api.coinbase.com/api/v3/brokerage/market/products/${id}`;
    const fpd = prevEp[u]?.json?.future_product_details;
    liveRates[id] = {
      price: prevEp[u]?.json?.price,
      index_price: fpd?.index_price,
      funding_rate: fpd?.funding_rate,
      funding_time: fpd?.funding_time,
      funding_interval: fpd?.funding_interval,
      settlement_price: fpd?.settlement_price,
    };
  }
  console.log("Live Coinbase CDE rates from saved JSON:", JSON.stringify(liveRates, null, 2));
  console.log(`July 2025 1m candles: BIP=${old1mCandles.length} (HTTP ${rOld1m.status}), BTC-USD=${spotOld1m.length} (HTTP ${rSpotOld1m.status})`);
  console.log(`Candle limit test: 350m -> HTTP ${r350.status} (len=${((r350.json as { candles?: unknown[] })?.candles ?? []).length}), 360m -> HTTP ${r360.status}`);

  saveJson("d-coinbase-deep.json", {
    liveRates,
    july2025Bip1m: { status: rOld1m.status, count: old1mCandles.length, sample: old1mCandles.slice(0, 2) },
    july2025Spot1m: { status: rSpotOld1m.status, count: spotOld1m.length, sample: spotOld1m.slice(0, 2) },
    limit350: { status: r350.status, count: ((r350.json as { candles?: unknown[] })?.candles ?? []).length },
    limit360: { status: r360.status, err: r360.text.slice(0, 200) },
    cbPageOut,
  });

  logProgress("probe_d_deep_done", `reqs_${getRequestCount()}`);
  console.log(`Done probe D deep. Total requests: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_d_deep_error", String(err));
  process.exit(1);
});
