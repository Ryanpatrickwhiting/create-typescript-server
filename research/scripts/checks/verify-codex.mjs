// Spot-checks of the Codex agent's report against the sources it cites. Read-only.
import fs from "node:fs";
const UA = { "User-Agent": "research-readonly/1.0" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const K = "https://api.elections.kalshi.com/trade-api/v2";

// 1. Petition market: unique trades, total contracts, and the Sept 17 ET window.
{
  const byId = new Map();
  for (const base of [`${K}/historical/trades`, `${K}/markets/trades`]) {
    let cursor = "";
    do {
      const r = await fetch(`${base}?ticker=KXEFTA2SIGS-27JAN03-AL218&limit=1000${cursor ? `&cursor=${cursor}` : ""}`, { headers: UA });
      if (!r.ok) { console.log(base, r.status); break; }
      const j = await r.json(); for (const t of j.trades ?? []) byId.set(t.trade_id, t); cursor = j.cursor ?? ""; await sleep(650);
    } while (cursor);
  }
  const t = [...byId.values()].map((x) => ({ ts: x.created_time, yes: Number(x.yes_price_dollars), n: Number(x.count_fp) })).sort((a, b) => a.ts.localeCompare(b.ts));
  const w0 = Date.parse("2026-09-17T04:00:00Z"), w1 = Date.parse("2026-09-18T04:00:00Z");
  console.log("petition market: unique trades", t.length, "contracts", t.reduce((s, x) => s + x.n, 0).toFixed(2), "| in Sept 17 ET window:", t.filter((x) => Date.parse(x.ts) >= w0 && Date.parse(x.ts) < w1).length);
  const before = t.filter((x) => Date.parse(x.ts) < w0).at(-1), after = t.find((x) => Date.parse(x.ts) >= w1);
  console.log("  last before:", before?.ts, before?.yes, before?.n, "| first after:", after?.ts, after?.yes, after?.n);
  const m = await (await fetch(`${K}/markets/KXEFTA2SIGS-27JAN03-AL218`, { headers: UA })).json().catch(() => ({}));
  const mm = m.market ?? (await (await fetch(`${K}/historical/markets/KXEFTA2SIGS-27JAN03-AL218`, { headers: UA })).json()).market;
  console.log("  market:", mm?.result, "volume", mm?.volume_fp ?? mm?.volume, "|", (mm?.rules_primary || "").slice(0, 160));
}

// 2. Prices: fund fiscal years, the Pelosi-period index comparison, and the NGL example.
async function adj(sym, from, to) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?period1=${Math.floor(Date.parse(from) / 1000)}&period2=${Math.floor(Date.parse(to) / 1000) + 86400}&interval=1d&events=div`, { headers: UA });
  if (!r.ok) return null;
  const res = (await r.json()).chart.result[0];
  return res.timestamp.map((t, i) => ({ d: new Date(t * 1000).toISOString().slice(0, 10), a: res.indicators.adjclose[0].adjclose[i] })).filter((x) => x.a != null);
}
const ret = (s, a, b) => { const x = s.filter((p) => p.d <= a).at(-1), y = s.filter((p) => p.d <= b).at(-1); return `${x.d}->${y.d} ${((y.a / x.a - 1) * 100).toFixed(2)}%`; };
for (const sym of ["NANC", "GOP", "SPY"]) {
  const s = await adj(sym, "2023-09-25", "2026-10-02"); await sleep(400);
  console.log(sym, "FY24", ret(s, "2023-09-29", "2024-09-30"), "| FY25", ret(s, "2024-09-30", "2025-09-30"), "| FY26", ret(s, "2025-09-30", "2026-09-30"));
}
for (const sym of ["SPY", "XLK"]) { const s = await adj(sym, "2016-12-27", "2026-01-02"); await sleep(400); console.log(sym, "2016-12-30 to 2025-12-31", ret(s, "2016-12-30", "2025-12-31")); }
for (const sym of ["NGL", "AMLP"]) { const s = await adj(sym, "2025-01-10", "2025-02-14"); await sleep(400); console.log(sym, ret(s, "2025-01-14", "2025-02-13")); }

// 3. Do the cited legal documents exist and say what is claimed?
for (const [u, re] of [
  ["https://www.govinfo.gov/content/pkg/USCODE-2024-title5/html/USCODE-2024-title5-partIV-chap131-subchapI-sec13107.htm", /commercial purpose[^.]{0,200}/i],
  ["https://www.govinfo.gov/content/pkg/USCODE-2024-title49/html/USCODE-2024-title49-subtitleI-chap3-subchapI-sec311.htm", /3 full business days[^.]{0,200}|three full business days[^.]{0,200}/i],
  ["https://www.govinfo.gov/content/pkg/BILLS-119sres708ats/html/BILLS-119sres708ats.htm", /event contract[^.]{0,200}|prediction market[^.]{0,200}/i],
]) {
  const r = await fetch(u, { headers: UA }); const b = r.ok ? await r.text() : "";
  console.log(r.status, u.split("/").pop(), "|", (b.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").match(re) || ["(pattern not found)"])[0].slice(0, 220));
  await sleep(400);
}

// 4. The agent's disclosure-delay summary file.
{
  const dir = process.argv[2];
  const f = ["summary.json", "ptr/summary.json", "index/summary.json"].map((x) => `${dir}/${x}`).find((p) => fs.existsSync(p));
  if (!f) console.log("no summary.json found in", dir, fs.readdirSync(dir).filter((x) => !/\.(pdf|html)$/.test(x)).slice(0, 40).join(" "));
  else { const s = JSON.parse(fs.readFileSync(f, "utf8")); console.log("summary keys:", Object.keys(s).slice(0, 20).join(","), JSON.stringify(s).slice(0, 700)); }
}
