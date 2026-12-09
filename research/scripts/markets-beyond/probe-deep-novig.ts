import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_deep_novig_spec", "started");

  const novigLlms = await politeFetch("https://docs.novig.com/llms.txt");
  const novigOpenApi = await politeFetch("https://docs.novig.com/api-reference/spec-files/openapi-v3.json");
  const prophetxLlms = await politeFetch("https://docs.prophetx.co/llms.txt");
  const prophetxGettingStarted = await politeFetch("https://docs.prophetx.co/docs/getting-started.md");
  const prophetxReqApi = await politeFetch("https://docs.prophetx.co/docs/requesting-api-access.md");

  let publicPaths: string[] = [];
  let allPaths: string[] = [];
  if (novigOpenApi.ok && novigOpenApi.json && typeof novigOpenApi.json === "object") {
    allPaths = Object.keys((novigOpenApi.json as any).paths ?? {});
    publicPaths = allPaths.filter((p) => p.includes("public") || p.includes("book") || p.includes("trade") || p.includes("market") || p.includes("event"));
  }

  console.log(`Novig OpenAPI status=${novigOpenApi.status}, total paths=${allPaths.length}`);
  console.log("Novig paths:", allPaths.join("\n"));

  // Check if Novig public orderbook / trades work using a live marketId from /v3/public/catalog/markets
  const marketsRes = await politeFetch("https://api.novig.com/v3/public/catalog/markets?limit=50");
  const eventsRes = await politeFetch("https://api.novig.com/v3/public/catalog/events?limit=50");

  const sampleMarkets = Array.isArray((marketsRes.json as any)?.items) ? (marketsRes.json as any).items : [];
  const sampleEvents = Array.isArray((eventsRes.json as any)?.items) ? (eventsRes.json as any).items : [];
  console.log(`Novig catalog: markets=${sampleMarkets.length}, events=${sampleEvents.length}`);

  // Test book endpoint candidates from OpenAPI or known pattern
  const bookProbes: Record<string, unknown> = {};
  if (sampleMarkets.length > 0) {
    // Pick a market with volume > 0 if possible, else first
    const m = sampleMarkets.find((x: any) => (x.volume ?? 0) > 0) ?? sampleMarkets[0];
    const mId = m.marketId;
    const oId = m.outcomes?.[0]?.outcomeId;
    const candidates = [
      `https://api.novig.com/v3/public/catalog/markets/${mId}/book`,
      `https://api.novig.com/v3/public/catalog/markets/${mId}`,
      `https://api.novig.com/v3/public/book?marketId=${mId}`,
      `https://api.novig.com/v3/public/books?marketIds=${mId}`,
      `https://api.novig.com/v3/public/markets/${mId}/book`,
      ...(oId ? [`https://api.novig.com/v3/public/outcomes/${oId}/book`, `https://api.novig.com/v3/public/catalog/outcomes/${oId}/book`] : []),
    ];
    for (const u of candidates) {
      const r = await politeFetch(u);
      bookProbes[u] = {
        status: r.status,
        ts: r.timestampUtc,
        bytes: r.text.length,
        preview: r.text.slice(0, 600),
      };
      console.log(`Book probe [${r.status}] ${u} -> ${r.text.slice(0, 140)}`);
    }
  }

  saveJson("probe-deep-novig-spec.json", {
    novig_all_paths: allPaths,
    novig_llms_full: novigLlms.text,
    prophetx_llms_full: prophetxLlms.text,
    prophetx_getting_started: prophetxGettingStarted.text,
    prophetx_req_api: prophetxReqApi.text,
    novig_book_probes: bookProbes,
    novig_sample_events: sampleEvents.slice(0, 15),
    novig_sample_markets: sampleMarkets.slice(0, 10),
  });
  logProgress("probe_deep_novig_spec", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_deep_novig_spec", `error_${e.message}`);
  process.exit(1);
});
