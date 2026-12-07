// Parse real example records + timestamps from probed federal sources,
// inspect House 2026FD.xml PTR filings, and map Kalshi Politics/World/Economics series.
import fs from "node:fs";
import path from "node:path";

const DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";

function read(name) {
  const p = path.join(DIR, name);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
}

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"));
  return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : null;
}

function firstItem(xml, itemTag = "item") {
  const m = xml.match(new RegExp(`<${itemTag}[^>]*>([\\s\\S]*?)<\\/${itemTag}>`, "i"));
  return m ? m[1] : null;
}

console.log("=== 1. REAL EXAMPLE RECORDS FROM PROBED SOURCES ===\n");

// Senate Roll Call Menu
{
  const xml = read("probe_senate_roll_call_menu.xml");
  if (xml) {
    const v = firstItem(xml, "vote");
    console.log("SENATE_ROLL_CALL_MENU:", {
      vote_number: tag(v, "vote_number"),
      vote_date: tag(v, "vote_date"),
      issue: tag(v, "issue"),
      question: tag(v, "question"),
      result: tag(v, "result"),
      title: tag(v, "title")?.slice(0, 140),
      yeas: tag(v, "yeas"),
      nays: tag(v, "nays"),
    });
  }
}

// Senate Committee Hearings
{
  const xml = read("probe_senate_committee_hearings.xml");
  if (xml) {
    const m = firstItem(xml, "meeting");
    console.log("SENATE_HEARINGS:", {
      committee: tag(m, "committee"),
      date: tag(m, "date"),
      room: tag(m, "room"),
      matter: tag(m, "matter")?.slice(0, 140),
    });
  }
}

// House Clerk Roll Call XML
{
  const xml = read("probe_house_clerk_vote_sample.xml");
  if (xml) {
    console.log("HOUSE_ROLL_CALL_XML:", {
      congress: tag(xml, "congress"),
      session: tag(xml, "session"),
      rollcall_num: tag(xml, "rollcall-num"),
      legis_num: tag(xml, "legis-num"),
      vote_question: tag(xml, "vote-question"),
      vote_result: tag(xml, "vote-result"),
      action_date: tag(xml, "action-date"),
      action_time: tag(xml, "action-time"),
      vote_desc: tag(xml, "vote-desc")?.slice(0, 120),
    });
  }
}

// GovInfo RSS feeds
for (const [label, file] of [
  ["GOVINFO_BILLS", "probe_govinfo_bills_rss.xml"],
  ["GOVINFO_PLAW", "probe_govinfo_plaw_rss.xml"],
  ["GOVINFO_CCAL", "probe_govinfo_ccal_rss.xml"],
  ["CONGRESS_PRESENTED", "probe_congress_gov_rss_presented.xml"],
  ["CBO_RSS", "probe2_cbo_all_rss.xml"],
  ["WHITEHOUSE_RSS", "probe_whitehouse_actions_rss.xml"],
  ["DOD_CONTRACTS_RSS", "probe_dod_contracts_rss.xml"],
  ["FDA_PRESS_RSS", "probe_fda_press_rss.xml"],
  ["FED_MONETARY_RSS", "probe_fed_monetary_rss.xml"],
  ["GAO_RSS", "probe_gao_reports_rss.xml"],
]) {
  const xml = read(file);
  if (xml) {
    const it = firstItem(xml, "item");
    console.log(label + ":", it ? {
      title: tag(it, "title")?.slice(0, 140),
      pubDate: tag(it, "pubDate"),
      link: tag(it, "link"),
    } : "NO_ITEM (" + xml.slice(0, 120) + ")");
  }
}

// Federal Register Public Inspection
{
  const j = JSON.parse(read("probe_fedreg_public_inspection.json") || "{}");
  const d = j.results?.[0];
  console.log("FEDREG_PUBLIC_INSPECTION:", {
    count: j.count,
    special_filings_updated_at: j.special_filings_updated_at,
    regular_filings_updated_at: j.regular_filings_updated_at,
    sample: d ? {
      document_number: d.document_number,
      title: d.title?.slice(0, 120),
      type: d.type,
      filed_at: d.filed_at,
      publication_date: d.publication_date,
      agencies: d.agencies?.map((a) => a.name),
    } : null,
  });
}

// Federal Register Executive Orders
{
  const j = JSON.parse(read("probe_fedreg_executive_orders.json") || "{}");
  const d = j.results?.[0];
  console.log("FEDREG_EO:", {
    count: j.count,
    sample: d ? {
      document_number: d.document_number,
      eo_num: d.executive_order_number,
      title: d.title?.slice(0, 120),
      signing_date: d.signing_date,
      publication_date: d.publication_date,
    } : null,
  });
}

// OIRA Pending XML
{
  const txt = read("probe2_oira_xml_pending.txt") || read("probe2_oira_xml_pending.xml");
  if (txt) {
    const r = firstItem(txt, "REGACT");
    console.log("OIRA_PENDING:", r ? {
      rin: tag(r, "RIN"),
      agency: tag(r, "AGENCY_CODE"),
      title: tag(r, "TITLE")?.slice(0, 120),
      stage: tag(r, "STAGE"),
      date_received: tag(r, "DATE_RECEIVED"),
      economically_significant: tag(r, "ECONOMICALLY_SIGNIFICANT"),
    } : txt.slice(0, 220).replace(/\s+/g, " "));
  }
}

// USAspending
{
  const lu = read("probe_usaspending_last_updated.json");
  const rc = JSON.parse(read("probe_usaspending_recent_contracts.json") || "{}");
  console.log("USASPENDING:", { last_updated: lu, top_award: rc.results?.[0] });
}

// FPDS Atom
{
  const xml = read("probe2_fpds_atom_feed.xml");
  if (xml) {
    const e = firstItem(xml, "entry");
    console.log("FPDS_ATOM:", e ? {
      title: tag(e, "title")?.slice(0, 140),
      modified: tag(e, "modified"),
      link: e.match(/href="([^"]+)"/)?.[1],
    } : "NO_ENTRY");
  }
}

// openFDA
{
  const j = JSON.parse(read("probe_openfda_drugsfda.json") || "{}");
  const r = j.results?.[0];
  console.log("OPENFDA:", {
    last_updated: j.meta?.last_updated,
    application_number: r?.application_number,
    sponsor_name: r?.sponsor_name,
    latest_sub: r?.submissions?.[0],
  });
}

// SEC EDGAR
{
  const j = JSON.parse(read("probe_sec_edgar_probe.json") || "{}");
  const rec = j.filings?.recent;
  console.log("SEC_EDGAR:", {
    name: j.name,
    cik: j.cik,
    latestForm: rec?.form?.[0],
    filingDate: rec?.filingDate?.[0],
    acceptanceDateTime: rec?.acceptanceDateTime?.[0],
    accessionNumber: rec?.accessionNumber?.[0],
  });
}

// FARA
{
  const j = JSON.parse(read("probe_fara_api.json") || "{}");
  const arr = j.REGISTRANTS_ACTIVE?.ROW || j;
  console.log("FARA:", {
    count: Array.isArray(arr) ? arr.length : Object.keys(j),
    sample: Array.isArray(arr) ? arr[0] : null,
  });
}

// House 2026FD.xml (after unzip)
{
  const xmlPath = path.join(DIR, "house_fd_2026", "2026FD.xml");
  if (fs.existsSync(xmlPath)) {
    const xml = fs.readFileSync(xmlPath, "utf8");
    const members = [...xml.matchAll(/<Member>([\s\S]*?)<\/Member>/g)].map((m) => m[1]);
    const ptrs = members.filter((m) => tag(m, "FilingType") === "P");
    const byType = {};
    for (const m of members) {
      const t = tag(m, "FilingType") || "?";
      byType[t] = (byType[t] || 0) + 1;
    }
    // Sort PTRs by FilingDate descending
    const ptrParsed = ptrs.map((m) => ({
      name: `${tag(m, "First")} ${tag(m, "Last")}`.trim(),
      stateDst: tag(m, "StateDst"),
      filingDate: tag(m, "FilingDate"),
      docId: tag(m, "DocID"),
    }));
    ptrParsed.sort((a, b) => Date.parse(b.filingDate) - Date.parse(a.filingDate));
    const countsByMember = {};
    for (const p of ptrParsed) countsByMember[p.name] = (countsByMember[p.name] || 0) + 1;
    const topFilers = Object.entries(countsByMember).sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log("HOUSE_2026FD_XML:", {
      totalFilings: members.length,
      byType,
      totalPTRs: ptrs.length,
      latestPTR: ptrParsed[0],
      topPTRFilers2026: topFilers,
    });
  }
}

// SCOTUS Slip Opinions
{
  const html = read("probe_scotus_slip_opinions.txt");
  if (html) {
    const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
      .filter((r) => /\d+\/\d+\/\d+/.test(r));
    console.log("SCOTUS_SLIP_26:", { count: rows.length, sample: rows.slice(0, 3) });
  }
}

// Docs.house.gov & Rules.house.gov & USTR & OFAC snippets
for (const [label, file] of [
  ["DOCS_HOUSE", "probe_docs_house_floor.txt"],
  ["RULES_HOUSE", "probe_house_rules_committee.txt"],
  ["USTR", "probe2_ustr_press_releases.txt"],
  ["OFAC", "probe2_ofac_recent_actions.txt"],
  ["SENATE_EFD", "probe_senate_efd_home.txt"],
]) {
  const txt = read(file);
  if (txt) {
    const title = txt.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
    const dates = [...new Set((txt.match(/\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+202[56]\b/g) || []))].slice(0, 5);
    console.log(label + ":", { title, dates });
  }
}

console.log("\n=== 2. KALSHI SERIES MAPPING (Politics, World, Economics) ===\n");
{
  const k = JSON.parse(read("kalshi-series-pwe.json") || "{}");
  console.log("Historical cutoff:", k.historicalCutoff);
  console.log("Category counts:", k.counts);

  // Inspect settlement sources across all 3 categories
  const sourceCounts = {};
  const matches = {
    senate_confirmations_votes: [],
    congress_bills_laws_shutdown: [],
    executive_orders_tariffs_trade: [],
    fed_monetary_macro: [],
    regulatory_fda_fcc_sec_agencies: [],
    scotus_courts: [],
    contracts_procurement_defense: [],
    cabinet_personnel_exits: [],
    foreign_policy_sanctions_world: [],
  };

  const allSeries = [
    ...(k.series?.Politics || []),
    ...(k.series?.World || []),
    ...(k.series?.Economics || []),
  ];

  for (const s of allSeries) {
    const srcs = (s.settlement_sources || []).map((x) => `${x.name} (${x.url})`).join("; ");
    for (const x of s.settlement_sources || []) {
      const key = `${x.name} | ${x.url}`;
      sourceCounts[key] = (sourceCounts[key] || 0) + 1;
    }
    const hay = `${s.ticker} ${s.title} ${srcs}`.toLowerCase();
    const row = {
      cat: s.category,
      ticker: s.ticker,
      title: s.title,
      volume: s.volume ?? 0,
      sources: (s.settlement_sources || []).map((x) => x.name).join(", "),
    };
    if (/confirm|nominee|senate\.gov|cabinet.*confirm|secretary.*confirm/.test(hay)) matches.senate_confirmations_votes.push(row);
    if (/congress\.gov|shutdown|bill|pass.*house|pass.*senate|enacted|public law|continuing resolution|debt ceiling|reconciliation|impeach|filibuster|repeal|legislation|act\b/.test(hay)) matches.congress_bills_laws_shutdown.push(row);
    if (/executive order|whitehouse\.gov|federalregister\.gov|tariff|ustr\.gov|trade deal|section 301|section 232/.test(hay)) matches.executive_orders_tariffs_trade.push(row);
    if (/federalreserve\.gov|fomc|fed.*rate|bls\.gov|bea\.gov|cpi|pce|gdp|payroll|unemployment|treasury/.test(hay)) matches.fed_monetary_macro.push(row);
    if (/fda\.gov|sec\.gov|fcc\.gov|ftc\.gov|epa\.gov|antitrust|merger|approve.*drug|etf.*approv|schedule iii|marijuana|tiktok|ban/.test(hay)) matches.regulatory_fda_fcc_sec_agencies.push(row);
    if (/supremecourt\.gov|supreme court|scotus|courtlistener|indict|convict|sentence|pardon|ruling|overturn/.test(hay)) matches.scotus_courts.push(row);
    if (/defense\.gov|war\.gov|contract|usaspending|pentagon|nasa|budget|defense spending/.test(hay)) matches.contracts_procurement_defense.push(row);
    if (/leave|resign|fire|out\b|appoint|chair|cabinet/.test(hay) && s.category === "Politics") matches.cabinet_personnel_exits.push(row);
    if (/ofac|sanction|ceasefire|treaty|nato|un\b|invasion|strike/.test(hay)) matches.foreign_policy_sanctions_world.push(row);
  }

  console.log("Top 35 settlement_sources across Politics/World/Economics:");
  for (const [k2, v] of Object.entries(sourceCounts).sort((a, b) => b[1] - a[1]).slice(0, 35)) {
    console.log(`  ${String(v).padStart(4)}  ${k2}`);
  }

  console.log("\nMatched series buckets (count & top 10 by volume):");
  const bucketSummary = {};
  for (const [bName, arr] of Object.entries(matches)) {
    arr.sort((a, b) => (b.volume || 0) - (a.volume || 0));
    bucketSummary[bName] = { count: arr.length, top15: arr.slice(0, 15) };
    console.log(`\n--- ${bName} (${arr.length} series) ---`);
    for (const r of arr.slice(0, 10)) {
      console.log(`  [${r.cat}] ${r.ticker.padEnd(28)} vol=${String(r.volume).padStart(10)} | ${r.title.slice(0, 75)} | src: ${r.sources.slice(0, 50)}`);
    }
  }
  fs.writeFileSync(path.join(DIR, "kalshi-mapped-buckets.json"), JSON.stringify(bucketSummary, null, 2), "utf8");
}
