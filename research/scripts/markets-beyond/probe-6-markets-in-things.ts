import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

async function main() {
  logProgress("probe6_markets_in_things", "started");
  const results: Record<string, unknown> = {};

  // 1. Pre-launch tokens & points: Pendle public API + Whales Market + Hyperliquid pre-launch check
  const pendleMarkets = await politeFetch("https://api-v2.pendle.finance/core/v1/1/markets/active");
  const whalesHome = await politeFetch("https://pro.whales.market/");
  const whalesApi = await politeFetch("https://api.whales.market/v2/tokens?take=10&page=1");
  const whalesTerms = await politeFetch("https://docs.whales.market/legal/terms-of-use");

  results.prelaunch_points = {
    pendle_eth_active: {
      status: pendleMarkets.status,
      ts: pendleMarkets.timestampUtc,
      count: Array.isArray((pendleMarkets.json as any)?.markets) ? (pendleMarkets.json as any).markets.length : null,
      sample: Array.isArray((pendleMarkets.json as any)?.markets)
        ? (pendleMarkets.json as any).markets.slice(0, 8).map((m: any) => ({
            name: m.name,
            address: m.address,
            expiry: m.expiry,
            liquidityUsd: m.details?.liquidity,
            impliedApy: m.details?.impliedApy,
            underlyingApy: m.details?.underlyingApy,
            ptPrice: m.pt?.price?.usd,
            ytPrice: m.yt?.price?.usd,
          }))
        : pendleMarkets.text.slice(0, 500),
    },
    whales_home: { status: whalesHome.status, ts: whalesHome.timestampUtc, bytes: whalesHome.text.length },
    whales_api: { status: whalesApi.status, ts: whalesApi.timestampUtc, preview: whalesApi.text.slice(0, 800) },
    whales_terms: { status: whalesTerms.status, ts: whalesTerms.timestampUtc, preview: whalesTerms.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1000) },
  };
  console.log(`Pendle=${pendleMarkets.status}, WhalesAPI=${whalesApi.status}`);

  // 2. CS2 / Steam skins: Steam Community Market public priceoverview vs Skinport public API vs CSFloat
  const items = [
    "AK-47 | Redline (Field-Tested)",
    "AWP | Asiimov (Field-Tested)",
    "AK-47 | Slate (Field-Tested)",
    "Kilowatt Case",
    "Dreams & Nightmares Case",
  ];
  const steamPrices: Record<string, unknown> = {};
  for (const name of items) {
    const r = await politeFetch(
      `https://steamcommunity.com/market/priceoverview/?appid=730&currency=1&market_hash_name=${encodeURIComponent(name)}`
    );
    steamPrices[name] = { status: r.status, ts: r.timestampUtc, json: r.json };
  }
  const skinport = await politeFetch("https://api.skinport.com/v1/items?app_id=730&currency=USD");
  const csfloat = await politeFetch("https://csfloat.com/api/v1/listings?limit=10&sort_by=lowest_price&market_hash_name=AK-47%20%7C%20Redline%20(Field-Tested)");
  let skinportMatched: Record<string, unknown> = {};
  if (skinport.ok && Array.isArray(skinport.json)) {
    const map = new Map<string, any>();
    for (const it of skinport.json as any[]) map.set(it.market_hash_name, it);
    for (const name of items) {
      const it = map.get(name);
      if (it) {
        skinportMatched[name] = {
          min_price: it.min_price,
          median_price: it.median_price,
          suggested_price: it.suggested_price,
          quantity: it.quantity,
        };
      }
    }
  }
  results.cs2_skins = {
    steam_prices: steamPrices,
    skinport_status: skinport.status,
    skinport_ts: skinport.timestampUtc,
    skinport_total_items: Array.isArray(skinport.json) ? (skinport.json as any[]).length : null,
    skinport_matched: skinportMatched,
    csfloat_status: csfloat.status,
    csfloat_ts: csfloat.timestampUtc,
    csfloat_preview: csfloat.text.slice(0, 800),
  };
  console.log(`CS2: skinport=${skinport.status} (${(results.cs2_skins as any).skinport_total_items} items), csfloat=${csfloat.status}`);

  // 3. Tickets, Sports Cards, Domains: check public accessibility
  const tickpick = await politeFetch("https://www.tickpick.com/");
  const seatgeekApi = await politeFetch("https://api.seatgeek.com/2/events?per_page=5");
  const fanaticsCollect = await politeFetch("https://www.fanaticscollect.com/");
  const tcgplayer = await politeFetch("https://www.tcgplayer.com/");
  const namebio = await politeFetch("https://namebio.com/");

  results.other_things = {
    tickpick: { status: tickpick.status, ts: tickpick.timestampUtc, bytes: tickpick.text.length },
    seatgeek_api: { status: seatgeekApi.status, ts: seatgeekApi.timestampUtc, preview: seatgeekApi.text.slice(0, 500) },
    fanatics_collect: { status: fanaticsCollect.status, ts: fanaticsCollect.timestampUtc, bytes: fanaticsCollect.text.length },
    tcgplayer: { status: tcgplayer.status, ts: tcgplayer.timestampUtc, bytes: tcgplayer.text.length },
    namebio: { status: namebio.status, ts: namebio.timestampUtc, bytes: namebio.text.length },
  };
  console.log(`Other things: tickpick=${tickpick.status}, seatgeek=${seatgeekApi.status}, fanatics=${fanaticsCollect.status}, namebio=${namebio.status}`);

  saveJson("probe6-markets-in-things.json", results);
  logProgress("probe6_markets_in_things", `ok_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe6_markets_in_things", `error_${e.message}`);
  process.exit(1);
});
