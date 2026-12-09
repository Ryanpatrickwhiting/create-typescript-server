import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&quot;/g, '"')
    .replace(/&#x2F;/g, "/")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{2,}/g, "\n");
}

async function main() {
  logProgress("probe_d_bn_subpages_start", `reqs_${getRequestCount()}`);

  // 1. Discover exact hrefs inside bitnomial.com/docs/exchange/
  const rIdx = await politeFetch("https://bitnomial.com/docs/exchange/");
  const hrefs = Array.from(
    new Set(
      (rIdx.text.match(/href="(\/docs\/[^"]+)"/gi) ?? []).map((m) =>
        m.replace(/^href="/i, "").replace(/"$/, "")
      )
    )
  );
  console.log(`Found ${hrefs.length} /docs/ links on Bitnomial:`);
  for (const h of hrefs) console.log(" ", h);

  // Pick the funding-rates, charts, indexes, settlements, and perpetual-pricing pages
  const targets = hrefs.filter((h) =>
    /funding|chart|index|perpetual|settlement|book|rest-api/i.test(h)
  );
  console.log(`\nFetching ${targets.length} relevant Bitnomial doc pages...`);

  const docTexts: Record<string, unknown> = {};
  for (const rel of targets.slice(0, 12)) {
    const u = `https://bitnomial.com${rel}`;
    const r = await politeFetch(u);
    const plain = stripHtml(r.text);
    // Find main content after "Upcoming Changes" or sidebar
    const cutIdx = plain.lastIndexOf("Upcoming Changes");
    const body = cutIdx >= 0 ? plain.slice(cutIdx + 16).trim() : plain.slice(0, 4000);
    docTexts[rel] = {
      url: u,
      status: r.status,
      bodyLen: body.length,
      body: body.slice(0, 6000),
    };
    console.log(`DOC ${rel.padEnd(55)} | HTTP ${r.status} | bodyLen=${body.length}`);
  }
  saveJson("d-bitnomial-doc-subpages.json", { hrefs, docTexts });

  logProgress("probe_d_bn_subpages_done", `reqs_${getRequestCount()}`);
  console.log(`Done Bitnomial subpages. Total requests: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_d_bn_subpages_error", String(err));
  process.exit(1);
});
