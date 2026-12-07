// Verify primary URLs (NBER, CFTC, SEC, DOJ, Congress.gov STOCK Act, ACWI benchmark for SAGP, House LDA).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
const UA = "research-readonly/1.0";

const URLS = [
  ["nber_w34524", "https://www.nber.org/papers/w34524"],
  ["nber_w35041", "https://www.nber.org/papers/w35041"],
  ["nber_w18602", "https://www.nber.org/papers/w18602"],
  ["nber_w17420", "https://www.nber.org/papers/w17420"],
  ["stock_act_pl112_105", "https://www.congress.gov/bill/112th-congress/senate-bill/2038/text"],
  ["ecfr_180_1", "https://www.ecfr.gov/api/versioner/v1/full/2026-12-01/title-17.xml?chapter=I&part=180&section=180.1"],
  ["house_lda_public", "https://disclosurespreview.house.gov/"],
  ["house_lda_xml_2026", "https://lda.senate.gov/system/public/"],
  ["cftc_press_releases", "https://www.cftc.gov/PressRoom/PressReleases"],
  ["kalshi_rulebook", "https://kalshi.com/regulatory/rules"],
  ["sec_collins_pr", "https://www.sec.gov/newsroom/press-releases/2018-151"],
  ["sec_buyer_pr", "https://www.sec.gov/newsroom/press-releases/2022-128"],
];

async function fetchYahoo(symbol, period1, period2) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d&includeAdjustedClose=true`;
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  const data = await res.json();
  const r = data.chart.result[0];
  const ts = r.timestamp;
  const adj = r.indicators.adjclose[0].adjclose;
  const rows = [];
  for (let i = 0; i < ts.length; i++) {
    if (adj[i] != null && Number.isFinite(adj[i])) rows.push({ date: new Date(ts[i] * 1000).toISOString().slice(0, 10), adj: adj[i] });
  }
  return rows;
}

async function main() {
  const results = {};
  for (const [id, url] of URLS) {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 15000);
      const res = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: c.signal });
      clearTimeout(t);
      const txt = await res.text();
      const title = txt.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim();
      const metaDesc = txt.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i)?.[1]?.slice(0, 260);
      results[id] = { url, finalUrl: res.url, status: res.status, bytes: txt.length, title, metaDesc };
      console.log(`[${res.status}] ${id}: ${title || txt.slice(0, 100).replace(/\s+/g, " ")}`);
      if (id === "cftc_press_releases" && res.ok) {
        fs.writeFileSync(path.join(OUT_DIR, "cftc_press_releases.html"), txt, "utf8");
      }
      if ((id === "nber_w34524" || id === "nber_w35041") && res.ok) {
        fs.writeFileSync(path.join(OUT_DIR, `${id}.html`), txt, "utf8");
      }
    } catch (e) {
      results[id] = { url, status: "ERROR", error: String(e.message) };
      console.log(`[ERR] ${id}: ${e.message}`);
    }
  }

  // Also SAGP vs ACWI
  const p1 = Math.floor(Date.parse("2022-01-25T00:00:00Z") / 1000);
  const p2 = Math.floor(Date.parse("2026-12-08T00:00:00Z") / 1000);
  const sagp = await fetchYahoo("SAGP", p1, p2);
  const acwi = await fetchYahoo("ACWI", p1, p2);
  const aMap = new Map(acwi.map((x) => [x.date, x.adj]));
  const aligned = sagp.filter((x) => aMap.has(x.date)).map((x) => ({ date: x.date, s: x.adj, a: aMap.get(x.date) }));
  const years = (Date.parse(aligned.at(-1).date) - Date.parse(aligned[0].date)) / (365.25 * 86400 * 1000);
  const sRet = aligned.at(-1).s / aligned[0].s - 1;
  const aRet = aligned.at(-1).a / aligned[0].a - 1;
  results.SAGP_vs_ACWI = {
    startDate: aligned[0].date,
    endDate: aligned.at(-1).date,
    sagpTotalRetPct: +(sRet * 100).toFixed(2),
    acwiTotalRetPct: +(aRet * 100).toFixed(2),
    sagpCagrPct: +((Math.pow(1 + sRet, 1 / years) - 1) * 100).toFixed(2),
    acwiCagrPct: +((Math.pow(1 + aRet, 1 / years) - 1) * 100).toFixed(2),
  };
  console.log("SAGP_vs_ACWI:", results.SAGP_vs_ACWI);
  fs.writeFileSync(path.join(OUT_DIR, "primary-refs-check.json"), JSON.stringify(results, null, 2), "utf8");
}

main().catch(console.error);
