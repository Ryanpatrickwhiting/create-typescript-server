import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe_d_bn_docs_start", `reqs_${getRequestCount()}`);

  // 1. Fetch Bitnomial API docs and parse out the exact spec / query params for funding-rates and other endpoints
  const rDocs = await politeFetch("https://bitnomial.com/docs/exchange/api/");
  const html = rDocs.text;

  // Strip HTML tags to readable text around funding-rates and all /v1/ endpoints
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&quot;/g, '"')
    .replace(/&#x2F;/g, "/")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{2,}/g, "\n");

  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const endpoints: string[] = [];
  const fundingSection: string[] = [];
  let inFunding = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/\/exchange\/api\/v1\//i.test(l) || /^(GET|POST)\s+\//i.test(l)) {
      endpoints.push(`${i}: ${l}`);
    }
    if (/funding[- ]rates/i.test(l)) {
      inFunding = true;
      fundingSection.push(`--- LINE ${i} ---`);
      for (let j = Math.max(0, i - 3); j < Math.min(lines.length, i + 45); j++) {
        fundingSection.push(lines[j]);
      }
      inFunding = false;
    }
  }
  console.log("Bitnomial API doc endpoints found:", endpoints.slice(0, 40));
  console.log("\nBitnomial funding-rates doc section:\n", fundingSection.slice(0, 90).join("\n"));

  // Also check if there is an OpenAPI/swagger JSON or JS bundle linked in the HTML
  const jsonUrls = Array.from(new Set(html.match(/(?:https?:\/\/[^\s"'<>]+|\/[^\s"'<>]+)(?:\.json|\.yaml|\.yml|openapi|swagger)/gi) ?? []));
  console.log("\nBitnomial spec links:", jsonUrls);

  // Check Bitnomial's main funding-rates query params discovered from docs or common REST patterns:
  // Notice Bitnomial has cursor pagination & maybe `day=YYYY-MM-DD`, `start_date`, `end_date`, `start`, `end`, `begin`, `product_ids`, `base_symbol=BTCUR` (from the 400 error!)
  // Wait: look at the 400 error from earlier! Valid BaseSymbol included `BTCUR`, `ETHUL`, `SOLUI`, `BTCUC`, `ETHUI`!
  const bnTests = [
    "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&day=2026-12-01",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&day=2026-10-01",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&day=2026-06-01",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&day=2026-05-16",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?day=2026-12-08",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?day=2026-11-01",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?day=2026-05-20",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&start=2026-11-01T00:00:00Z",
    "https://bitnomial.com/exchange/api/v1/funding-rates/?base_symbol=BTCUR&interval_start=2026-12-01T00:00:00Z",
  ];
  const bnTestOut: Record<string, unknown> = {};
  for (const u of bnTests) {
    const r = await politeFetch(u);
    const j = r.json as { pagination?: unknown; data?: Array<Record<string, unknown>> } | null;
    bnTestOut[u] = {
      status: r.status,
      len: j?.data?.length ?? 0,
      first: j?.data?.[0] ?? null,
      last: j?.data?.[j.data.length - 1] ?? null,
      pagination: j?.pagination ?? null,
      err: !r.ok ? r.text.slice(0, 250) : undefined,
    };
    console.log(
      `BNTEST ${u.split("funding-rates/")[1].padEnd(55)} | HTTP ${r.status} | len=${String(j?.data?.length ?? 0).padStart(3)} | first=${j?.data?.[0]?.interval_start} | last=${j?.data?.[j.data.length - 1]?.interval_start}`
    );
  }

  // Also test Bitnomial's rulebook pages and CFTC self-certifications page on bitnomial.com
  const bnRulePages = [
    "https://bitnomial.com/exchange/",
    "https://bitnomial.com/exchange/regulation/",
    "https://bitnomial.com/docs/exchange/perpetuals/",
    "https://bitnomial.com/docs/exchange/",
  ];
  const bnRuleOut: Record<string, unknown> = {};
  for (const u of bnRulePages) {
    const r = await politeFetch(u);
    const links = Array.from(new Set(r.text.match(/(?:https?:\/\/[^\s"'<>]+|\/[^\s"'<>]+)(?:rulebook|perpetual|funding|filing|pdf|settlement)/gi) ?? [])).slice(0, 30);
    bnRuleOut[u] = { status: r.status, bytes: r.text.length, links };
    console.log(`BNPAGE ${u.padEnd(45)} | HTTP ${r.status} | bytes=${r.text.length} | links=${links.length}`);
  }

  saveJson("d-bitnomial-docs-parsed.json", {
    endpoints,
    fundingSection: fundingSection.slice(0, 150),
    jsonUrls,
    bnTestOut,
    bnRuleOut,
  });

  logProgress("probe_d_bn_docs_done", `reqs_${getRequestCount()}`);
  console.log(`Done Bitnomial docs probe. Total requests: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_d_bn_docs_error", String(err));
  process.exit(1);
});
