import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe4_small_regulated", "started");
  const results: Record<string, unknown> = {};

  // 1. PredictIt live public marketdata
  const piAll = await politeFetch("https://www.predictit.org/api/marketdata/all/");
  const piCftc = await politeFetch("https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizations/66541");
  const piTerms = await politeFetch("https://www.predictit.org/terms-and-conditions");

  let piSummary: any = { status: piAll.status, ts: piAll.timestampUtc };
  if (piAll.ok && (piAll.json as any)?.markets) {
    const mkts = (piAll.json as any).markets as any[];
    const contracts = mkts.flatMap((m: any) => (m.contracts ?? []).map((c: any) => ({ marketId: m.id, marketName: m.name, ...c })));
    const twoSided = contracts.filter((c: any) => c.bestBuyYesCost != null && c.bestSellYesCost != null);
    const spreads = twoSided.map((c: any) => +(c.bestBuyYesCost - c.bestSellYesCost).toFixed(4)).sort((a: number, b: number) => a - b);
    piSummary = {
      status: piAll.status,
      ts: piAll.timestampUtc,
      total_markets: mkts.length,
      total_contracts: contracts.length,
      two_sided_contracts: twoSided.length,
      spread_p25: spreads[Math.floor(spreads.length * 0.25)],
      spread_median: spreads[Math.floor(spreads.length * 0.5)],
      spread_p75: spreads[Math.floor(spreads.length * 0.75)],
      top_markets_sample: mkts.slice(0, 15).map((m: any) => ({
        id: m.id,
        name: m.name,
        shortName: m.shortName,
        status: m.status,
        contracts: (m.contracts ?? []).slice(0, 4).map((c: any) => ({
          id: c.id,
          name: c.name,
          lastTradePrice: c.lastTradePrice,
          bestBuyYesCost: c.bestBuyYesCost,
          bestBuyNoCost: c.bestBuyNoCost,
          bestSellYesCost: c.bestSellYesCost,
          bestSellNoCost: c.bestSellNoCost,
        })),
      })),
    };
  }
  results.predictit = piSummary;
  results.predictit_cftc_66541 = {
    status: piCftc.status,
    ts: piCftc.timestampUtc,
    preview: piCftc.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1500),
  };
  results.predictit_terms = { status: piTerms.status, ts: piTerms.timestampUtc, bytes: piTerms.text.length };

  // 2. Iowa Electronic Markets (IEM)
  const iemCurrent = await politeFetch("https://iemweb.biz.uiowa.edu/markets/current-markets/");
  const iemPriceHist = await politeFetch("https://iemweb.biz.uiowa.edu/price-history/");
  const iemQuotes = await politeFetch("https://iemweb.biz.uiowa.edu/quotes/");
  const iemFaq = await politeFetch("https://iemweb.biz.uiowa.edu/faq/");
  results.iem = {
    current_markets: {
      status: iemCurrent.status,
      ts: iemCurrent.timestampUtc,
      text: iemCurrent.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 2000),
    },
    price_history: {
      status: iemPriceHist.status,
      ts: iemPriceHist.timestampUtc,
      text: iemPriceHist.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1500),
    },
    quotes: { status: iemQuotes.status, ts: iemQuotes.timestampUtc, preview: iemQuotes.text.slice(0, 400) },
    faq: {
      status: iemFaq.status,
      ts: iemFaq.timestampUtc,
      text: iemFaq.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1500),
    },
  };

  console.log(`PredictIt: status=${piAll.status} (${piSummary.total_markets ?? 0} mkts), CFTC=${piCftc.status}; IEM: current=${iemCurrent.status}, hist=${iemPriceHist.status}, quotes=${iemQuotes.status}`);

  saveJson("probe4-small-regulated.json", results);
  logProgress("probe4_small_regulated", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe4_small_regulated", `error_${e.message}`);
  process.exit(1);
});
