import { politeFetch, saveJson, logProgress, getRequestCount } from "./http.ts";

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&quot;/g, '"')
    .replace(/&#x2F;/g, "/")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{2,}/g, "\n");
}

interface Candle {
  start: string;
  low: string;
  high: string;
  open: string;
  close: string;
  volume: string;
}

async function main() {
  logProgress("probe_final_start", `reqs_${getRequestCount()}`);

  // 1. Fetch exact decoded Bitnomial documentation pages
  const bnDocUrls = [
    "https://bitnomial.com/exchange/docs/api/rest/funding-rates/",
    "https://bitnomial.com/exchange/docs/api/rest/charts/",
    "https://bitnomial.com/exchange/docs/api/rest/indexes/",
    "https://bitnomial.com/exchange/docs/market-operations/settlements/digital-asset-perpetual-pricing/",
    "https://bitnomial.com/exchange/docs/market-operations/settlements/securities-perpetual-pricing/",
  ];
  const bnDocsOut: Record<string, unknown> = {};
  for (const u of bnDocUrls) {
    const r = await politeFetch(u);
    const plain = stripHtml(r.text);
    const idx = plain.lastIndexOf("Upcoming Changes");
    const body = idx >= 0 ? plain.slice(idx + 16).trim() : plain;
    bnDocsOut[u] = { status: r.status, bodyLen: body.length, body: body.slice(0, 8000) };
    console.log(`\n=== BNDOC ${u} (HTTP ${r.status}, len=${body.length}) ===`);
    console.log(body.slice(0, 1200));
  }
  saveJson("d-bitnomial-rules-and-api-exact.json", bnDocsOut);

  // 2. Check Kalshi recent SETTLED event total volume (ONLY total volume, NO settlement outcomes or prices!)
  const kSettledSeries = ["KXINX", "KXINXU", "KXNASDAQ100", "KXNASDAQ100U", "KXTNOTEW", "KXTNOTED", "KXWTI", "KXWTIW", "KXGOLDD", "KXGOLDW", "KXEURUSD", "KXUSDJPY"];
  const kSettledVol: Record<string, unknown> = {};
  for (const st of kSettledSeries) {
    const r = await politeFetch(
      `https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=${st}&status=settled&limit=3&with_nested_markets=true`
    );
    const evs = ((r.json as { events?: Array<Record<string, unknown>> })?.events ?? []);
    const rows = evs.map((ev) => {
      const mkts = (ev.markets as Array<Record<string, unknown>>) ?? [];
      const sumVol = mkts.reduce((acc, m) => acc + Number(m.volume_fp ?? 0), 0);
      return {
        event_ticker: ev.event_ticker,
        strike_date: ev.strike_date,
        markets: mkts.length,
        total_volume: Math.round(sumVol),
      };
    });
    kSettledVol[st] = rows;
    console.log(
      `K-SETTLED ${st.padEnd(13)} | ${rows.map((x) => `${x.event_ticker}=${x.total_volume}`).join(" | ")}`
    );
  }
  saveJson("b-kalshi-settled-volumes.json", kSettledVol);

  // 3. Coinbase BIP-20DEC30-CDE & BTC-USD 24-hour 1m candle formula verification (5 chunks of 300 mins = 25h each)
  const nowSec = Math.floor(Date.now() / 1000);
  const endHour = Math.floor(nowSec / 3600) * 3600;
  const start25h = endHour - 25 * 3600;
  const futMap = new Map<number, Candle>();
  const spotMap = new Map<number, Candle>();

  for (let t = start25h; t < endHour; t += 300 * 60) {
    const chunkEnd = Math.min(t + 300 * 60, endHour);
    const rf = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE/candles?start=${t}&end=${chunkEnd}&granularity=ONE_MINUTE`
    );
    for (const c of ((rf.json as { candles?: Candle[] })?.candles ?? [])) {
      futMap.set(Number(c.start), c);
    }
    const rs = await politeFetch(
      `https://api.coinbase.com/api/v3/brokerage/market/products/BTC-USD/candles?start=${t}&end=${chunkEnd}&granularity=ONE_MINUTE`
    );
    for (const c of ((rs.json as { candles?: Candle[] })?.candles ?? [])) {
      spotMap.set(Number(c.start), c);
    }
  }
  const prodNow = await politeFetch("https://api.coinbase.com/api/v3/brokerage/market/products/BIP-20DEC30-CDE");
  const fpdNow = ((prodNow.json as Record<string, unknown>)?.future_product_details ?? {}) as Record<string, unknown>;

  const hourly25: Array<Record<string, unknown>> = [];
  let smoothed = 0;
  for (let h = start25h; h < endHour; h += 3600) {
    // Compute 20 three-minute buckets using volume-weighted average of typical price (H+L+C)/3 or close
    const bucketPremClose: number[] = [];
    const bucketPremVwap: number[] = [];
    let mins = 0;
    for (let b = 0; b < 20; b++) {
      let fNum = 0, fDen = 0, sNum = 0, sDen = 0;
      let fCloseSum = 0, sCloseSum = 0, cnt = 0;
      for (let m = 0; m < 3; m++) {
        const ts = h + (b * 3 + m) * 60;
        const fc = futMap.get(ts);
        const sc = spotMap.get(ts);
        if (fc && sc) {
          mins++;
          cnt++;
          const fTyp = (Number(fc.high) + Number(fc.low) + Number(fc.close)) / 3;
          const sTyp = (Number(sc.high) + Number(sc.low) + Number(sc.close)) / 3;
          const fv = Math.max(Number(fc.volume), 1e-9);
          const sv = Math.max(Number(sc.volume), 1e-9);
          fNum += fTyp * fv; fDen += fv;
          sNum += sTyp * sv; sDen += sv;
          fCloseSum += Number(fc.close);
          sCloseSum += Number(sc.close);
        }
      }
      if (cnt > 0) {
        const fMark = fDen > 0 ? fNum / fDen : fCloseSum / cnt;
        const sMark = sDen > 0 ? sNum / sDen : sCloseSum / cnt;
        bucketPremVwap.push((fMark - sMark) / (sMark * 24));
        bucketPremClose.push((fCloseSum / cnt - sCloseSum / cnt) / ((sCloseSum / cnt) * 24));
      }
    }
    const pVwap = bucketPremVwap.length ? bucketPremVwap.reduce((a, x) => a + x, 0) / bucketPremVwap.length : 0;
    const pClose = bucketPremClose.length ? bucketPremClose.reduce((a, x) => a + x, 0) / bucketPremClose.length : 0;
    smoothed = h === start25h ? pVwap : 0.75 * pVwap + 0.25 * smoothed;
    hourly25.push({
      hourEndUtc: new Date((h + 3600) * 1000).toISOString(),
      matchedMins: mins,
      rawPremVwap: +pVwap.toFixed(8),
      rawPremClose: +pClose.toFixed(8),
      smoothedFunding: +smoothed.toFixed(8),
      smoothedAnnPct: +(smoothed * 8760 * 100).toFixed(2),
    });
  }
  console.log(`\nCoinbase BIP 25h formula check (live funding_rate=${fpdNow.funding_rate} at funding_time=${fpdNow.funding_time}):`);
  for (const row of hourly25.slice(-8)) {
    console.log(`  ${row.hourEndUtc} | mins=${row.matchedMins} | rawVwap=${row.rawPremVwap} | smooth=${row.smoothedFunding} (${row.smoothedAnnPct}% ann)`);
  }
  saveJson("d-coinbase-bip-25h-sample.json", {
    liveFundingRate: fpdNow.funding_rate,
    liveFundingTime: fpdNow.funding_time,
    liveIndexPrice: fpdNow.index_price,
    livePrice: (prodNow.json as Record<string, unknown>)?.price,
    futBarsTotal: futMap.size,
    spotBarsTotal: spotMap.size,
    hourly25,
  });

  // 4. ForecastEx historical depth probe + regulatory PDF links check
  const fxDepthDates = ["20240801", "20250102", "20250602", "20260102", "20260601"];
  const fxDepth: Record<string, unknown> = {};
  for (const dt of fxDepthDates) {
    const r = await politeFetch(`https://forecastex.com/api/download?type=summary&date=${dt}`);
    fxDepth[dt] = { status: r.status, bytes: r.text.length, rows: r.ok ? r.text.trim().split(/\r?\n/).length - 1 : 0 };
    console.log(`FX depth ${dt} | HTTP ${r.status} | rows=${(fxDepth[dt] as Record<string, unknown>).rows}`);
  }
  saveJson("e-forecastex-depth.json", fxDepth);

  // 5. Coinbase CDE equity/gold perp L2 book spreads for Question F
  const bookIds = ["US5-19DEC30-CDE", "TEK-19DEC30-CDE", "AIP-19DEC30-CDE", "PAU-20DEC30-CDE", "GOL-27JAN27-CDE"];
  const booksOut: Record<string, unknown> = {};
  for (const pid of bookIds) {
    const r = await politeFetch(`https://api.coinbase.com/api/v3/brokerage/market/product_book?product_id=${pid}&limit=5`);
    const pb = (r.json as { pricebook?: { bids?: Array<{ price: string; size: string }>; asks?: Array<{ price: string; size: string }>; time?: string } })?.pricebook;
    const bid = Number(pb?.bids?.[0]?.price ?? NaN);
    const ask = Number(pb?.asks?.[0]?.price ?? NaN);
    const bps = Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 ? ((ask - bid) / ((bid + ask) / 2)) * 10000 : null;
    booksOut[pid] = {
      status: r.status,
      time: pb?.time,
      bestBid: pb?.bids?.[0] ?? null,
      bestAsk: pb?.asks?.[0] ?? null,
      spreadBps: bps != null ? +bps.toFixed(2) : null,
    };
    console.log(`BOOK ${pid.padEnd(18)} | bid=${pb?.bids?.[0]?.price}(${pb?.bids?.[0]?.size}) / ask=${pb?.asks?.[0]?.price}(${pb?.asks?.[0]?.size}) | spr=${bps?.toFixed(2)} bps`);
  }
  saveJson("f-coinbase-books.json", booksOut);

  logProgress("probe_final_done", `reqs_${getRequestCount()}`);
  console.log(`\nDone final verify probe. Total requests: ${getRequestCount()}`);
}

main().catch((err) => {
  console.error(err);
  logProgress("probe_final_error", String(err));
  process.exit(1);
});
