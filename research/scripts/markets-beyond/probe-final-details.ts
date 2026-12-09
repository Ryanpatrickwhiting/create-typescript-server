import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_final_details", "started");
  const out: Record<string, unknown> = {};

  // 1. Kalshi 2028 Presidential Winner tickers (to compare vs PredictIt #8171 and Manifold)
  const kPres = await politeFetch("https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXPRESPERSON&status=open&limit=50");
  const presList = Array.isArray((kPres.json as any)?.markets)
    ? (kPres.json as any).markets
        .filter((m: any) => /Vance|Newsom|Ossoff|Rubio|DeSantis|Buttigieg|Shapiro/i.test(m.yes_sub_title ?? ""))
        .map((m: any) => ({
          ticker: m.ticker,
          yes_sub_title: m.yes_sub_title,
          yes_bid: m.yes_bid_dollars ?? m.yes_bid,
          yes_ask: m.yes_ask_dollars ?? m.yes_ask,
          vol24h: m.volume_24h_fp ?? m.volume_24h,
        }))
    : [];
  out.kalshi_2028_pres = { ts: kPres.timestampUtc, matched: presList };
  console.log("Kalshi 2028 Pres:", presList.map((x: any) => `${x.yes_sub_title}:${x.yes_bid}/${x.yes_ask}`).join(", "));

  // 2. Compare Kalshi 2028 Pres Party (KXPRESPARTY-2028-D / -R) vs PredictIt #8181 live!
  const [pi8181, kPartyD, kPartyR] = await Promise.all([
    politeFetch("https://www.predictit.org/api/marketdata/markets/8181"),
    politeFetch("https://api.elections.kalshi.com/trade-api/v2/markets/KXPRESPARTY-2028-D"),
    // sequential on same host handled by politeFetch, wait - let's fetch kPartyR after!
    Promise.resolve(null),
  ]);
  const kPartyRRes = await politeFetch("https://api.elections.kalshi.com/trade-api/v2/markets/KXPRESPARTY-2028-R");
  out.party_2028_compare = {
    ts: pi8181.timestampUtc,
    pi8181: (pi8181.json as any)?.contracts?.map((c: any) => ({
      name: c.name,
      buyY: c.bestBuyYesCost,
      buyN: c.bestBuyNoCost,
      sellY: c.bestSellYesCost,
    })),
    kPartyD: (kPartyD.json as any)?.market
      ? {
          ticker: (kPartyD.json as any).market.ticker,
          bid: (kPartyD.json as any).market.yes_bid_dollars,
          ask: (kPartyD.json as any).market.yes_ask_dollars,
        }
      : null,
    kPartyR: (kPartyRRes.json as any)?.market
      ? {
          ticker: (kPartyRRes.json as any).market.ticker,
          bid: (kPartyRRes.json as any).market.yes_bid_dollars,
          ask: (kPartyRRes.json as any).market.yes_ask_dollars,
        }
      : null,
  };

  // 3. Inspect Novig CDN 2026-12-08 markets.csv summary (already confirmed 9.98 MB; parse aggregate volume/counts ONLY, do not score PnL!)
  const novigMktsCsv = await politeFetch("https://data.novig.com/reporting/trade-data/2026-12-08/markets.csv");
  if (novigMktsCsv.ok) {
    const lines = novigMktsCsv.text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const header = lines[0];
    const cols = header.split(",");
    const volIdx = cols.findIndex((c) => /volume/i.test(c));
    const typeIdx = cols.findIndex((c) => /marketType|contractSeries/i.test(c));
    let totalVol = 0;
    const byType: Record<string, { count: number; vol: number }> = {};
    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(",");
      const v = volIdx >= 0 ? Number(parts[volIdx]) : 0;
      const t = typeIdx >= 0 ? parts[typeIdx] : "unknown";
      if (Number.isFinite(v)) totalVol += v;
      if (!byType[t]) byType[t] = { count: 0, vol: 0 };
      byType[t].count += 1;
      if (Number.isFinite(v)) byType[t].vol += v;
    }
    const topTypes = Object.entries(byType)
      .sort((a, b) => b[1].vol - a[1].vol)
      .slice(0, 12);
    out.novig_cdn_2026_12_08_markets = {
      ts: novigMktsCsv.timestampUtc,
      rows: lines.length - 1,
      header,
      sample_rows: lines.slice(1, 6),
      total_volume_sum: Math.round(totalVol),
      top_types_by_vol: topTypes,
    };
    console.log(`Novig 2026-12-08 markets.csv: rows=${lines.length - 1}, header=${header}, totalVol=${Math.round(totalVol)}`);
  }

  // 4. Inspect GJO HTML snippet around "Will " or "question"
  const gjo = await politeFetch("https://www.gjopen.com/questions");
  const idx = gjo.text.indexOf("question-row");
  const idx2 = gjo.text.indexOf("Will ");
  out.gjo_html_inspect = {
    status: gjo.status,
    ts: gjo.timestampUtc,
    idx_question_row: idx,
    idx_will: idx2,
    snippet_will: idx2 >= 0 ? gjo.text.slice(Math.max(0, idx2 - 200), idx2 + 1200).replace(/\s+/g, " ") : null,
  };

  saveJson("probe-final-details.json", out);
  logProgress("probe_final_details", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_final_details", `error_${e.message}`);
  process.exit(1);
});
