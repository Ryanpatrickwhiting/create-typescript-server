// Follow-up read-only probe for corrected URLs & additional primary federal sources.
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
const UA = "research-readonly/1.0";

const SOURCES = [
  {
    id: "house_votes_page",
    name: "Clerk of the House Votes Portal",
    url: "https://clerk.house.gov/Votes",
  },
  {
    id: "congress_house_floor_rss",
    name: "Congress.gov House Floor Today RSS",
    url: "https://www.congress.gov/rss/house-floor-today.xml",
  },
  {
    id: "congress_senate_floor_rss",
    name: "Congress.gov Senate Floor Today RSS",
    url: "https://www.congress.gov/rss/senate-floor-today.xml",
  },
  {
    id: "cbo_all_rss",
    name: "CBO Publications RSS",
    url: "https://www.cbo.gov/publications/all/rss.xml",
  },
  {
    id: "cbo_cost_estimates_page",
    name: "CBO Cost Estimates Page",
    url: "https://www.cbo.gov/cost-estimates",
  },
  {
    id: "oira_xml_pending",
    name: "OIRA / RegInfo.gov EO_RULE_UNDER_REVIEW.xml",
    url: "https://www.reginfo.gov/public/do/XMLViewFileAction?f=EO_RULE_UNDER_REVIEW.xml",
  },
  {
    id: "oira_eo_main",
    name: "OIRA / RegInfo.gov EO Review Main Page",
    url: "https://www.reginfo.gov/public/do/eoPackageMain",
  },
  {
    id: "fpds_atom_feed",
    name: "FPDS-NG Federal Procurement Atom Feed",
    url: "https://www.fpds.gov/ezsearch/FEEDS/ATOM?FEEDNAME=PUBLIC&q=SIGNED_DATE:[2026/12/01,2026/12/07]",
  },
  {
    id: "dod_contracts_page",
    name: "DoD Daily Contracts Page",
    url: "https://www.defense.gov/News/Contracts/",
  },
  {
    id: "fda_adcom_calendar",
    name: "FDA Advisory Committee Calendar",
    url: "https://www.fda.gov/advisory-committees/advisory-committee-calendar",
  },
  {
    id: "usitc_news_page",
    name: "USITC News Releases",
    url: "https://www.usitc.gov/press_room/news_release.htm",
  },
  {
    id: "ustr_press_releases",
    name: "USTR Press Releases (Tariffs & Trade)",
    url: "https://ustr.gov/about-us/policy-offices/press-office/press-releases",
  },
  {
    id: "ofac_recent_actions",
    name: "Treasury OFAC Sanctions Recent Actions",
    url: "https://ofac.treasury.gov/recent-actions",
  },
  {
    id: "senate_lda_retry",
    name: "Senate LDA API v1 (2026 filings)",
    url: "https://lda.senate.gov/api/v1/filings/?filing_year=2026&page_size=2",
    accept: "application/json",
  },
  {
    id: "fec_bulk_page",
    name: "FEC Bulk Data Downloads (no key)",
    url: "https://www.fec.gov/data/browse-data/?tab=bulk-data",
  },
  {
    id: "house_gift_travel_page",
    name: "House Clerk Gift & Travel Filings Portal",
    url: "https://disclosures-clerk.house.gov/GiftTravelFilings",
  },
  {
    id: "whitehouse_visitor_logs",
    name: "White House Visitor Logs Check",
    url: "https://www.whitehouse.gov/disclosures/visitor-logs/",
  },
  {
    id: "courtlistener_v4_dockets",
    name: "CourtListener API v4 Dockets (auth check)",
    url: "https://www.courtlistener.com/api/rest/v4/dockets/?page_size=2",
    accept: "application/json",
  },
  {
    id: "oversight_gov_html",
    name: "Oversight.gov IG Reports",
    url: "https://www.oversight.gov/reports",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  },
  {
    id: "fcc_edocs_rss",
    name: "FCC EDOCS Daily Digest RSS",
    url: "https://www.fcc.gov/fcc-bin/audio/daily_digest.xml",
  },
  {
    id: "fedreg_agencies_api",
    name: "Federal Register Recent Rules (Final & Proposed) API",
    url: "https://www.federalregister.gov/api/v1/documents.json?per_page=5&conditions[type][]=RULE",
  },
  {
    id: "regulations_gov_noauth",
    name: "Regulations.gov API v4 (unauthenticated probe)",
    url: "https://api.regulations.gov/v4/documents?page[size]=5",
  },
];

async function probeOne(src) {
  const started = new Date().toISOString();
  const headers = { "User-Agent": UA, Accept: src.accept || "*/*" };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    const res = await fetch(src.url, { headers, redirect: "follow", signal: controller.signal });
    clearTimeout(timer);
    const ct = res.headers.get("content-type") || "";
    const text = await res.text();
    const outExt = ct.includes("json") ? "json" : ct.includes("xml") ? "xml" : "txt";
    fs.writeFileSync(path.join(OUT_DIR, `probe2_${src.id}.${outExt}`), text.slice(0, 500_000), "utf8");
    return {
      id: src.id,
      name: src.name,
      url: src.url,
      finalUrl: res.url,
      fetchedAt: started,
      status: res.status,
      contentType: ct,
      bytes: Buffer.byteLength(text, "utf8"),
      snippet: text.slice(0, 350).replace(/\s+/g, " "),
    };
  } catch (err) {
    return { id: src.id, name: src.name, url: src.url, fetchedAt: started, status: "ERROR", error: String(err?.message || err) };
  }
}

async function main() {
  const results = [];
  for (const s of SOURCES) {
    const r = await probeOne(s);
    results.push(r);
    console.log(`[${r.status}] ${r.id} (${r.bytes ?? 0} B) ${r.contentType ?? r.error ?? ""} -> ${r.finalUrl ?? ""}`);
  }
  fs.writeFileSync(path.join(OUT_DIR, "probe2-summary.json"), JSON.stringify(results, null, 2), "utf8");
}

main();
