// Local per-series x taker-price-band breakdown of Study 5 cached maker-tape.json (zero network calls).
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync("C:/Users/Ryanp/Projects/research-ideas-data/gemini/maker-tape.json", "utf8"));
const BANDS = ["0.01-0.15", "0.15-0.35", "0.35-0.65", "0.65-0.85", "0.85-0.99"];

const bySer = new Map();
for (const m of data.markets) {
  if (!bySer.has(m.series)) bySer.set(m.series, []);
  bySer.get(m.series).push(m);
}

console.log("=== STUDY 5: PASSIVE MAKER c/ct (and $) BY SERIES x TAKER PRICE BAND ===");
for (const [ser, ms] of bySer.entries()) {
  console.log(`\nSeries: ${ser} (${new Set(ms.map(m => m.eventTicker)).size} events, ${ms.length} markets)`);
  for (const b of BANDS) {
    let ct = 0, mk = 0, fee = 0;
    for (const m of ms) {
      ct += m.byBand[b]?.[0] ?? 0;
      mk += m.byBand[b]?.[1] ?? 0;
      fee += m.byBand[b]?.[2] ?? 0;
    }
    const mc = ct > 0 ? (mk / ct) * 100 : 0;
    const tc = ct > 0 ? ((-mk - fee) / ct) * 100 : 0;
    console.log(
      `  ${b.padEnd(10)} | ct=${Math.round(ct).toLocaleString().padStart(10)} | maker=${((mk >= 0 ? "+" : "") + "$" + mk.toFixed(0)).padStart(9)} (${((mc >= 0 ? "+" : "") + mc.toFixed(2) + "c").padStart(7)}) | takerNet=${((tc >= 0 ? "+" : "") + tc.toFixed(2) + "c").padStart(7)}`
    );
  }
  // Event-level breakdown
  const byEv = new Map();
  for (const m of ms) {
    const cur = byEv.get(m.eventTicker) ?? { ct: 0, mk: 0, fee: 0 };
    cur.ct += m.contracts; cur.mk += m.makerNetUsd; cur.fee += m.takerFeeUsd;
    byEv.set(m.eventTicker, cur);
  }
  const evList = [...byEv.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const wins = evList.filter(([, v]) => v.mk > 0).length;
  console.log(`  Events positive for maker: ${wins}/${evList.length}`, evList.slice(0, 6).map(([k, v]) => `${k.split("-").slice(-1)[0]}:${v.mk >= 0 ? "+" : ""}$${Math.round(v.mk)}`).join(", "));
}
