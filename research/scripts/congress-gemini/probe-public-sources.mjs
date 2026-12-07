// Read-only probe of public federal, congressional, regulatory, judicial, lobbying,
// procurement, and disclosure endpoints. Uses only Node built-ins; no auth or keys.
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
fs.mkdirSync(OUT_DIR, { recursive: true });

const UA = "research-readonly/1.0";

const SOURCES = [
  // 1. Floor, Roll Call, Committee Agenda, Legislation
  {
    id: "senate_roll_call_menu",
    channel: "Floor & committee agenda / vote timing",
    name: "U.S. Senate LIS Roll Call Vote Menu (119th Cong, 2nd Sess)",
    url: "https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml",
    method: "GET",
  },
  {
    id: "senate_committee_hearings",
    channel: "Committee jurisdiction & hearing schedule",
    name: "U.S. Senate Committee Hearings Schedule XML",
    url: "https://www.senate.gov/general/committee_schedules/hearings.xml",
    method: "GET",
  },
  {
    id: "house_clerk_votes_2026",
    channel: "Floor & committee agenda / vote timing",
    name: "Clerk of the House Electronic Voting System (2026 index)",
    url: "https://clerk.house.gov/evs/2026/index.asp",
    method: "GET",
  },
  {
    id: "house_clerk_vote_sample",
    channel: "Floor & committee agenda / vote timing",
    name: "Clerk of the House Roll Call XML (2026 Roll 1)",
    url: "https://clerk.house.gov/evs/2026/roll001.xml",
    method: "GET",
  },
  {
    id: "docs_house_floor",
    channel: "Floor schedule & early bill text",
    name: "House Majority Leader Docs.House.Gov Floor Bills",
    url: "https://docs.house.gov/floor/",
    method: "GET",
  },
  {
    id: "house_rules_committee",
    channel: "Early bill text, amendments & floor rules",
    name: "House Committee on Rules",
    url: "https://rules.house.gov/",
    method: "GET",
  },
  {
    id: "govinfo_bills_rss",
    channel: "Early bill text & legislative status",
    name: "GovInfo Congressional Bills RSS",
    url: "https://www.govinfo.gov/rss/bills.xml",
    method: "GET",
  },
  {
    id: "govinfo_plaw_rss",
    channel: "Enacted public laws",
    name: "GovInfo Public Laws RSS",
    url: "https://www.govinfo.gov/rss/plaw.xml",
    method: "GET",
  },
  {
    id: "govinfo_ccal_rss",
    channel: "Floor & committee agenda",
    name: "GovInfo Congressional Calendars RSS",
    url: "https://www.govinfo.gov/rss/ccal.xml",
    method: "GET",
  },
  {
    id: "congress_gov_rss_presented",
    channel: "Bill passage & presidential presentment",
    name: "Congress.gov Bills Presented to the President RSS",
    url: "https://www.congress.gov/rss/presented-to-president.xml",
    method: "GET",
  },
  {
    id: "congress_gov_api_noauth",
    channel: "Legislation API (key check)",
    name: "Congress.gov API v3 (unauthenticated probe)",
    url: "https://api.congress.gov/v3/bill?limit=1",
    method: "GET",
  },

  // 2. Budget & Fiscal Scoring
  {
    id: "cbo_cost_estimates_rss",
    channel: "Early fiscal/budget impact & bill viability",
    name: "CBO Cost Estimates RSS",
    url: "https://www.cbo.gov/publications/cost-estimates/rss.xml",
    method: "GET",
  },

  // 3. Executive Actions, Rulemaking & Regulatory Review
  {
    id: "fedreg_public_inspection",
    channel: "Pre-publication regulatory & executive action timing",
    name: "Federal Register Public Inspection Documents API",
    url: "https://www.federalregister.gov/api/v1/public-inspection-documents/current.json",
    method: "GET",
  },
  {
    id: "fedreg_executive_orders",
    channel: "Executive orders & presidential documents",
    name: "Federal Register Executive Orders API",
    url: "https://www.federalregister.gov/api/v1/documents.json?per_page=5&conditions[presidential_document_type][]=executive_order",
    method: "GET",
  },
  {
    id: "oira_pending_xml",
    channel: "Pre-Federal-Register White House OMB regulatory review",
    name: "OIRA / RegInfo.gov Pending EO 12866 Regulatory Reviews XML",
    url: "https://www.reginfo.gov/public/do/eoDownloadXml?type=pending",
    method: "GET",
  },
  {
    id: "oira_concluded_xml",
    channel: "Concluded White House OMB regulatory reviews",
    name: "OIRA / RegInfo.gov Concluded EO 12866 Reviews (2026) XML",
    url: "https://www.reginfo.gov/public/do/eoDownloadXml?type=concluded&year=2026",
    method: "GET",
  },
  {
    id: "whitehouse_actions_rss",
    channel: "Executive orders & White House announcement timing",
    name: "White House Presidential Actions RSS",
    url: "https://www.whitehouse.gov/presidential-actions/feed/",
    method: "GET",
  },

  // 4. Procurement, Defense Contracts & Grants
  {
    id: "dod_contracts_rss",
    channel: "Defense procurement & contract awards",
    name: "DoD Daily Contracts RSS",
    url: "https://www.defense.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=400&Site=945&max=5",
    method: "GET",
  },
  {
    id: "usaspending_last_updated",
    channel: "Federal contract & grant awards",
    name: "USAspending.gov Last Updated API",
    url: "https://api.usaspending.gov/api/v2/awards/last_updated/",
    method: "GET",
  },
  {
    id: "usaspending_recent_contracts",
    channel: "Federal contract & grant awards",
    name: "USAspending.gov Recent Large Contracts API",
    url: "https://api.usaspending.gov/api/v2/search/spending_by_award/",
    method: "POST",
    body: JSON.stringify({
      fields: ["Award ID", "Recipient Name", "Start Date", "Award Amount", "Awarding Agency", "Description"],
      filters: {
        time_period: [{ start_date: "2026-11-01", end_date: "2026-12-07" }],
        award_type_codes: ["A", "B", "C", "D"],
      },
      limit: 5,
      page: 1,
      sort: "Award Amount",
      order: "desc",
    }),
  },
  {
    id: "sam_gov_api_noauth",
    channel: "Federal solicitations / RFPs (key check)",
    name: "SAM.gov Opportunities API (unauthenticated probe)",
    url: "https://api.sam.gov/opportunities/v2/search?limit=1&postedFrom=11/01/2026&postedTo=12/07/2026",
    method: "GET",
  },

  // 5. Sector Agencies (FDA, Fed, SEC, USITC, FCC)
  {
    id: "openfda_drugsfda",
    channel: "Agency regulatory decisions (FDA approvals)",
    name: "openFDA Drugs@FDA API",
    url: "https://api.fda.gov/drug/drugsfda.json?sort=submissions.submission_status_date:desc&limit=2",
    method: "GET",
  },
  {
    id: "fda_press_rss",
    channel: "Agency regulatory decisions (FDA announcements)",
    name: "FDA Press Announcements RSS",
    url: "https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/press-releases/rss.xml",
    method: "GET",
  },
  {
    id: "fed_monetary_rss",
    channel: "Monetary policy & banking regulation",
    name: "Federal Reserve Monetary Policy Press Releases RSS",
    url: "https://www.federalreserve.gov/feeds/press_monetary.xml",
    method: "GET",
  },
  {
    id: "sec_edgar_probe",
    channel: "Corporate filings & insider Form 4s",
    name: "SEC EDGAR Submissions JSON (NVDA probe)",
    url: "https://data.sec.gov/submissions/CIK0001045810.json",
    method: "GET",
  },
  {
    id: "usitc_press_rss",
    channel: "Trade & tariff investigations (Section 337 / AD/CVD)",
    name: "USITC News Releases RSS",
    url: "https://www.usitc.gov/rss/press_releases.xml",
    method: "GET",
  },
  {
    id: "fcc_daily_digest",
    channel: "Telecom & spectrum regulatory orders",
    name: "FCC Daily Digest / News RSS",
    url: "https://www.fcc.gov/news-events/headlines",
    method: "GET",
  },

  // 6. Lobbying, Foreign Agents & Campaign Finance
  {
    id: "senate_lda_api",
    channel: "Corporate access & lobbying contact",
    name: "Senate Lobbying Disclosure Act (LDA) Filings API",
    url: "https://lda.senate.gov/api/v1/filings/?page_size=3",
    method: "GET",
  },
  {
    id: "fara_api",
    channel: "Foreign-agent contact & influence",
    name: "DOJ FARA Active Registrants API",
    url: "https://efile.fara.gov/api/v1/Registrants/json/active",
    method: "GET",
  },
  {
    id: "fec_api_noauth",
    channel: "Campaign contributions & donor access (key check)",
    name: "OpenFEC API (unauthenticated probe)",
    url: "https://api.open.fec.gov/v1/filings/?per_page=2",
    method: "GET",
  },

  // 7. Member Disclosures & Official Travel
  {
    id: "house_fd_2026_zip",
    channel: "Members' own stock & asset disclosures (PTRs)",
    name: "House Clerk 2026 Financial Disclosures Bulk XML ZIP",
    url: "https://disclosures-clerk.house.gov/public_disc/financial-pdfs/2026FD.zip",
    method: "GET",
    binary: true,
  },
  {
    id: "house_travel_2026_zip",
    channel: "Members' privately sponsored official travel",
    name: "House Clerk 2026 Privately Sponsored Travel ZIP",
    url: "https://disclosures-clerk.house.gov/public_disc/giftTravel-pdfs/2026Travel.zip",
    method: "GET",
    binary: true,
  },
  {
    id: "senate_efd_home",
    channel: "Senators' financial disclosures (gate check)",
    name: "Senate eFD Search Portal",
    url: "https://efdsearch.senate.gov/search/home/",
    method: "GET",
  },

  // 8. Courts, Oversight & Audits
  {
    id: "scotus_slip_opinions",
    channel: "Judicial rulings affecting policy/regulation",
    name: "U.S. Supreme Court Slip Opinions (OT 2026)",
    url: "https://www.supremecourt.gov/opinions/slipopinion/26",
    method: "GET",
  },
  {
    id: "courtlistener_search_api",
    channel: "Federal court dockets (RECAP)",
    name: "CourtListener Search API (RECAP dockets)",
    url: "https://www.courtlistener.com/api/rest/v4/search/?type=r&q=tariff",
    method: "GET",
  },
  {
    id: "gao_reports_rss",
    channel: "Oversight, audits & agency findings",
    name: "GAO Reports & Testimonies RSS",
    url: "https://www.gao.gov/rss/reports.xml",
    method: "GET",
  },
  {
    id: "oversight_gov_rss",
    channel: "Inspector General reports",
    name: "Oversight.gov IG Reports",
    url: "https://www.oversight.gov/reports",
    method: "GET",
  },
];

async function probeOne(src) {
  const started = new Date().toISOString();
  const headers = { "User-Agent": UA, Accept: "*/*" };
  if (src.method === "POST") headers["Content-Type"] = "application/json";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    const res = await fetch(src.url, {
      method: src.method,
      headers,
      body: src.body,
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(timer);
    const ct = res.headers.get("content-type") || "";
    const finalUrl = res.url;
    if (src.binary && res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      const outPath = path.join(OUT_DIR, `${src.id}.zip`);
      fs.writeFileSync(outPath, buf);
      return {
        id: src.id,
        name: src.name,
        channel: src.channel,
        url: src.url,
        finalUrl,
        fetchedAt: started,
        status: res.status,
        contentType: ct,
        bytes: buf.length,
        savedTo: outPath,
      };
    }
    const text = await res.text();
    const outExt = ct.includes("json") ? "json" : ct.includes("xml") ? "xml" : "txt";
    const outPath = path.join(OUT_DIR, `probe_${src.id}.${outExt}`);
    fs.writeFileSync(outPath, text.slice(0, 500_000), "utf8");
    return {
      id: src.id,
      name: src.name,
      channel: src.channel,
      url: src.url,
      finalUrl,
      fetchedAt: started,
      status: res.status,
      contentType: ct,
      bytes: Buffer.byteLength(text, "utf8"),
      snippet: text.slice(0, 450).replace(/\s+/g, " "),
    };
  } catch (err) {
    return {
      id: src.id,
      name: src.name,
      channel: src.channel,
      url: src.url,
      fetchedAt: started,
      status: "ERROR",
      error: String(err?.message || err),
    };
  }
}

async function main() {
  const results = [];
  for (const s of SOURCES) {
    const r = await probeOne(s);
    results.push(r);
    console.log(`[${r.status}] ${r.id} (${r.bytes ?? 0} B) ${r.contentType ?? r.error ?? ""}`);
  }
  const summaryPath = path.join(OUT_DIR, "probe-summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify(results, null, 2), "utf8");
  console.log(`\nSaved ${results.length} probe results to ${summaryPath}`);
}

main();
