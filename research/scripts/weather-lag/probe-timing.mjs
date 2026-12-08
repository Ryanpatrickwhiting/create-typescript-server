// Read-only: time one public tape request with and without min_ts, to choose the cheaper request shape.
// Usage: node scripts/weather-lag/probe-timing.mjs <ticker> <min_ts seconds>
const [ticker, minTs] = process.argv.slice(2);
const API = "https://api.elections.kalshi.com/trade-api/v2";
for (const [label, url] of [
  ["live with min_ts", `${API}/markets/trades?ticker=${ticker}&limit=1000&min_ts=${minTs}`],
  ["live without min_ts", `${API}/markets/trades?ticker=${ticker}&limit=1000`],
  ["historical with min_ts", `${API}/historical/trades?ticker=${ticker}&limit=1000&min_ts=${minTs}`],
  ["live with min_ts again", `${API}/markets/trades?ticker=${ticker}&limit=1000&min_ts=${minTs}`],
]) {
  const t0 = Date.now();
  const r = await fetch(url, { headers: { "user-agent": "research-readonly/1.0" } });
  const j = await r.json();
  console.log(label, "HTTP", r.status, "ms", Date.now() - t0, "trades", (j.trades ?? []).length, "cursor", j.cursor ? "yes" : "no");
  await new Promise((res) => setTimeout(res, 800));
}
