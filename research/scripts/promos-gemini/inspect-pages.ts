import fs from "node:fs";
import path from "node:path";

const DATA_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini";
const LOG_PATH = path.join(DATA_DIR, "fetch-log.jsonl");

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const args = process.argv.slice(2);
const mode = args[0] ?? "summary";
const filter = (args[1] ?? "").toLowerCase();

const lines = fs.readFileSync(LOG_PATH, "utf8").trim().split("\n").filter(Boolean);
const records = lines.map((l) => JSON.parse(l));

if (mode === "summary") {
  for (const r of records) {
    if (filter && !`${r.venue} ${r.label} ${r.url} ${r.finalUrl}`.toLowerCase().includes(filter)) continue;
    console.log(`${r.venue} | ${r.label} | ${r.status} | blocked=${r.blocked} (${r.blockedReason ?? ""}) | ${r.bytes}B | ${r.finalUrl ?? r.url}`);
  }
} else if (mode === "resolved") {
  for (const r of records) {
    if (r.locationHeader || r.url.includes("vertexaisearch")) {
      if (filter && !`${r.venue} ${r.label} ${r.locationHeader}`.toLowerCase().includes(filter)) continue;
      console.log(`${r.venue} | ${r.label} | status=${r.status} | -> ${r.locationHeader ?? r.finalUrl}`);
    }
  }
} else if (mode === "search") {
  const regex = new RegExp(args[2] ?? "bonus|promo|referral|rebate|interest|apy|coupon|credit|reward|hedge|offset|abuse|arbitrage", "gi");
  for (const r of records) {
    if (!r.filePath || !fs.existsSync(r.filePath) || r.filePath.endsWith(".pdf")) continue;
    if (filter && !`${r.venue} ${r.label}`.toLowerCase().includes(filter)) continue;
    const raw = fs.readFileSync(r.filePath, "utf8");
    const text = r.filePath.endsWith(".html") ? stripHtml(raw) : raw;
    const matches: string[] = [];
    let m: RegExpExecArray | null;
    regex.lastIndex = 0;
    while ((m = regex.exec(text)) !== null && matches.length < 12) {
      const start = Math.max(0, m.index - 100);
      const end = Math.min(text.length, m.index + 180);
      matches.push(text.slice(start, end));
    }
    if (matches.length > 0) {
      console.log(`\n=== ${r.venue} :: ${r.label} (${r.finalUrl}) [${r.fetchedAtUtc}] ===`);
      for (const s of matches) console.log("  • " + s);
    }
  }
} else if (mode === "links") {
  const linkRe = new RegExp(args[2] ?? "promo|bonus|refer|reward|fee|term|interest|coupon|incentive|apy|match|credit|rule", "i");
  for (const r of records) {
    if (!r.filePath || !fs.existsSync(r.filePath) || r.filePath.endsWith(".pdf")) continue;
    if (filter && !`${r.venue} ${r.label}`.toLowerCase().includes(filter)) continue;
    const raw = fs.readFileSync(r.filePath, "utf8");
    const found = new Set<string>();
    const hrefs = raw.matchAll(/(?:href|url)["']?\s*[:=]\s*["']([^"'\s>]+)["']|https?:\/\/[^\s"'<>)]+/gi);
    for (const h of hrefs) {
      const u = h[1] ?? h[0];
      if (linkRe.test(u) && !u.includes(".js") && !u.includes(".css") && !u.includes(".png") && !u.includes(".svg") && !u.includes(".woff")) {
        found.add(u);
      }
    }
    if (found.size > 0) {
      console.log(`\n=== LINKS ${r.venue} :: ${r.label} (${r.finalUrl}) ===`);
      for (const u of [...found].slice(0, 30)) console.log("  " + u);
    }
  }
} else if (mode === "dump") {
  for (const r of records) {
    if (!r.filePath || !fs.existsSync(r.filePath)) continue;
    if (!`${r.venue} ${r.label}`.toLowerCase().includes(filter)) continue;
    const raw = fs.readFileSync(r.filePath, "utf8");
    const text = r.filePath.endsWith(".html") ? stripHtml(raw) : raw;
    const maxLen = Number(args[2] ?? 8000);
    console.log(`\n=== DUMP ${r.venue} :: ${r.label} (${r.finalUrl}) [${r.fetchedAtUtc}] (${text.length} chars) ===`);
    console.log(text.slice(0, maxLen));
  }
}
