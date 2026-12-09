import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe1_us_exchanges", "started");
  const results: Record<string, unknown> = {};

  const urls: Array<{ key: string; url: string }> = [
    // Novig docs & possible public endpoints
    { key: "novig_docs", url: "https://docs.novig.com/" },
    { key: "novig_docs_llms", url: "https://docs.novig.com/llms.txt" },
    { key: "novig_public_markets", url: "https://api.novig.com/v3/public/catalog/markets" },
    { key: "novig_public_events", url: "https://api.novig.com/v3/public/catalog/events" },
    { key: "novig_public_sports", url: "https://api.novig.com/v3/public/catalog/sports" },
    { key: "novig_api_root", url: "https://api.novig.com/" },
    { key: "novig_graphql", url: "https://api.novig.com/nbx/v2/gm/markets" },
    // ProphetX docs & endpoints
    { key: "prophetx_docs", url: "https://docs.prophetx.co/" },
    { key: "prophetx_docs_llms", url: "https://docs.prophetx.co/llms.txt" },
    { key: "prophetx_tournaments", url: "https://api-ss-sandbox.betprophet.co/partner/mm/get_tournaments" },
    { key: "prophetx_prod_tournaments", url: "https://cash.api.prophetx.co/partner/affiliate/get_tournaments" },
    // Sporttrade
    { key: "sporttrade_home", url: "https://www.getsporttrade.com/" },
    { key: "sporttrade_api", url: "https://api.getsporttrade.com/" },
    // DKeX / Railbird / DraftKings Predictions
    { key: "railbird_home", url: "https://www.railbirdexchange.com/" },
    { key: "dk_predictions", url: "https://predictions.draftkings.com/en/" },
    { key: "dk_fee_doc", url: "https://myaccount.draftkings.com/documents/fee-disclosure?product=predict" },
    // Underdog Exchange (UDX / Aristotle)
    { key: "underdog_predict", url: "https://underdogsports.com/predict" },
    { key: "aristotle_home", url: "https://www.aristotleexchange.com/" },
    // Rothera (Robinhood)
    { key: "rothera_home", url: "https://www.rothera.io/" },
    { key: "rothera_faq", url: "https://www.rothera.io/faq" },
    // CME Event Contracts / FanDuel Predicts
    { key: "fanduel_predicts", url: "https://www.fanduel.com/predicts" },
    { key: "cme_event_contracts", url: "https://www.cmegroup.com/markets/event-contracts.html" },
  ];

  for (const item of urls) {
    const res = await politeFetch(item.url);
    results[item.key] = {
      url: item.url,
      finalUrl: res.finalUrl,
      status: res.status,
      timestampUtc: res.timestampUtc,
      latencyMs: res.latencyMs,
      contentType: res.contentType,
      bytes: res.text.length,
      jsonPreview: res.json ? JSON.stringify(res.json).slice(0, 1000) : null,
      textPreview: res.text.slice(0, 1200).replace(/\s+/g, " "),
      error: res.error ?? null,
    };
    console.log(`[${res.status}] ${item.key} (${res.text.length}B) ${res.error ?? ""}`);
  }

  saveJson("probe1-us-exchanges.json", results);
  logProgress("probe1_us_exchanges", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe1_us_exchanges", `error_${e.message}`);
  process.exit(1);
});
