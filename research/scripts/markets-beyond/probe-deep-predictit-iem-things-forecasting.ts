import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function kalshiTakerFeePerCt(p: number, mult = 1): number {
  return mult * 0.07 * p * (1 - p);
}

// State-invariant PredictIt hedge: 1 PI share @ p_pi + h Kalshi opp shares @ p_k
// Payout in both states = h = 0.90 + 0.10 * p_pi
function predictItNetPerShare(pPi: number, pK: number, kMult = 1): { h: number; net: number; gross: number } {
  const h = 0.9 + 0.1 * pPi;
  const fK = kalshiTakerFeePerCt(pK, kMult);
  const net = h - pPi - h * (pK + fK);
  const gross = 1 - pPi - pK;
  return { h, net, gross };
}

async function main() {
  logProgress("probe_deep_pi_iem_things_fc", "started");
  const results: Record<string, unknown> = {};

  // === A. PredictIt vs Kalshi LIVE Dec 9 synchronized comparison ===
  const piPairs: Array<{ label: string; piMarketId: number; piContractName: string; kalshiTicker: string; daysToExpiry: number }> = [
    { label: "2028 Pres Winner: JD Vance", piMarketId: 8171, piContractName: "JD Vance", kalshiTicker: "KXPRESPERSON-28-JDV", daysToExpiry: 700 },
    { label: "2028 Pres Winner: Gavin Newsom", piMarketId: 8171, piContractName: "Gavin Newsom", kalshiTicker: "KXPRESPERSON-28-GNEW", daysToExpiry: 700 },
    { label: "2028 Rep Nom: JD Vance", piMarketId: 8152, piContractName: "JD Vance", kalshiTicker: "KXPRESNOMR-28-JDV", daysToExpiry: 600 },
    { label: "2028 Rep Nom: Marco Rubio", piMarketId: 8152, piContractName: "Marco Rubio", kalshiTicker: "KXPRESNOMR-28-MR", daysToExpiry: 600 },
    { label: "2028 Dem Nom: Gavin Newsom", piMarketId: 8153, piContractName: "Gavin Newsom", kalshiTicker: "KXPRESNOMD-28-GN", daysToExpiry: 600 },
    { label: "2028 Dem Nom: Pete Buttigieg", piMarketId: 8153, piContractName: "Pete Buttigieg", kalshiTicker: "KXPRESNOMD-28-PB", daysToExpiry: 600 },
    { label: "2028 Pres Party: Democratic", piMarketId: 8181, piContractName: "Democratic", kalshiTicker: "KXPRESPARTY-28-D", daysToExpiry: 700 },
    { label: "2028 Pres Party: Republican", piMarketId: 8181, piContractName: "Republican", kalshiTicker: "KXPRESPARTY-28-R", daysToExpiry: 700 },
  ];

  const piComparisons: any[] = [];
  for (const pair of piPairs) {
    const [piRes, kMktRes] = await Promise.all([
      politeFetch(`https://www.predictit.org/api/marketdata/markets/${pair.piMarketId}`),
      politeFetch(`https://api.elections.kalshi.com/trade-api/v2/markets/${pair.kalshiTicker}`),
    ]);
    const piC = ((piRes.json as any)?.contracts ?? []).find(
      (c: any) => (c.name ?? "").toLowerCase() === pair.piContractName.toLowerCase()
    );
    const km = (kMktRes.json as any)?.market;
    if (!piC || !km) {
      piComparisons.push({ label: pair.label, piStatus: piRes.status, kStatus: kMktRes.status, error: "missing_contract" });
      continue;
    }
    const kYesBid = Number(km.yes_bid_dollars ?? (km.yes_bid ? km.yes_bid / 100 : 0));
    const kYesAsk = Number(km.yes_ask_dollars ?? (km.yes_ask ? km.yes_ask / 100 : 1));
    const kNoAsk = Number((1 - kYesBid).toFixed(4));
    const piBuyY = piC.bestBuyYesCost;
    const piBuyN = piC.bestBuyNoCost;

    // Dir 1: Buy PI YES + Buy Kalshi NO
    const dir1 = piBuyY != null ? predictItNetPerShare(piBuyY, kNoAsk, 1) : null;
    // Dir 2: Buy PI NO + Buy Kalshi YES
    const dir2 = piBuyN != null ? predictItNetPerShare(piBuyN, kYesAsk, 1) : null;

    const skewMs = Math.abs(Date.parse(piRes.timestampUtc) - Date.parse(kMktRes.timestampUtc));
    piComparisons.push({
      label: pair.label,
      ts: piRes.timestampUtc,
      skewMs,
      kalshiTicker: pair.kalshiTicker,
      kalshiBbo: { yesBid: kYesBid, yesAsk: kYesAsk, vol24h: km.volume_24h_fp ?? km.volume_24h },
      predictIt: { buyY: piBuyY, buyN: piBuyN, sellY: piC.bestSellYesCost, sellN: piC.bestSellNoCost },
      buyPiYes_KNo: dir1 ? { grossCents: +(dir1.gross * 100).toFixed(2), netCents: +(dir1.net * 100).toFixed(2), hedgeH: +dir1.h.toFixed(4) } : null,
      buyPiNo_KYes: dir2 ? { grossCents: +(dir2.gross * 100).toFixed(2), netCents: +(dir2.net * 100).toFixed(2), hedgeH: +dir2.h.toFixed(4) } : null,
    });
    console.log(
      `[PI vs K] ${pair.label}: K=${kYesBid}/${kYesAsk}, PI=${piBuyY}/${piBuyN}, net(PIY+KN)=${dir1 ? (dir1.net * 100).toFixed(2) : "na"}c, net(PIN+KY)=${dir2 ? (dir2.net * 100).toFixed(2) : "na"}c`
    );
  }
  results.predictit_vs_kalshi = piComparisons;

  // === B. Clean text of CFTC PredictIt DCM filing (66541) and IEM pages ===
  const cftcPi = await politeFetch("https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizations/66541");
  const iemCur = await politeFetch("https://iemweb.biz.uiowa.edu/markets/current-markets/");
  const iemFaq = await politeFetch("https://iemweb.biz.uiowa.edu/faq/");
  const iemAbout = await politeFetch("https://iemweb.biz.uiowa.edu/about-iem/");

  // Extract main content from HTML
  const cftcBody = stripHtml(cftcPi.text);
  const cftcIdx = cftcBody.indexOf("PredictIT");
  results.cftc_predictit_66541 = {
    status: cftcPi.status,
    ts: cftcPi.timestampUtc,
    excerpt: cftcIdx >= 0 ? cftcBody.slice(Math.max(0, cftcIdx - 100), cftcIdx + 1500) : cftcBody.slice(0, 1500),
  };

  const iemCurText = stripHtml(iemCur.text);
  const iemCurIdx = iemCurText.indexOf("Current Markets");
  results.iem_clean = {
    current_markets_excerpt: iemCurIdx >= 0 ? iemCurText.slice(iemCurIdx, iemCurIdx + 2000) : iemCurText.slice(0, 2000),
    faq_excerpt: stripHtml(iemFaq.text).slice(0, 2500),
    about_excerpt: stripHtml(iemAbout.text).slice(0, 2000),
  };

  // === C. Markets in Things: Whales Market active tokens + Pendle Arbitrum + CS2 more items ===
  const whalesActive = await politeFetch("https://api.whales.market/v2/tokens?take=20&page=1&status=active&sort_by=volume&sort_type=DESC");
  const pendleArb = await politeFetch("https://api-v2.pendle.finance/core/v1/42161/markets/active");
  results.whales_active = {
    status: whalesActive.status,
    ts: whalesActive.timestampUtc,
    list: Array.isArray((whalesActive.json as any)?.data?.list)
      ? (whalesActive.json as any).data.list.slice(0, 10).map((t: any) => ({
          symbol: t.symbol,
          name: t.name,
          status: t.status,
          category: t.category,
          price: t.price,
          last_price: t.last_price,
          vol_24h: t.volume?.h24,
          total_vol: t.total_vol,
        }))
      : whalesActive.text.slice(0, 800),
  };
  results.pendle_arb = {
    status: pendleArb.status,
    ts: pendleArb.timestampUtc,
    count: Array.isArray((pendleArb.json as any)?.markets) ? (pendleArb.json as any).markets.length : null,
    sample: Array.isArray((pendleArb.json as any)?.markets)
      ? (pendleArb.json as any).markets.slice(0, 8).map((m: any) => ({
          name: m.name,
          expiry: m.expiry,
          liquidityUsd: m.details?.liquidity,
          impliedApy: m.details?.impliedApy,
          underlyingApy: m.details?.underlyingApy,
        }))
      : pendleArb.text.slice(0, 500),
  };

  // === D. Metaculus + Manifold + GJO live comparison vs Kalshi ===
  // 1. Inspect detailed Metaculus questions that have clean Kalshi equivalents
  const mcIds = [41141, 41138, 40966, 41142, 41139, 46932]; // OpenAI IPO 2026, Ukraine ceasefire 2026, Netanyahu 2026, SpaceX refuel 2026, China Taiwan 2026, Tesla Cybercab 2026
  const mcDetails: any[] = [];
  for (const id of mcIds) {
    const r = await politeFetch(`https://www.metaculus.com/api2/questions/${id}/`);
    if (r.ok && r.json && typeof r.json === "object") {
      const q = r.json as any;
      mcDetails.push({
        id: q.id,
        title: q.title,
        status: q.status,
        ts: r.timestampUtc,
        nr_forecasters: q.nr_forecasters ?? q.number_of_forecasters ?? null,
        community_prediction: q.community_prediction?.full?.q2 ?? q.question?.aggregations?.recency_weighted?.latest?.centers?.[0] ?? null,
        metaculus_prediction: q.metaculus_prediction?.full ?? q.question?.aggregations?.metaculus_prediction?.latest?.centers?.[0] ?? null,
        raw_keys_pred: {
          community_prediction: q.community_prediction ?? null,
          metaculus_prediction: q.metaculus_prediction ?? null,
          aggregations_latest: q.question?.aggregations?.recency_weighted?.latest ?? null,
        },
        close_time: q.close_time ?? q.scheduled_close_time ?? null,
      });
      console.log(`[Metaculus #${id}] ${q.title?.slice(0, 55)} -> cp=${JSON.stringify(q.community_prediction?.full?.q2 ?? q.question?.aggregations?.recency_weighted?.latest?.centers?.[0])}`);
    } else {
      mcDetails.push({ id, status: r.status, preview: r.text.slice(0, 200) });
    }
  }
  results.metaculus_details = mcDetails;

  // 2. Search Kalshi open markets for matching topics (OpenAI IPO, Ukraine ceasefire, Netanyahu, China Taiwan, Trump leave office, JD Vance 2028)
  const kalshiQueries = [
    { label: "OpenAI IPO", url: "https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXIPO&status=open&limit=20" },
    { label: "OpenAI search", url: "https://api.elections.kalshi.com/trade-api/v2/events?status=open&limit=200" },
  ];
  const kOpenEvents = await politeFetch("https://api.elections.kalshi.com/trade-api/v2/events?status=open&limit=200");
  const kEventSample = Array.isArray((kOpenEvents.json as any)?.events)
    ? (kOpenEvents.json as any).events
        .filter((e: any) => /OpenAI|Ukraine|ceasefire|Netanyahu|Taiwan|Greenland|Recession|TikTok|Cybercab|SpaceX|Trump|Fed|Bitcoin/i.test(`${e.title} ${e.sub_title}`))
        .slice(0, 25)
        .map((e: any) => ({ event_ticker: e.event_ticker, series_ticker: e.series_ticker, title: e.title, category: e.category }))
    : [];
  results.kalshi_matching_events_sample = kEventSample;
  console.log(`Kalshi matching non-sports events found in top 200: ${kEventSample.length}`);

  // 3. Parse Good Judgment Open HTML for active question titles and consensus probabilities
  const gjoHtml = await politeFetch("https://www.gjopen.com/questions");
  const gjoQuestions: Array<{ title: string; consensus: string }> = [];
  if (gjoHtml.ok) {
    // Extract question links and nearby percentages
    const blocks = gjoHtml.text.split(/class="question-row-component|id="question_/i).slice(1, 25);
    for (const b of blocks) {
      const titleMatch = b.match(/<a[^>]+href="\/questions\/(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
      const pctMatches = [...b.matchAll(/(\d{1,3}(?:\.\d+)?%)/g)].map((m) => m[1]);
      if (titleMatch) {
        gjoQuestions.push({
          title: `#${titleMatch[1]}: ${stripHtml(titleMatch[2])}`,
          consensus: pctMatches.slice(0, 4).join(", "),
        });
      }
    }
  }
  results.gjo_parsed = {
    status: gjoHtml.status,
    ts: gjoHtml.timestampUtc,
    parsed_count: gjoQuestions.length,
    questions: gjoQuestions.slice(0, 15),
  };
  console.log(`GJO parsed active questions: ${gjoQuestions.length}`);

  saveJson("probe-deep-pi-iem-things-fc.json", results);
  logProgress("probe_deep_pi_iem_things_fc", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_deep_pi_iem_things_fc", `error_${e.message}`);
  process.exit(1);
});
