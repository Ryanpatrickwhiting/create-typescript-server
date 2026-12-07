// Final verification helper:
// 1. Check White House HTML article:published_time for EO 14435 & EO 14436
// 2. Binary-search Clerk of the House 2026 roll call XMLs for April 30, 2026 (DHS funding bill!)
// 3. Check House Lobbying Disclosure new URL (from disclosurespreview.house.gov)
// 4. Score the pre-registered KXEOWEEK White House RSS / Federal Register lead-time test
import fs from "node:fs";
import path from "node:path";

const DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
const UA = "research-readonly/1.0";

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"));
  return m ? m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : null;
}

async function fetchText(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow" });
  return { status: r.status, finalUrl: r.url, text: await r.text() };
}

async function main() {
  // 1. Check House LDA new URL
  const hlda = await fetchText("https://disclosurespreview.house.gov/");
  const ldaLinks = [...new Set(hlda.text.match(/https?:\/\/[^\s"'<>]+/g) || [])].filter((u) => /lda|lobby|house\.gov|senate\.gov/i.test(u));
  console.log("House LDA redirect links:", ldaLinks.slice(0, 10));
  // Probe lda.gov and its API!
  const ldaGov = await fetchText("https://lda.gov/api/v1/filings/?page_size=2");
  console.log("lda.gov API:", ldaGov.status, ldaGov.finalUrl, ldaGov.text.slice(0, 350).replace(/\s+/g, " "));
  fs.writeFileSync(path.join(DIR, "probe_lda_gov.json"), ldaGov.text.slice(0, 100000), "utf8");

  // 2. Check White House HTML pages for EO 14436 (Oct 16) and EO 14435 (Oct 5) via sitemap or presidential-actions page
  const whPages = [
    ["EO14436_guess", "https://www.whitehouse.gov/presidential-actions/2026/10/implementing-the-lindsey-o-graham-sanctioning-russia-and-iran-act-of-2026/"],
    ["EO14435_guess", "https://www.whitehouse.gov/presidential-actions/2026/10/emergency-tax-relief-on-diesel-fuel/"],
    ["EO14439_check", "https://www.whitehouse.gov/presidential-actions/2026/11/protecting-the-executives-privileges-and-enhancing-efficiencies-in-federal-contracting/"],
  ];
  const whMeta = {};
  for (const [k, u] of whPages) {
    const r = await fetchText(u);
    const pub = r.text.match(/property="article:published_time"\s+content="([^"]+)"/i)?.[1]
      || r.text.match(/"datePublished"\s*:\s*"([^"]+)"/i)?.[1];
    whMeta[k] = { status: r.status, url: r.finalUrl, published: pub };
    console.log(`WH ${k}: [${r.status}] published=${pub}`);
  }

  // 3. Binary search Clerk of the House 2026 roll calls to find April 30, 2026 votes
  // First check roll 100, 150, 200, 250, 300
  async function getHouseRoll(n) {
    const pad = String(n).padStart(3, "0");
    const u = `https://clerk.house.gov/evs/2026/roll${pad}.xml`;
    const r = await fetchText(u);
    if (r.status !== 200) return null;
    return {
      roll: n,
      url: u,
      date: tag(r.text, "action-date"),
      time: tag(r.text, "action-time"),
      legis: tag(r.text, "legis-num"),
      question: tag(r.text, "vote-question"),
      result: tag(r.text, "vote-result"),
      desc: tag(r.text, "vote-desc")?.slice(0, 120),
    };
  }

  console.log("\n=== HOUSE 2026 ROLL CALL PROBE (finding Apr 30, 2026) ===");
  let lo = 1, hi = 450;
  // Find max valid roll first
  for (const n of [100, 150, 200, 250, 300, 350]) {
    const v = await getHouseRoll(n);
    console.log(`  roll ${n}: ${v ? `${v.date} ${v.time} | ${v.legis} | ${v.desc}` : "404"}`);
  }
  // Binary search for 30-Apr-2026
  const targetMs = Date.parse("2026-04-30");
  lo = 1; hi = 250;
  let foundApr = [];
  for (let iter = 0; iter < 9; iter++) {
    const mid = Math.floor((lo + hi) / 2);
    const v = await getHouseRoll(mid);
    if (!v) { hi = mid - 1; continue; }
    const dMs = Date.parse(v.date);
    if (dMs < targetMs) lo = mid + 1;
    else if (dMs > targetMs) hi = mid - 1;
    else {
      // Found Apr 30! Scan +-5 around mid
      for (let k = Math.max(1, mid - 5); k <= mid + 5; k++) {
        const vk = await getHouseRoll(k);
        if (vk && /Apr-2026/.test(vk.date)) foundApr.push(vk);
      }
      break;
    }
  }
  if (!foundApr.length) {
    // Check around lo
    for (let k = Math.max(1, lo - 4); k <= lo + 4; k++) {
      const vk = await getHouseRoll(k);
      if (vk) foundApr.push(vk);
    }
  }
  console.log("House rolls around Apr 30, 2026:");
  for (const v of foundApr) {
    console.log(`  roll ${v.roll} | ${v.date} ${v.time} | ${v.legis} | ${v.question} -> ${v.result} | ${v.desc}`);
  }

  // 4. Also check Federal Register API for Public Law / DHS funding bill or SCOTUS slip opinion PDF metadata
  // Check SCOTUS 25-term (OT 2025, Feb 20, 2026) slip opinion list
  const sc25 = await fetchText("https://www.supremecourt.gov/opinions/slipopinion/25");
  const vosMatch = sc25.text.match(/<tr[^>]*>[\s\S]*?V\.O\.S\.[\s\S]*?<\/tr>/i)?.[0]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const vosPdf = sc25.text.match(/href="([^"]*24-1287[^"]*\.pdf|[^"]*25-250[^"]*\.pdf)"/i)?.[1];
  console.log("\nSCOTUS OT 2025 V.O.S. row:", vosMatch, "| pdf:", vosPdf);

  fs.writeFileSync(path.join(DIR, "final-details.json"), JSON.stringify({ ldaLinks, whMeta, foundApr, vosMatch, vosPdf }, null, 2), "utf8");
}

main().catch(console.error);
