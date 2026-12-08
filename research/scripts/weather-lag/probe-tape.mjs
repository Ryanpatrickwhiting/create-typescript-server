// Read-only: check that both public tape endpoints accept ticker + min_ts and show one trade's fields.
// Usage: node scripts/weather-lag/probe-tape.mjs <ticker> <min_ts seconds>
const [ticker, minTs] = process.argv.slice(2);
const API = "https://api.elections.kalshi.com/trade-api/v2";
for (const ep of ["markets/trades", "historical/trades"]) {
  const r = await fetch(`${API}/${ep}?ticker=${ticker}&limit=5&min_ts=${minTs}`, { headers: { "user-agent": "research-readonly/1.0" } });
  const text = await r.text();
  console.log(ep, "HTTP", r.status, text.slice(0, 700));
  await new Promise((res) => setTimeout(res, 800));
}
