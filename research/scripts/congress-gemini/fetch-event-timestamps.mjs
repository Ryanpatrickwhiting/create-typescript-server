// Gather exact primary public timestamps for our 5 case studies + KXEOWEEK multi-event test:
// 1. Senate Roll Call XMLs (119th Cong 1st & 2nd sessions)
// 2. Federal Register API Executive Orders (Oct-Nov 2026)
// 3. White House Presidential Actions RSS (all items with EO titles & pubDates)
// 4. USAspending Moderna BARDA flu contract lookup
import fs from "node:fs";
import path from "node:path";

const DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
const UA = "research-readonly/1.0";

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"));
  return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : null;
}

async function fetchText(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return r.text();
}

async function main() {
  // 1. Senate 119-1 vote menu (2025) & 119-2 (2026, local)
  const menu1 = await fetchText("https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_1.xml");
  fs.writeFileSync(path.join(DIR, "senate_vote_menu_119_1.xml"), menu1, "utf8");
  const menu2 = fs.readFileSync(path.join(DIR, "probe_senate_roll_call_menu.xml"), "utf8");

  function findVotes(xml, regex) {
    const votes = [...xml.matchAll(/<vote>([\s\S]*?)<\/vote>/g)].map((m) => m[1]);
    return votes
      .filter((v) => regex.test(v))
      .map((v) => ({
        vote_number: tag(v, "vote_number"),
        vote_date: tag(v, "vote_date"),
        issue: tag(v, "issue"),
        question: tag(v, "question"),
        result: tag(v, "result"),
        yeas: tag(v, "yeas"),
        nays: tag(v, "nays"),
        title: tag(v, "title")?.slice(0, 140),
      }));
  }

  console.log("=== SENATE 2025 CONFIRMATIONS (Patel, RFK, Hegseth) ===");
  const v2025 = findVotes(menu1, /Patel|Kennedy|Hegseth/i);
  console.log(v2025);

  console.log("\n=== SENATE 2026 (Fed Chair / Warsh / Shelton / DHS funding Apr 30) ===");
  const v2026 = findVotes(menu2, /Warsh|Shelton|Board of Governors|Homeland Security|30-Apr|13-May/i);
  console.log(v2026);

  // Fetch exact individual roll call XML for Kash Patel, RFK Jr., Warsh/Fed Chair, DHS funding to get <vote_date> WITH TIME!
  async function getVoteDetail(cong, sess, num) {
    const padded = String(num).padStart(5, "0");
    const url = `https://www.senate.gov/legislative/LIS/roll_call_votes/vote${cong}${sess}/vote_${cong}_${sess}_${padded}.xml`;
    const xml = await fetchText(url);
    return {
      url,
      vote_date: tag(xml, "vote_date"),
      modify_date: tag(xml, "modify_date"),
      vote_question_text: tag(xml, "vote_question_text"),
      vote_document_text: tag(xml, "vote_document_text"),
      vote_result: tag(xml, "vote_result"),
      yeas: tag(xml, "yeas"),
      nays: tag(xml, "nays"),
    };
  }

  const details = [];
  for (const v of v2025.filter((x) => /On the Nomination/i.test(x.question))) {
    details.push(await getVoteDetail(119, 1, v.vote_number));
  }
  for (const v of v2026.filter((x) => /On the Nomination|On Passage|On the Motion|Homeland/i.test(x.question + " " + x.title)).slice(0, 6)) {
    details.push(await getVoteDetail(119, 2, v.vote_number));
  }
  console.log("\n=== EXACT SENATE ROLL CALL TIMESTAMPS ===");
  console.log(JSON.stringify(details, null, 2));

  // 2. Federal Register Executive Orders Oct 1 - Dec 7, 2026
  const frUrl = "https://www.federalregister.gov/api/v1/documents.json?per_page=50&conditions[presidential_document_type][]=executive_order&conditions[publication_date][gte]=2026-10-01&fields[]=document_number&fields[]=executive_order_number&fields[]=title&fields[]=signing_date&fields[]=publication_date&fields[]=html_url";
  const frRes = JSON.parse(await fetchText(frUrl));
  console.log("\n=== FEDERAL REGISTER EXECUTIVE ORDERS (Oct-Dec 2026) ===");
  for (const d of frRes.results || []) {
    console.log(`  EO ${d.executive_order_number || "?"} | signed=${d.signing_date} | pub=${d.publication_date} | doc=${d.document_number} | ${d.title.slice(0, 75)}`);
  }

  // 3. White House Presidential Actions RSS items (match EO titles!)
  const whXml = fs.readFileSync(path.join(DIR, "probe_whitehouse_actions_rss.xml"), "utf8");
  const whItems = [...whXml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => ({
    title: tag(m[1], "title"),
    pubDate: tag(m[1], "pubDate"),
    link: tag(m[1], "link"),
  }));
  console.log(`\n=== WHITE HOUSE RSS ITEMS (total=${whItems.length}, showing Oct-Dec 2026) ===`);
  for (const it of whItems.slice(0, 25)) {
    console.log(`  ${it.pubDate} | ${it.title.slice(0, 80)}`);
  }

  fs.writeFileSync(
    path.join(DIR, "public-event-timestamps.json"),
    JSON.stringify({ senateDetails: details, fedRegEOs: frRes.results || [], whiteHouseRSS: whItems.slice(0, 40) }, null, 2),
    "utf8"
  );
}

main().catch(console.error);
