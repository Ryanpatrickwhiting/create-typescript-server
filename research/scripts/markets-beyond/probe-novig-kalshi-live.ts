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

// Parse Novig book: orders keyed by outcomeId -> array of { price, qty } (qty in 1/100 contracts)
// Wait: let's inspect exact book structure dynamically!
function parseNovigLevels(rawOrders: any, outcomeId: string): Array<{ price: number; qtyContracts: number }> {
  const arr = rawOrders?.[outcomeId];
  if (!Array.isArray(arr)) return [];
  // Aggregate resting bids by price descending
  const byPrice = new Map<number, number>();
  for (const ord of arr) {
    const px = Number(ord.price ?? ord[0]);
    const rawQty = Number(ord.qty ?? ord.quantity ?? ord[1] ?? 0);
    if (!Number.isFinite(px) || !Number.isFinite(rawQty) || rawQty <= 0) continue;
    // Per Novig docs: qty on wire is minimal units where 100 = 1 contract ($1 payout)
    const contracts = rawQty / 100;
    byPrice.set(px, (byPrice.get(px) ?? 0) + contracts);
  }
  return [...byPrice.entries()]
    .map(([price, qtyContracts]) => ({ price, qtyContracts: +qtyContracts.toFixed(2) }))
    .sort((a, b) => b.price - a.price);
}

// Parse Kalshi v2 orderbook (handles both orderbook.yes/no and orderbook_fp.yes_dollars/no_dollars)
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

async function main() {
  logProgress("probe_novig_kalshi_live", "started");

  // 1. Fetch Novig open events and MONEY markets for NBA, NHL, NFL
  const [nEvRes, nMktRes] = await Promise.all([
    politeFetch("https://api.novig.com/v3/public/catalog/events?league=NBA,NHL,NFL&limit=200"),
    politeFetch("https://api.novig.com/v3/public/catalog/markets?league=NBA,NHL,NFL&marketType=MONEY&eventStatus=OPEN_PREGAME,OPEN_INGAME&limit=200"),
  ]);
  // wait: both hit api.novig.com — our politeFetch enforces 1150ms spacing on same host automatically!
  // Actually let's check: Promise.all on same host could race state file. Let's call sequentially for same host!
  const nEvents = Array.isArray((nEvRes.json as any)?.items) ? (nEvRes.json as any).items : [];
  const nMarkets = Array.isArray((nMktRes.json as any)?.items) ? (nMktRes.json as any).items : [];
  const evMap = new Map<string, any>();
  for (const e of nEvents) evMap.set(e.eventId, e);

  console.log(`Novig NBA/NHL/NFL: events=${nEvents.length}, MONEY markets=${nMarkets.length}`);

  // 2. Fetch Kalshi open game markets sequentially
  const kalshiByLeague: Record<string, any[]> = {};
  for (const [lg, ser] of [["NBA", "KXNBAGAME"], ["NHL", "KXNHLGAME"], ["NFL", "KXNFLGAME"]] as const) {
    const r = await politeFetch(`https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=${ser}&status=open&limit=100`);
    kalshiByLeague[lg] = Array.isArray((r.json as any)?.markets) ? (r.json as any).markets : [];
    console.log(`Kalshi ${ser}: count=${kalshiByLeague[lg].length}`);
  }

  // Sort Novig MONEY markets by startsTs ascending (soonest games first, highest liquidity)
  const sortedNovig = nMarkets
    .filter((m: any) => m.marketType === "MONEY" && Array.isArray(m.outcomes) && m.outcomes.length === 2)
    .map((m: any) => ({ m, ev: evMap.get(m.eventId) }))
    .filter((x: any) => x.ev && (x.ev.description ?? "").includes("@"))
    .sort((a: any, b: any) => (a.m.startsTs ?? 0) - (b.m.startsTs ?? 0));

  console.log(`Matched Novig MONEY markets with events: ${sortedNovig.length}`);

  const results: any[] = [];
  let rawBookSample: unknown = null;
  let cacheCheck: any = null;

  for (const { m, ev } of sortedNovig.slice(0, 14)) {
    const parts = ev.description.split("@").map((s: string) => s.trim());
    if (parts.length !== 2) continue;
    const [awayFull, homeFull] = parts;
    const awayLast = norm(awayFull).split(" ").pop() ?? "";
    const homeLast = norm(homeFull).split(" ").pop() ?? "";
    const awayFirst = norm(awayFull).split(" ")[0] ?? "";
    const homeFirst = norm(homeFull).split(" ")[0] ?? "";

    const kList = kalshiByLeague[ev.league] ?? [];
    const kMatches = kList.filter((km: any) => {
      const t = norm(`${km.title ?? ""} ${km.subtitle ?? ""}`);
      const hasAway = t.includes(awayLast) || t.includes(awayFirst);
      const hasHome = t.includes(homeLast) || t.includes(homeFirst);
      const kExp = km.expected_expiration_time ? Date.parse(km.expected_expiration_time) : 0;
      const timeOk = !kExp || Math.abs(kExp - m.startsTs) < 48 * 3600 * 1000;
      return hasAway && hasHome && timeOk;
    });
    if (kMatches.length < 2) {
      console.log(`  Skip [${ev.league}] ${ev.description}: kalshi matches=${kMatches.length}`);
      continue;
    }

    // Identify which Kalshi market corresponds to Novig outcome[0] (Team A)
    const out0 = m.outcomes[0];
    const out1 = m.outcomes[1];
    const out0Tokens = norm(out0.name).split(" ").filter((w) => w.length > 2);
    const out1Tokens = norm(out1.name).split(" ").filter((w) => w.length > 2);

    const kmForOut0 = kMatches.find((km: any) => {
      const ys = norm(km.yes_sub_title ?? "");
      return out0Tokens.some((tok) => ys.includes(tok));
    });
    const kmForOut1 = kMatches.find((km: any) => {
      const ys = norm(km.yes_sub_title ?? "");
      return out1Tokens.some((tok) => ys.includes(tok)) && km.ticker !== kmForOut0?.ticker;
    });

    if (!kmForOut0 || !kmForOut1) {
      console.log(`  Skip outcome map [${ev.league}] ${ev.description}: out0=${out0.name}, out1=${out1.name}`);
      continue;
    }

    // Synchronized fetch across TWO DIFFERENT HOSTS (api.novig.com vs api.elections.kalshi.com)
    const [nBookRes, kBook0Res] = await Promise.all([
      politeFetch(`https://api.novig.com/v3/public/catalog/markets/${m.marketId}/book`),
      politeFetch(`https://api.elections.kalshi.com/trade-api/v2/markets/${kmForOut0.ticker}/orderbook`),
    ]);

    if (!rawBookSample && nBookRes.ok) {
      rawBookSample = {
        marketId: m.marketId,
        description: ev.description,
        headers: { cacheControl: nBookRes.cacheControl, age: nBookRes.age, date: nBookRes.dateHeader },
        json: nBookRes.json,
      };
    }

    // On first active game with volume, do a second read 3s later to check edge cache behavior
    if (!cacheCheck && nBookRes.ok && (m.volume ?? 0) > 0) {
      await new Promise((r) => setTimeout(r, 3000));
      const nBookRes2 = await politeFetch(`https://api.novig.com/v3/public/catalog/markets/${m.marketId}/book`);
      const nTradesRes = await politeFetch(`https://api.novig.com/v3/public/catalog/markets/${m.marketId}/trades?limit=5`);
      cacheCheck = {
        event: ev.description,
        read1: { ts: nBookRes.timestampUtc, seq: (nBookRes.json as any)?.seq, age: nBookRes.age, cc: nBookRes.cacheControl },
        read2: { ts: nBookRes2.timestampUtc, seq: (nBookRes2.json as any)?.seq, age: nBookRes2.age, cc: nBookRes2.cacheControl },
        latest_trades: (nTradesRes.json as any)?.items?.slice(0, 5) ?? nTradesRes.json,
      };
    }

    const nOrders = (nBookRes.json as any)?.orders ?? {};
    const nOut0Bids = parseNovigLevels(nOrders, out0.outcomeId);
    const nOut1Bids = parseNovigLevels(nOrders, out1.outcomeId);

    // On Novig, best bid for out0 is nOut0Bids[0], best ask for out0 is 1 - nOut1Bids[0].price (with size nOut1Bids[0].qtyContracts)
    const nBestBid0 = nOut0Bids[0] ?? null;
    const nBestAsk0 = nOut1Bids[0] ? { price: +(1 - nOut1Bids[0].price).toFixed(4), qtyContracts: nOut1Bids[0].qtyContracts } : null;

    // On Kalshi, kmForOut0 is YES=out0, NO=out1
    const kYesBids = parseKalshiBids(kBook0Res.json, "yes");
    const kNoBids = parseKalshiBids(kBook0Res.json, "no");
    const kBestBid0 = kYesBids[0] ?? null;
    const kBestAsk0 = kNoBids[0] ? { price: +(1 - kNoBids[0].price).toFixed(4), qty: kNoBids[0].qty } : null;

    const isLive = ev.status === "OPEN_INGAME";
    const nCoeff = Number(isLive ? m.fee?.live?.coefficient ?? 0.06 : m.fee?.preGame?.coefficient ?? 0.03);

    // Direction 1: Buy out0 on Novig (at nBestAsk0) + Buy out1 (NO) on Kalshi (at 1 - kBestBid0)
    // Cost = nBestAsk0.price + (1 - kBestBid0.price) = 1 - (kBestBid0.price - nBestAsk0.price)
    let dir1: any = null;
    if (nBestAsk0 && kBestBid0) {
      const gross = +(kBestBid0.price - nBestAsk0.price).toFixed(4);
      const maxQty = Math.floor(Math.min(nBestAsk0.qtyContracts, kBestBid0.qty));
      const pN = nBestAsk0.price;
      const pK = +(1 - kBestBid0.price).toFixed(4);
      const fN100 = novigTakerFee(pN, 100, nCoeff);
      const fK100 = kalshiTakerFee(pK, 100, 1);
      const netPerCtTT = +(gross - fN100 / 100 - fK100 / 100).toFixed(5);
      // Maker on Novig (rest at nBestBid0 or cross?) + Taker on Kalshi, or Maker on Kalshi + Taker on Novig:
      // Compare Novig taker-only net (if resting on Kalshi at kBestBid0)
      const netIfKMaker = +(gross - fN100 / 100).toFixed(5);
      dir1 = { grossCents: +(gross * 100).toFixed(2), netTT_Cents: +(netPerCtTT * 100).toFixed(2), netKMaker_NTaker_Cents: +(netIfKMaker * 100).toFixed(2), topQty: maxQty };
    }

    // Direction 2: Buy out0 on Kalshi (at kBestAsk0) + Buy out1 on Novig (at 1 - nBestBid0)
    // Gross = nBestBid0.price - kBestAsk0.price
    let dir2: any = null;
    if (kBestAsk0 && nBestBid0) {
      const gross = +(nBestBid0.price - kBestAsk0.price).toFixed(4);
      const maxQty = Math.floor(Math.min(kBestAsk0.qty, nBestBid0.qtyContracts));
      const pK = kBestAsk0.price;
      const pN = +(1 - nBestBid0.price).toFixed(4);
      const fN100 = novigTakerFee(pN, 100, nCoeff);
      const fK100 = kalshiTakerFee(pK, 100, 1);
      const netPerCtTT = +(gross - fN100 / 100 - fK100 / 100).toFixed(5);
      const netIfNMaker = +(gross - fK100 / 100).toFixed(5);
      dir2 = { grossCents: +(gross * 100).toFixed(2), netTT_Cents: +(netPerCtTT * 100).toFixed(2), netNMaker_KTaker_Cents: +(netIfNMaker * 100).toFixed(2), topQty: maxQty };
    }

    const skewMs = Math.abs(Date.parse(nBookRes.timestampUtc) - Date.parse(kBook0Res.timestampUtc));
    const nSpreadCents = nBestBid0 && nBestAsk0 ? +((nBestAsk0.price - nBestBid0.price) * 100).toFixed(2) : null;
    const kSpreadCents = kBestBid0 && kBestAsk0 ? +((kBestAsk0.price - kBestBid0.price) * 100).toFixed(2) : null;

    results.push({
      league: ev.league,
      event: ev.description,
      status: ev.status,
      startsUtc: new Date(m.startsTs).toISOString(),
      skewMs,
      tsUtc: nBookRes.timestampUtc,
      team0: out0.name,
      novigMarketId: m.marketId,
      novigVoids: m.voids,
      novigFeeCoeff: nCoeff,
      novigVol: m.volume,
      novigOI: m.openInterest,
      novigCache: { cc: nBookRes.cacheControl, age: nBookRes.age },
      novigBbo: { bid: nBestBid0, ask: nBestAsk0, spreadCents: nSpreadCents },
      kalshiTicker: kmForOut0.ticker,
      kalshiVol24h: kmForOut0.volume_24h_fp ?? kmForOut0.volume_24h,
      kalshiBbo: { bid: kBestBid0, ask: kBestAsk0, spreadCents: kSpreadCents },
      buyNovig_sellKalshi: dir1,
      buyKalshi_sellNovig: dir2,
    });

    console.log(
      `[${ev.league}] ${ev.description} (${out0.name}) skew=${skewMs}ms | N: ${nBestBid0?.price}(${nBestBid0?.qtyContracts})/${nBestAsk0?.price}(${nBestAsk0?.qtyContracts}) spr=${nSpreadCents}c | K: ${kBestBid0?.price}(${kBestBid0?.qty})/${kBestAsk0?.price}(${kBestAsk0?.qty}) spr=${kSpreadCents}c | gross=(${dir1?.grossCents ?? "na"}c, ${dir2?.grossCents ?? "na"}c) netTT=(${dir1?.netTT_Cents ?? "na"}c, ${dir2?.netTT_Cents ?? "na"}c)`
    );
  }

  // 3. Also sample Novig player props (NBA POINTS / NFL RECEPTIONS) to check spread & liquidity
  const nPropsRes = await politeFetch(
    "https://api.novig.com/v3/public/catalog/markets?league=NBA,NFL&marketType=POINTS,RECEPTIONS,RECEIVING_YARDS&eventStatus=OPEN_PREGAME&limit=50"
  );
  const nProps = Array.isArray((nPropsRes.json as any)?.items) ? (nPropsRes.json as any).items : [];
  const propsWithVol = nProps.filter((p: any) => (p.volume ?? 0) > 0 || (p.openInterest ?? 0) > 0).slice(0, 6);
  const propBooks: any[] = [];
  for (const p of (propsWithVol.length > 0 ? propsWithVol : nProps.slice(0, 4))) {
    const b = await politeFetch(`https://api.novig.com/v3/public/catalog/markets/${p.marketId}/book`);
    const o0 = p.outcomes?.[0];
    const o1 = p.outcomes?.[1];
    const b0 = o0 ? parseNovigLevels((b.json as any)?.orders, o0.outcomeId)[0] ?? null : null;
    const b1 = o1 ? parseNovigLevels((b.json as any)?.orders, o1.outcomeId)[0] ?? null : null;
    const ask0 = b1 ? { price: +(1 - b1.price).toFixed(4), qtyContracts: b1.qtyContracts } : null;
    propBooks.push({
      description: p.description,
      marketType: p.marketType,
      strike: p.strike,
      volume: p.volume,
      openInterest: p.openInterest,
      ts: b.timestampUtc,
      overBid: b0,
      overAsk: ask0,
      spreadCents: b0 && ask0 ? +((ask0.price - b0.price) * 100).toFixed(2) : null,
    });
  }
  console.log(`Novig player props sampled: ${propBooks.length} (total returned=${nProps.length})`);

  saveJson("probe-novig-kalshi-live.json", {
    ts: new Date().toISOString(),
    matched_count: results.length,
    cache_check: cacheCheck,
    comparisons: results,
    novig_player_props: propBooks,
    raw_book_sample: rawBookSample,
  });
  logProgress("probe_novig_kalshi_live", `ok_matched_${results.length}_reqs_${getRequestCount()}`);
}

main().catch((e) => {
  console.error(e);
  logProgress("probe_novig_kalshi_live", `error_${e.message}`);
  process.exit(1);
});
