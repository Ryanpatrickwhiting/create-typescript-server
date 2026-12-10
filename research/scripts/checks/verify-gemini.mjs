// Spot-checks of the Gemini agent's report against the sources it cites. Read-only.
import fs from "node:fs";
const UA = { "User-Agent": "research-readonly/1.0" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function text(url) { const r = await fetch(url, { headers: UA }); return { status: r.status, body: await r.text() }; }

// 1. ETF total returns from Yahoo's chart endpoint (adjusted close), 2023-02-07 to today.
async function tr(sym, from) {
  const p1 = Math.floor(Date.parse(from) / 1000), p2 = Math.floor(Date.now() / 1000);
  const r = await text(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?period1=${p1}&period2=${p2}&interval=1d&events=div`);
  if (r.status !== 200) return `${sym}: HTTP ${r.status}`;
  const res = JSON.parse(r.body).chart.result[0];
  const adj = res.indicators.adjclose[0].adjclose, ts = res.timestamp;
  const i0 = adj.findIndex((v) => v != null); let i1 = adj.length - 1; while (adj[i1] == null) i1--;
  return `${sym}: ${new Date(ts[i0] * 1000).toISOString().slice(0, 10)} ${adj[i0].toFixed(2)} -> ${new Date(ts[i1] * 1000).toISOString().slice(0, 10)} ${adj[i1].toFixed(2)} = ${((adj[i1] / adj[i0] - 1) * 100).toFixed(2)}% (${i1 - i0 + 1} days)`;
}
for (const [s, f] of [["NANC", "2023-02-07"], ["SPY", "2023-02-07"], ["QQQ", "2023-02-07"], ["GOP", "2023-02-07"], ["KRUZ", "2023-02-07"], ["SAGP", "2022-01-25"], ["ACWI", "2022-01-25"], ["SPY", "2022-01-25"]]) {
  try { console.log(await tr(s, f)); } catch (e) { console.log(s, "error", String(e).slice(0, 100)); }
  await sleep(500);
}

// 2. Senate roll-call XML: counts and timestamps.
for (const u of ["https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00120.xml", "https://www.senate.gov/legislative/LIS/roll_call_votes/vote1191/vote_119_1_00015.xml"]) {
  const r = await text(u);
  const g = (t) => (r.body.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1]?.trim();
  console.log(r.status, u.split("/").pop(), "|", g("vote_date"), "| modified", g("modify_date"), "|", (g("vote_question_text") || g("question") || "").slice(0, 60), "|", (g("vote_document_text") || "").slice(0, 60), "| yeas", g("yeas"), "nays", g("nays"), "|", g("vote_result"));
  if (u.includes("00015")) { const m = r.body.match(/<member>[\s\S]*?<last_name>Tillis<\/last_name>[\s\S]*?<vote_cast>(.*?)<\/vote_cast>/); console.log("  Tillis:", m?.[1]); }
  await sleep(500);
}

// 3. Lobbying API.
{ const r = await text("https://lda.gov/api/v1/filings/?filing_year=2026&ordering=-dt_posted&page_size=1"); let j = {}; try { j = JSON.parse(r.body); } catch {} console.log("lda.gov", r.status, "count", j.count, "latest", j.results?.[0]?.dt_posted, j.results?.[0]?.filing_type_display); }

// 4. House 2026 disclosure index from the agent's download (count rows by type).
{ const dir = process.argv[2]; const f = fs.readdirSync(dir).find((x) => /\.xml$/i.test(x)); const x = fs.readFileSync(`${dir}/${f}`, "utf8");
  const members = [...x.matchAll(/<Member>([\s\S]*?)<\/Member>/g)].map((m) => ({ type: (m[1].match(/<FilingType>(.*?)</) || [])[1], last: (m[1].match(/<Last>(.*?)</) || [])[1], first: (m[1].match(/<First>(.*?)</) || [])[1] }));
  const p = members.filter((m) => m.type === "P"); const by = {}; for (const m of p) by[`${m.first} ${m.last}`] = (by[`${m.first} ${m.last}`] || 0) + 1;
  console.log("House 2026 index:", members.length, "filings,", p.length, "type P;", Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v}`).join(", ")); }

// 5. Kalshi: Tillis market tape around the Hegseth vote; tariff ruling market around 15:00Z Feb 20 2026.
const K = "https://api.elections.kalshi.com/trade-api/v2";
async function tape(ticker, minTs, maxTs) {
  const out = [];
  for (const base of [`${K}/historical/trades`, `${K}/markets/trades`]) {
    let cursor = "";
    do {
      const r = await fetch(`${base}?ticker=${ticker}&limit=1000&min_ts=${minTs}&max_ts=${maxTs}${cursor ? `&cursor=${cursor}` : ""}`, { headers: UA });
      if (!r.ok) { console.log(" ", base.split("/").slice(-2).join("/"), r.status); break; }
      const j = await r.json(); out.push(...(j.trades ?? [])); cursor = j.cursor ?? ""; await sleep(650);
    } while (cursor);
  }
  return out.map((t) => ({ ts: t.created_time, yes: Number(t.yes_price_dollars ?? t.yes_price / 100), n: Number(t.count_fp ?? t.count) })).sort((a, b) => a.ts.localeCompare(b.ts));
}
{
  const t = await tape("KXVOTEHEGSETH-26-TT", Date.parse("2025-01-25T01:00:00Z") / 1000, Date.parse("2025-01-25T03:10:00Z") / 1000);
  console.log("Tillis market trades 01:00-03:10Z:", t.length);
  const byMin = new Map(); for (const x of t) { const k = x.ts.slice(11, 16); const b = byMin.get(k) ?? { n: 0, last: 0 }; b.n += x.n; b.last = x.yes; byMin.set(k, b); }
  console.log([...byMin].filter(([k]) => ["01:30", "01:33", "02:10", "02:27"].includes(k) || byMin.get(k).n > 2000).map(([k, v]) => `${k} last ${v.last} n ${Math.round(v.n)}`).join(" ; "));
}
{
  const ev = await (await fetch(`${K}/events?series_ticker=KXDJTVOSTARIFFS&status=settled&with_nested_markets=true`, { headers: UA })).json(); await sleep(650);
  let ms = ev.events?.flatMap((e) => e.markets ?? []) ?? [];
  if (!ms.length) { const h = await (await fetch(`${K}/historical/markets?series_ticker=KXDJTVOSTARIFFS&limit=20`, { headers: UA })).json(); ms = h.markets ?? []; await sleep(650); }
  console.log("tariff markets:", ms.map((m) => `${m.ticker}:${m.result}:${m.close_time}`).join(" "));
  if (ms[0]) {
    const t = await tape(ms[0].ticker, Date.parse("2026-02-20T14:55:00Z") / 1000, Date.parse("2026-02-20T15:06:00Z") / 1000);
    const byMin = new Map(); for (const x of t) { const k = x.ts.slice(11, 16); const b = byMin.get(k) ?? { n: 0, first: x.yes, last: 0 }; b.n += x.n; b.last = x.yes; byMin.set(k, b); }
    console.log([...byMin].map(([k, v]) => `${k} ${v.first}->${v.last} n ${Math.round(v.n)}`).join(" ; "));
  }
}
