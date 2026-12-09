import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_forecasting_live", "started");
  const results: Record<string, unknown> = {};

  // 1. Inspect Metaculus /api/posts/41141/ raw JSON AND check if community prediction is present!
  const mcPost = await politeFetch("https://www.metaculus.com/api/posts/41141/");
  const mcPost2 = await politeFetch("https://www.metaculus.com/api/posts/41138/");
  const mcPost3 = await politeFetch("https://www.metaculus.com/api/posts/40966/");

  function extractMcProb(j: any): unknown {
    if (!j || typeof j !== "object") return null;
    const q = j.question ?? j;
    return {
      title: j.title,
      status: j.status,
      nr_forecasters: j.nr_forecasters,
      forecasts_count: j.forecasts_count,
      question_keys: q ? Object.keys(q) : [],
      aggregations_keys: q?.aggregations ? Object.keys(q.aggregations) : [],
      recency_weighted_latest: q?.aggregations?.recency_weighted?.latest ?? null,
      unweighted_latest: q?.aggregations?.unweighted?.latest ?? null,
      metaculus_pred_latest: q?.aggregations?.metaculus_prediction?.latest ?? null,
      cp_reveal_time: q?.cp_reveal_time ?? null,
    };
  }
  results.metaculus_post_inspect = {
    post_41141: { status: mcPost.status, ts: mcPost.timestampUtc, extracted: extractMcProb(mcPost.json) },
    post_41138: { status: mcPost2.status, ts: mcPost2.timestampUtc, extracted: extractMcProb(mcPost2.json) },
    post_40966: { status: mcPost3.status, ts: mcPost3.timestampUtc, extracted: extractMcProb(mcPost3.json) },
  };
  console.log("Metaculus #41141:", JSON.stringify((results.metaculus_post_inspect as any).post_41141.extracted));

  // 2. Inspect Good Judgment Open HTML links & percentages
  const gjoHtml = await politeFetch("https://www.gjopen.com/questions");
  const gjoMatches: any[] = [];
  if (gjoHtml.ok) {
    // Look for question titles in HTML
    const hrefRegex = /href="\/questions\/(\d+-[a-z0-9-]+)"[^>]*>([^<]{10,200})</gi;
    let m: RegExpExecArray | null;
    const seen = new Set<string>();
    while ((m = hrefRegex.exec(gjoHtml.text)) !== null) {
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      // grab 600 chars after the link to look for percentages
      const snippet = gjoHtml.text.slice(m.index, m.index + 900).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      const pcts = [...snippet.matchAll(/\b\d{1,3}%\b/g)].map((x) => x[0]);
      gjoMatches.push({ slug: m[1], title: m[2].trim(), pcts: pcts.slice(0, 6) });
      if (gjoMatches.length >= 12) break;
    }
  }
  results.gjo_questions = { status: gjoHtml.status, ts: gjoHtml.timestampUtc, count: gjoMatches.length, sample: gjoMatches };
  console.log(`GJO extracted questions: ${gjoMatches.length}`);
  for (const g of gjoMatches.slice(0, 5)) console.log(`  GJO: ${g.title} -> ${g.pcts.join(",")}`);

  // 3. Live Manifold vs Kalshi comparison on matched open questions
  const manifoldKalshiPairs: Array<{ label: string; manifoldQuery: string; kalshiTicker: string }> = [
    { label: "2028 Pres Winner: JD Vance", manifoldQuery: "Will JD Vance win the 2028 US Presidential Election", kalshiTicker: "KXPRESPERSON-28-JDV" },
    { label: "2028 Rep Nom: JD Vance", manifoldQuery: "JD Vance 2028 Republican presidential nominee", kalshiTicker: "KXPRESNOMR-28-JDV" },
    { label: "2028 Rep Nom: Marco Rubio", manifoldQuery: "Marco Rubio 2028 Republican", kalshiTicker: "KXPRESNOMR-28-MR" },
    { label: "2028 Dem Nom: Gavin Newsom", manifoldQuery: "Gavin Newsom 2028 Democratic", kalshiTicker: "KXPRESNOMD-28-GN" },
    { label: "US buys Greenland before 2027", manifoldQuery: "Greenland 2027", kalshiTicker: "KXGREENLAND-29-27" },
    { label: "US buys Greenland before 2029", manifoldQuery: "Greenland 2029", kalshiTicker: "KXGREENLAND-29" },
    { label: "Dec 2026 FOMC Hike 25 bps", manifoldQuery: "December 2026 FOMC Fed rate", kalshiTicker: "KXFEDDECISION-26DEC-H25" },
    { label: "Ukraine ceasefire before 2027", manifoldQuery: "Ukraine ceasefire 2026", kalshiTicker: "KXUKRCEASE-27JAN01" },
    { label: "OpenAI IPO in 2026", manifoldQuery: "OpenAI IPO 2026", kalshiTicker: "KXIPOOPENAI-27JAN01" },
  ];

  // Also search Kalshi for actual open tickers for Greenland, 2028 Pres, FOMC, Netanyahu, OpenAI
  const kCheckTickers = [
    "KXGREENLAND-29-27",
    "KXGREENLAND-29",
    "KXPRESNOMR-28-JDV",
    "KXPRESNOMR-28-MR",
    "KXPRESNOMD-28-GN",
    "KXPRESNOMD-28-PB",
    "KXFEDDECISION-26DEC-H25",
    "KXFEDDECISION-26DEC-H26",
  ];
  const kLiveMap: Record<string, any> = {};
  for (const t of kCheckTickers) {
    const r = await politeFetch(`https://api.elections.kalshi.com/trade-api/v2/markets/${t}`);
    if (r.ok && (r.json as any)?.market) {
      const m = (r.json as any).market;
      kLiveMap[t] = {
        ts: r.timestampUtc,
        title: m.title,
        yes_sub_title: m.yes_sub_title,
        status: m.status,
        yes_bid: m.yes_bid_dollars ?? m.yes_bid,
        yes_ask: m.yes_ask_dollars ?? m.yes_ask,
        volume_24h: m.volume_24h_fp ?? m.volume_24h,
        open_interest: m.open_interest_fp ?? m.open_interest,
      };
    }
  }

  // Query Manifold top binary markets for each of those specific topics
  const mfMatches: any[] = [];
  for (const q of [
    "JD Vance 2028 Republican nominee",
    "Marco Rubio 2028 Republican nominee",
    "Gavin Newsom 2028 Democratic nominee",
    "Pete Buttigieg 2028 Democratic nominee",
    "US buy Greenland",
    "Federal Reserve December 2026",
    "Trump finish second term",
  ]) {
    const r = await politeFetch(
      `https://api.manifold.markets/v0/search-markets?term=${encodeURIComponent(q)}&filter=open&contractType=BINARY&sort=liquidity&limit=3`
    );
    const arr = Array.isArray(r.json) ? (r.json as any[]) : [];
    mfMatches.push({
      query: q,
      ts: r.timestampUtc,
      top: arr.map((m: any) => ({
        id: m.id,
        question: m.question,
        probability: m.probability,
        totalLiquidity: m.totalLiquidity,
        volume24Hours: m.volume24Hours,
        uniqueBettorCount: m.uniqueBettorCount,
        closeTime: m.closeTime ? new Date(m.closeTime).toISOString() : null,
        url: m.url,
      })),
    });
  }
  results.kalshi_live_reference = kLiveMap;
  results.manifold_live_matches = mfMatches;

  // 4. Also check Kalshi open series for "Trump leave office" or "2028 presidential election"
  const kPresSeries = await politeFetch("https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXPRESPERSON&status=open&limit=10");
  const kPresParty = await politeFetch("https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXPRESPARTY&status=open&limit=10");
  results.kalshi_pres_check = {
    pres_person: Array.isArray((kPresSeries.json as any)?.markets)
      ? (kPresSeries.json as any).markets.slice(0, 6).map((m: any) => ({
          ticker: m.ticker,
          yes_sub_title: m.yes_sub_title,
          yes_bid: m.yes_bid_dollars ?? m.yes_bid,
          yes_ask: m.yes_ask_dollars ?? m.yes_ask,
          vol24h: m.volume_24h_fp ?? m.volume_24h,
        }))
      : [],
    pres_party: Array.isArray((kPresParty.json as any)?.markets)
      ? (kPresParty.json as any).markets.slice(0, 4).map((m: any) => ({
          ticker: m.ticker,
          yes_sub_title: m.yes_sub_title,
          yes_bid: m.yes_bid_dollars ?? m.yes_bid,
          yes_ask: m.yes_ask_dollars ?? m.yes_ask,
          vol24h: m.volume_24h_fp ?? m.volume_24h,
        }))
      : [],
  };

  // 5. Check Coinbase Derivatives public fee page
  const cbFeePage = await politeFetch("https://help.coinbase.com/en/coinbase/trading-and-funding/derivatives/futures-fees");
  results.coinbase_cde_fees_page = {
    status: cbFeePage.status,
    ts: cbFeePage.timestampUtc,
    bytes: cbFeePage.text.length,
    preview: cbFeePage.text.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1500),
  };

  saveJson("probe-forecasting-and-fees-live.json", results);
  logProgress("probe_forecasting_live", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_forecasting_live", `error_${e.message}`);
  process.exit(1);
});
