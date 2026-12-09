import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

function kalshiTakerFee(p: number, qty: number, mult = 1): number {
  return Math.ceil(mult * 0.07 * qty * p * (1 - p) * 100) / 100;
}

function novigTakerFee(p: number, qty: number, coeff: number): number {
  return Math.round(coeff * qty * p * (1 - p) * 100000) / 100000;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function parseNovigLevels(rawOrders: any, outcomeId: string): Array<{ price: number; qtyContracts: number }> {
  const arr = rawOrders?.[outcomeId];
  if (!Array.isArray(arr)) return [];
  const byPrice = new Map<number, number>();
  for (const ord of arr) {
    const px = Number(ord.price ?? ord[0]);
    const rawQty = Number(ord.qty ?? ord.quantity ?? ord[1] ?? 0);
    if (!Number.isFinite(px) || !Number.isFinite(rawQty) || rawQty <= 0) continue;
    const contracts = rawQty / 100;
    byPrice.set(px, (byPrice.get(px) ?? 0) + contracts);
  }
  return [...byPrice.entries()]
    .map(([price, qtyContracts]) => ({ price, qtyContracts: +qtyContracts.toFixed(2) }))
    .sort((a, b) => b.price - a.price);
}

function parseKalshiBids(bookJson: any, side: "yes" | "no"): Array<{ price: number; qty: number }> {
  const obFp = bookJson?.orderbook_fp;
  if (obFp) {
    const arr = side === "yes" ? obFp.yes_dollars : obFp.no_dollars;
    if (Array.isArray(arr)) {
      return arr
        .map((lv: any) => ({ price: Number(lv[0]), qty: Number(lv[1]) }))
        .filter((x) => Number.isFinite(x.price) && x.qty > 0)
        .sort((a, b) => b.price - a.price);
    }
  }
  const ob = bookJson?.orderbook;
  if (ob) {
    const arr = side === "yes" ? ob.yes : ob.no;
    if (Array.isArray(arr)) {
      return arr
        .map((lv: any) => ({ price: Number(lv[0]) / 100, qty: Number(lv[1]) }))
        .filter((x) => Number.isFinite(x.price) && x.qty > 0)
        .sort((a, b) => b.price - a.price);
    }
  }
  return [];
}

// Team alias tokens so "Detroit Red Wings" matches "Detroit" or "Red Wings" or "DET"
function teamTokens(name: string): string[] {
  const words = norm(name).split(" ").filter((w) => w.length >= 3 && !["the", "los", "new", "san", "st", "las", "bay"].includes(w));
  return [...new Set([norm(name), ...words])];
}

function matchesTeam(haystack: string, teamName: string): boolean {
  const h = norm(haystack);
  const full = norm(teamName);
  if (h.includes(full)) return true;
  // Special city pairs
  const special: Record<string, string[]> = {
    "new york knicks": ["new york k", "knicks"],
    "new york islanders": ["new york i", "islanders"],
    "new york rangers": ["new york r", "rangers"],
    "new york giants": ["new york g", "giants"],
    "new york jets": ["new york j", "jets"],
    "los angeles lakers": ["los angeles l", "lakers"],
    "los angeles clippers": ["los angeles c", "clippers"],
    "los angeles kings": ["los angeles", "kings"],
    "los angeles rams": ["los angeles r", "rams"],
    "los angeles chargers": ["los angeles c", "chargers"],
    "new jersey devils": ["new jersey", "devils"],
    "san jose sharks": ["san jose", "sharks"],
    "st louis blues": ["st louis", "blues"],
    "tampa bay lightning": ["tampa bay", "lightning"],
    "tampa bay buccaneers": ["tampa bay", "buccaneers"],
    "green bay packers": ["green bay", "packers"],
    "kansas city chiefs": ["kansas city", "chiefs"],
    "las vegas raiders": ["las vegas", "raiders"],
    "vegas golden knights": ["vegas", "golden knights"],
    "new england patriots": ["new england", "patriots"],
    "new orleans pelicans": ["new orleans", "pelicans"],
    "new orleans saints": ["new orleans", "saints"],
    "golden state warriors": ["golden state", "warriors"],
    "oklahoma city thunder": ["oklahoma city", "thunder"],
    "san antonio spurs": ["san antonio", "spurs"],
  };
  if (special[full]) {
    return special[full].some((s) => h.includes(s));
  }
  const toks = teamTokens(teamName);
  return toks.some((t) => t.length >= 4 && h.includes(t));
}

async function main() {
  logProgress("probe_novig_kalshi_match", "started");

  // Fetch sequentially on Novig
  const nEvRes = await politeFetch("https://api.novig.com/v3/public/catalog/events?league=NBA,NHL,NFL&limit=200");
  const nMktRes = await politeFetch("https://api.novig.com/v3/public/catalog/markets?league=NBA,NHL,NFL&marketType=MONEY&eventStatus=OPEN_PREGAME,OPEN_INGAME&limit=200");

  const nEvents = Array.isArray((nEvRes.json as any)?.items) ? (nEvRes.json as any).items : [];
  const nMarkets = Array.isArray((nMktRes.json as any)?.items) ? (nMktRes.json as any).items : [];
  const evMap = new Map<string, any>();
  for (const e of nEvents) evMap.set(e.eventId, e);

  // Fetch Kalshi open game markets sequentially and group by event_ticker
  const kalshiEventsByLeague: Record<string, Array<{ eventTicker: string; markets: any[] }>> = {};
  for (const [lg, ser] of [["NBA", "KXNBAGAME"], ["NHL", "KXNHLGAME"], ["NFL", "KXNFLGAME"]] as const) {
    const r = await politeFetch(`https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${ser}&status=open&limit=200`);
    const mkts = Array.isArray((r.json as any)?.markets) ? (r.json as any).markets : [];
    const byEv = new Map<string, any[]>();
    for (const m of mkts) {
      const et = m.event_ticker ?? "";
      if (!byEv.has(et)) byEv.set(et, []);
      byEv.get(et)!.push(m);
    }
    kalshiEventsByLeague[lg] = [...byEv.entries()].map(([eventTicker, markets]) => ({ eventTicker, markets }));
    console.log(`Kalshi ${ser}: ${mkts.length} markets across ${kalshiEventsByLeague[lg].length} games`);
  }

  const sortedNovig = nMarkets
    .filter((m: any) => m.marketType === "MONEY" && Array.isArray(m.outcomes) && m.outcomes.length === 2)
    .map((m: any) => ({ m, ev: evMap.get(m.eventId) }))
    .filter((x: any) => x.ev && (x.ev.description ?? "").includes("@"))
    .sort((a: any, b: any) => (a.m.startsTs ?? 0) - (b.m.startsTs ?? 0));

  // Take 5 NHL + 5 NBA + 5 NFL soonest games
  const picked: any[] = [];
  for (const lg of ["NHL", "NBA", "NFL"]) {
    picked.push(...sortedNovig.filter((x: any) => x.ev.league === lg).slice(0, 5));
  }

  const comparisons: any[] = [];
  let cacheCheck: any = null;
  let rawSample: any = null;

  for (const { m, ev } of picked) {
    const parts = ev.description.split("@").map((s: string) => s.trim());
    if (parts.length !== 2) continue;
    const [awayFull, homeFull] = parts;
    const kEvList = kalshiEventsByLeague[ev.league] ?? [];

    const startUtc = new Date(m.startsTs);
    const startEt = new Date(m.startsTs - 5 * 3600 * 1000);
    const dayStr = String(startEt.getUTCDate()).padStart(2, "0");
    const dayStrNext = String(startUtc.getUTCDate()).padStart(2, "0");

    const kEvMatch = kEvList.find((ke) => {
      if (ke.markets.length < 2) return false;
      const combined = ke.markets.map((km: any) => `${km.title ?? ""} ${km.yes_sub_title ?? ""}`).join(" | ");
      const okTeams = matchesTeam(combined, awayFull) && matchesTeam(combined, homeFull);
      if (!okTeams) return false;
      return ke.eventTicker.includes(`26DEC${dayStr}`) || ke.eventTicker.includes(`26DEC${dayStrNext}`);
    });

    if (!kEvMatch) {
      console.log(`  No match [${ev.league}] ${ev.description} (ET day=${dayStr})`);
      continue;
    }
    const kMatches = kEvMatch.markets;

    const out0 = m.outcomes[0];
    const out1 = m.outcomes[1];
    const km0 = kMatches.find((km: any) => matchesTeam(km.yes_sub_title ?? "", out0.name));
    const km1 = kMatches.find((km: any) => matchesTeam(km.yes_sub_title ?? "", out1.name) && km.ticker !== km0?.ticker);

    if (!km0 || !km1) {
      console.log(`  No outcome map [${ev.league}] ${ev.description}: out0=${out0.name}, kYes=${kMatches.map((x: any) => x.yes_sub_title).join("/")}`);
      continue;
    }

    // Fetch Novig book and Kalshi book concurrently (different hosts -> <200ms skew!)
    const [nBookRes, kBookRes] = await Promise.all([
      politeFetch(`https://api.novig.com/v3/public/catalog/markets/${m.marketId}/book`),
      politeFetch(`https://api.elections.kalshi.com/trade-api/v2/markets/${km0.ticker}/orderbook`),
    ]);

    if (!rawSample && nBookRes.ok) {
      rawSample = {
        event: ev.description,
        novigMarketId: m.marketId,
        headers: { cacheControl: nBookRes.cacheControl, age: nBookRes.age, date: nBookRes.dateHeader },
        novigBook: nBookRes.json,
      };
    }

    if (!cacheCheck && nBookRes.ok && (m.volume ?? 0) > 0) {
      await new Promise((r) => setTimeout(r, 3000));
      const nBookRes2 = await politeFetch(`https://api.novig.com/v3/public/catalog/markets/${m.marketId}/book`);
      const nTrades = await politeFetch(`https://api.novig.com/v3/public/catalog/markets/${m.marketId}/trades?limit=5`);
      cacheCheck = {
        event: ev.description,
        read1: { ts: nBookRes.timestampUtc, seq: (nBookRes.json as any)?.seq, age: nBookRes.age, cc: nBookRes.cacheControl },
        read2: { ts: nBookRes2.timestampUtc, seq: (nBookRes2.json as any)?.seq, age: nBookRes2.age, cc: nBookRes2.cacheControl },
        latest_trades: (nTrades.json as any)?.items?.slice(0, 5) ?? nTrades.json,
      };
    }

    const nOrders = (nBookRes.json as any)?.orders ?? {};
    const nOut0Bids = parseNovigLevels(nOrders, out0.outcomeId);
    const nOut1Bids = parseNovigLevels(nOrders, out1.outcomeId);

    const nBid = nOut0Bids[0] ?? null;
    const nAsk = nOut1Bids[0] ? { price: +(1 - nOut1Bids[0].price).toFixed(4), qtyContracts: nOut1Bids[0].qtyContracts } : null;

    const kYesBids = parseKalshiBids(kBookRes.json, "yes");
    const kNoBids = parseKalshiBids(kBookRes.json, "no");
    const kBid = kYesBids[0] ?? null;
    const kAsk = kNoBids[0] ? { price: +(1 - kNoBids[0].price).toFixed(4), qty: kNoBids[0].qty } : null;

    const isLive = ev.status === "OPEN_INGAME";
    const nCoeff = Number(isLive ? m.fee?.live?.coefficient ?? 0.06 : m.fee?.preGame?.coefficient ?? 0.03);
    const skewMs = Math.abs(Date.parse(nBookRes.timestampUtc) - Date.parse(kBookRes.timestampUtc));

    // Dir 1: Buy out0 on Novig (nAsk) + Buy out1 (NO) on Kalshi (1 - kBid)
    let dir1: any = null;
    if (nAsk && kBid) {
      const gross = +(kBid.price - nAsk.price).toFixed(4);
      const topQty = Math.floor(Math.min(nAsk.qtyContracts, kBid.qty));
      const pN = nAsk.price;
      const pK = +(1 - kBid.price).toFixed(4);
      const fN = novigTakerFee(pN, 100, nCoeff) / 100;
      const fK = kalshiTakerFee(pK, 100, 1) / 100;
      dir1 = {
        grossCents: +(gross * 100).toFixed(2),
        netTT_Cents: +((gross - fN - fK) * 100).toFixed(2),
        netKMaker_Cents: +((gross - fN) * 100).toFixed(2),
        topQty,
      };
    }

    // Dir 2: Buy out0 on Kalshi (kAsk) + Buy out1 on Novig (1 - nBid)
    let dir2: any = null;
    if (kAsk && nBid) {
      const gross = +(nBid.price - kAsk.price).toFixed(4);
      const topQty = Math.floor(Math.min(kAsk.qty, nBid.qtyContracts));
      const pK = kAsk.price;
      const pN = +(1 - nBid.price).toFixed(4);
      const fN = novigTakerFee(pN, 100, nCoeff) / 100;
      const fK = kalshiTakerFee(pK, 100, 1) / 100;
      dir2 = {
        grossCents: +(gross * 100).toFixed(2),
        netTT_Cents: +((gross - fN - fK) * 100).toFixed(2),
        netNMaker_Cents: +((gross - fK) * 100).toFixed(2),
        topQty,
      };
    }

    const nMid = nBid && nAsk ? +((nBid.price + nAsk.price) / 2).toFixed(4) : null;
    const kMid = kBid && kAsk ? +((kBid.price + kAsk.price) / 2).toFixed(4) : null;
    const midDiffCents = nMid != null && kMid != null ? +((nMid - kMid) * 100).toFixed(2) : null;

    comparisons.push({
      league: ev.league,
      event: ev.description,
      status: ev.status,
      startsUtc: startUtc.toISOString(),
      tsUtc: nBookRes.timestampUtc,
      skewMs,
      team0: out0.name,
      novigMarketId: m.marketId,
      novigVoids: m.voids,
      novigFeeCoeff: nCoeff,
      novigVol: m.volume,
      novigOI: m.openInterest,
      novigCache: { cc: nBookRes.cacheControl, age: nBookRes.age },
      novigBbo: { bid: nBid, ask: nAsk, spreadCents: nBid && nAsk ? +((nAsk.price - nBid.price) * 100).toFixed(2) : null },
      kalshiTicker: km0.ticker,
      kalshiVol24h: km0.volume_24h_fp ?? km0.volume_24h,
      kalshiBbo: { bid: kBid, ask: kAsk, spreadCents: kBid && kAsk ? +((kAsk.price - kBid.price) * 100).toFixed(2) : null },
      midDiffCents,
      buyNovig_sellKalshi: dir1,
      buyKalshi_sellNovig: dir2,
    });

    console.log(
      `MATCH [${ev.league}] ${ev.description} (${out0.name}) skew=${skewMs}ms | N: ${nBid?.price}(${nBid?.qtyContracts})/${nAsk?.price}(${nAsk?.qtyContracts}) | K: ${kBid?.price}(${kBid?.qty})/${kAsk?.price}(${kAsk?.qty}) | midDiff=${midDiffCents}c | gross=(${dir1?.grossCents}c, ${dir2?.grossCents}c) | netTT=(${dir1?.netTT_Cents}c, ${dir2?.netTT_Cents}c)`
    );
  }

  // Quick check: Metaculus public resolved question + HTML check for community prediction visibility
  const mcResolved = await politeFetch("https://www.metaculus.com/api/posts/?limit=3&statuses=resolved&forecast_type=binary&order_by=-forecasts_count");
  const mcHtml = await politeFetch("https://www.metaculus.com/questions/41141/");

  saveJson("probe-novig-kalshi-match.json", {
    ts: new Date().toISOString(),
    matched_count: comparisons.length,
    cache_check: cacheCheck,
    comparisons,
    raw_sample: rawSample,
    metaculus_resolved_check: {
      status: mcResolved.status,
      sample: Array.isArray((mcResolved.json as any)?.results)
        ? (mcResolved.json as any).results.slice(0, 2).map((p: any) => ({
            id: p.id,
            title: p.title,
            latest: p.question?.aggregations?.recency_weighted?.latest ?? null,
          }))
        : null,
    },
    metaculus_html_41141: {
      status: mcHtml.status,
      bytes: mcHtml.text.length,
      has_community_pct_in_html: /\b\d{1,2}\.\d%|\b\d{1,2}%/.test(mcHtml.text),
    },
  });
  logProgress("probe_novig_kalshi_match", `ok_matched_${comparisons.length}_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_novig_kalshi_match", `error_${e.message}`);
  process.exit(1);
});
