// Fetch exact daily total-return (adjusted close) series for NANC, KRUZ, SAGP, SPY, QQQ
// from Yahoo Finance public chart endpoint, and verify primary reference pages (NBER, CFTC, etc.).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\congress-gemini";
fs.mkdirSync(OUT_DIR, { recursive: true });
const UA = "research-readonly/1.0";

async function fetchYahoo(symbol, period1, period2) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d&includeAdjustedClose=true`;
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`Yahoo ${symbol} HTTP ${res.status}`);
  const data = await res.json();
  const r = data.chart.result[0];
  const ts = r.timestamp;
  const adj = r.indicators.adjclose[0].adjclose;
  const close = r.indicators.quote[0].close;
  const rows = [];
  for (let i = 0; i < ts.length; i++) {
    if (adj[i] != null && Number.isFinite(adj[i])) {
      rows.push({
        date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
        close: close[i],
        adj: adj[i],
      });
    }
  }
  return { symbol, meta: { currency: r.meta.currency, exchangeName: r.meta.exchangeName, firstTradeDate: r.meta.firstTradeDate }, rows };
}

function calcStats(symRows, benchRows, startDate, endDate) {
  const bMap = new Map(benchRows.map((x) => [x.date, x.adj]));
  const aligned = symRows
    .filter((x) => x.date >= startDate && x.date <= endDate && bMap.has(x.date))
    .map((x) => ({ date: x.date, s: x.adj, b: bMap.get(x.date) }));
  if (aligned.length < 2) return null;
  const first = aligned[0];
  const last = aligned[aligned.length - 1];
  const totalRet = last.s / first.s - 1;
  const benchRet = last.b / first.b - 1;
  const years = (Date.parse(last.date) - Date.parse(first.date)) / (365.25 * 86400 * 1000);
  const cagr = Math.pow(1 + totalRet, 1 / years) - 1;
  const benchCagr = Math.pow(1 + benchRet, 1 / years) - 1;

  // Daily returns for vol, beta, alpha, max drawdown
  const rS = [];
  const rB = [];
  let peak = aligned[0].s;
  let maxDD = 0;
  for (let i = 1; i < aligned.length; i++) {
    const ds = aligned[i].s / aligned[i - 1].s - 1;
    const db = aligned[i].b / aligned[i - 1].b - 1;
    rS.push(ds);
    rB.push(db);
    if (aligned[i].s > peak) peak = aligned[i].s;
    const dd = aligned[i].s / peak - 1;
    if (dd < maxDD) maxDD = dd;
  }
  const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const mS = mean(rS);
  const mB = mean(rB);
  let cov = 0, varB = 0, varS = 0;
  for (let i = 0; i < rS.length; i++) {
    cov += (rS[i] - mS) * (rB[i] - mB);
    varB += (rB[i] - mB) ** 2;
    varS += (rS[i] - mS) ** 2;
  }
  const beta = cov / varB;
  const annAlpha = (mS - beta * mB) * 252;
  const annVol = Math.sqrt((varS / (rS.length - 1)) * 252);
  // Tracking error / IR
  const diff = rS.map((v, i) => v - rB[i]);
  const mD = mean(diff);
  const sdD = Math.sqrt(diff.reduce((a, b) => a + (b - mD) ** 2, 0) / (diff.length - 1));
  const ir = (mD * 252) / (sdD * Math.sqrt(252));

  // Calendar years
  const byYear = {};
  for (const yr of ["2023", "2024", "2025", "2026"]) {
    const yrRows = aligned.filter((x) => x.date.startsWith(yr));
    if (yrRows.length >= 2) {
      // For full year after first year, anchor to prior year's last day if available
      const prevIdx = aligned.findIndex((x) => x.date === yrRows[0].date) - 1;
      const base = prevIdx >= 0 ? aligned[prevIdx] : yrRows[0];
      const end = yrRows[yrRows.length - 1];
      byYear[yr] = {
        from: base.date,
        to: end.date,
        fundRetPct: +((end.s / base.s - 1) * 100).toFixed(2),
        benchRetPct: +((end.b / base.b - 1) * 100).toFixed(2),
        excessPct: +(((end.s / base.s) - (end.b / base.b)) * 100).toFixed(2),
      };
    }
  }

  return {
    startDate: first.date,
    endDate: last.date,
    tradingDays: aligned.length,
    totalRetPct: +(totalRet * 100).toFixed(2),
    benchRetPct: +(benchRet * 100).toFixed(2),
    cagrPct: +(cagr * 100).toFixed(2),
    benchCagrPct: +(benchCagr * 100).toFixed(2),
    annVolPct: +(annVol * 100).toFixed(2),
    maxDrawdownPct: +(maxDD * 100).toFixed(2),
    beta: +beta.toFixed(3),
    annAlphaVsBenchPct: +(annAlpha * 100).toFixed(2),
    infoRatio: +ir.toFixed(2),
    byYear,
  };
}

async function main() {
  const p1 = Math.floor(Date.parse("2022-01-01T00:00:00Z") / 1000);
  const p2 = Math.floor(Date.parse("2026-12-08T00:00:00Z") / 1000);
  const syms = ["NANC", "KRUZ", "SAGP", "SPY", "QQQ", "GOP"];
  const series = {};
  for (const s of syms) {
    try {
      series[s] = await fetchYahoo(s, p1, p2);
      console.log(`Fetched ${s}: ${series[s].rows.length} daily bars (${series[s].rows[0]?.date} -> ${series[s].rows.at(-1)?.date})`);
    } catch (err) {
      console.log(`Failed ${s}: ${err.message}`);
    }
  }

  const report = { fetchedAt: new Date().toISOString(), comparisons: {} };
  // Common window for NANC & KRUZ (inception Feb 7, 2023)
  if (series.NANC && series.SPY && series.QQQ) {
    const start = series.NANC.rows[0].date;
    const end = series.NANC.rows.at(-1).date;
    report.comparisons.NANC_vs_SPY = calcStats(series.NANC.rows, series.SPY.rows, start, end);
    report.comparisons.NANC_vs_QQQ = calcStats(series.NANC.rows, series.QQQ.rows, start, end);
  }
  if (series.KRUZ && series.SPY) {
    const start = series.KRUZ.rows[0].date;
    const end = series.KRUZ.rows.at(-1).date;
    report.comparisons.KRUZ_vs_SPY = calcStats(series.KRUZ.rows, series.SPY.rows, start, end);
  }
  if (series.GOP && series.SPY) {
    const start = series.GOP.rows[0].date;
    const end = series.GOP.rows.at(-1).date;
    report.comparisons.GOP_vs_SPY = calcStats(series.GOP.rows, series.SPY.rows, start, end);
  }
  if (series.SAGP && series.SPY) {
    const start = series.SAGP.rows[0].date;
    const end = series.SAGP.rows.at(-1).date;
    report.comparisons.SAGP_vs_SPY = calcStats(series.SAGP.rows, series.SPY.rows, start, end);
  }

  fs.writeFileSync(path.join(OUT_DIR, "etf-benchmarks.json"), JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report.comparisons, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
