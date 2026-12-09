import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe7_forecasting_sites", "started");
  const results: Record<string, unknown> = {};

  // 1. Manifold Markets public API
  const mfMarkets = await politeFetch("https://api.manifold.markets/v0/search-markets?sort=liquidity&filter=open&contractType=BINARY&limit=30");
  results.manifold = {
    status: mfMarkets.status,
    ts: mfMarkets.timestampUtc,
    count: Array.isArray(mfMarkets.json) ? (mfMarkets.json as any[]).length : null,
    sample: Array.isArray(mfMarkets.json)
      ? (mfMarkets.json as any[]).slice(0, 20).map((m: any) => ({
          id: m.id,
          slug: m.slug,
          question: m.question,
          probability: m.probability,
          totalLiquidity: m.totalLiquidity,
          volume24Hours: m.volume24Hours,
          uniqueBettorCount: m.uniqueBettorCount,
          closeTime: m.closeTime ? new Date(m.closeTime).toISOString() : null,
          url: m.url,
        }))
      : mfMarkets.text.slice(0, 600),
  };
  console.log(`Manifold: status=${mfMarkets.status}, count=${(results.manifold as any).count}`);

  // 2. Metaculus public API (try both /api/posts/ and /api2/questions/)
  const mcPosts = await politeFetch("https://www.metaculus.com/api/posts/?limit=30&statuses=open&order_by=-forecasts_count&forecast_type=binary");
  const mcQ = await politeFetch("https://www.metaculus.com/api2/questions/?limit=20&status=open&type=forecast&order_by=-activity");
  results.metaculus = {
    posts_v1: {
      status: mcPosts.status,
      ts: mcPosts.timestampUtc,
      count: (mcPosts.json as any)?.count ?? null,
      sample: Array.isArray((mcPosts.json as any)?.results)
        ? (mcPosts.json as any).results.slice(0, 20).map((p: any) => ({
            id: p.id,
            title: p.title,
            nr_forecasters: p.nr_forecasters,
            forecasts_count: p.forecasts_count,
            scheduled_close_time: p.scheduled_close_time,
            scheduled_resolve_time: p.scheduled_resolve_time,
            community_q2: p.question?.aggregations?.recency_weighted?.latest?.centers?.[0] ?? null,
            unweighted_q2: p.question?.aggregations?.unweighted?.latest?.centers?.[0] ?? null,
          }))
        : mcPosts.text.slice(0, 800),
    },
    api2: {
      status: mcQ.status,
      ts: mcQ.timestampUtc,
      preview: mcQ.text.slice(0, 800),
    },
  };
  console.log(`Metaculus: posts=${mcPosts.status}, api2=${mcQ.status}`);

  // 3. Good Judgment Open (GJO)
  const gjo = await politeFetch("https://www.gjopen.com/questions");
  const gjoApi = await politeFetch("https://www.gjopen.com/questions.json");
  results.gjo = {
    html: {
      status: gjo.status,
      ts: gjo.timestampUtc,
      bytes: gjo.text.length,
      preview: gjo.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1500),
    },
    json: {
      status: gjoApi.status,
      ts: gjoApi.timestampUtc,
      preview: gjoApi.text.slice(0, 800),
    },
  };
  console.log(`GJO: html=${gjo.status} (${gjo.text.length}B), json=${gjoApi.status}`);

  saveJson("probe7-forecasting-sites.json", results);
  logProgress("probe7_forecasting_sites", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe7_forecasting_sites", `error_${e.message}`);
  process.exit(1);
});
