import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DATA_DIR = "C:\\Users\\Ryanp\\Projects\\research-ideas-data\\promos-gemini";
const PAGES_DIR = path.join(DATA_DIR, "pages");
const STATE_PATH = path.join(DATA_DIR, "fetch-state.json");
const LOG_PATH = path.join(DATA_DIR, "fetch-log.jsonl");

const USER_AGENT = "research-readonly/1.0";
const MIN_HOST_GAP_MS = 1550; // strictly >= 1.5s per host
const MAX_TOTAL_REQUESTS = 500;
const REQUEST_TIMEOUT_MS = 20000;

interface FetchState {
  totalRequests: number;
  lastByHost: Record<string, number>;
}

interface FetchTarget {
  venue: string;
  label: string;
  url: string;
  resolveOnly?: boolean;
}

interface FetchRecord {
  id: string;
  venue: string;
  label: string;
  url: string;
  finalUrl: string | null;
  locationHeader: string | null;
  fetchedAtUtc: string;
  status: number | null;
  contentType: string | null;
  bytes: number;
  title: string | null;
  blocked: boolean;
  blockedReason: string | null;
  filePath: string | null;
  error: string | null;
}

function ensureDirs(): void {
  fs.mkdirSync(PAGES_DIR, { recursive: true });
}

function loadState(): FetchState {
  if (fs.existsSync(STATE_PATH)) {
    return JSON.parse(fs.readFileSync(STATE_PATH, "utf8")) as FetchState;
  }
  return { totalRequests: 0, lastByHost: {} };
}

function saveState(state: FetchState): void {
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function throttle(host: string, state: FetchState): Promise<void> {
  if (state.totalRequests >= MAX_TOTAL_REQUESTS) {
    throw new Error(`HARD CAP REACHED: ${state.totalRequests} >= ${MAX_TOTAL_REQUESTS}`);
  }
  const now = Date.now();
  const last = state.lastByHost[host] ?? 0;
  const wait = MIN_HOST_GAP_MS - (now - last);
  if (wait > 0) {
    await sleep(wait);
  }
  state.lastByHost[host] = Date.now();
  state.totalRequests += 1;
  saveState(state);
}

function sanitizeId(venue: string, label: string, url: string): string {
  const hash = crypto.createHash("sha256").update(url).digest("hex").slice(0, 8);
  const slug = `${venue}-${label}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug}-${hash}`;
}

function extFromContentType(ct: string | null, url: string): string {
  const lower = (ct ?? "").toLowerCase();
  if (lower.includes("application/pdf") || url.toLowerCase().endsWith(".pdf")) return ".pdf";
  if (lower.includes("application/json")) return ".json";
  if (lower.includes("text/markdown") || url.toLowerCase().endsWith(".md")) return ".md";
  if (lower.includes("text/plain") || url.toLowerCase().endsWith(".txt")) return ".txt";
  return ".html";
}

function extractTitle(text: string): string | null {
  const m = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!m) return null;
  return m[1].replace(/\s+/g, " ").trim().slice(0, 200);
}

function detectBlock(status: number, bodyText: string, finalUrl: string): { blocked: boolean; reason: string | null } {
  if (status === 401) return { blocked: true, reason: "HTTP 401 Unauthorized (login required)" };
  if (status === 403) return { blocked: true, reason: "HTTP 403 Forbidden (bot/WAF/geoblock)" };
  if (status === 405) return { blocked: true, reason: "HTTP 405 Method Not Allowed (bot block)" };
  if (status === 429) return { blocked: true, reason: "HTTP 429 Too Many Requests" };
  if (status === 451) return { blocked: true, reason: "HTTP 451 Unavailable For Legal Reasons (geoblock)" };
  if (status >= 500) return { blocked: true, reason: `HTTP ${status} Server Error` };
  if (status === 404) return { blocked: false, reason: "HTTP 404 Not Found" };

  const sample = bodyText.slice(0, 12000).toLowerCase();
  const captchaMarkers = [
    "cf-browser-verification",
    "just a moment...",
    "attention required! | cloudflare",
    "captcha-delivery.com",
    "datadome",
    "perimeterx",
    "px-captcha",
    "verify you are human",
    "please verify you are a human",
    "hcaptcha",
    "g-recaptcha",
    "access denied",
  ];
  for (const marker of captchaMarkers) {
    if (sample.includes(marker)) {
      return { blocked: true, reason: `anti-bot/CAPTCHA marker: ${marker}` };
    }
  }
  if (/\/login|\/signin|\/sign-in/i.test(finalUrl) && !/\/login|\/signin|\/sign-in/i.test("")) {
    return { blocked: true, reason: `redirected to login URL: ${finalUrl}` };
  }
  return { blocked: false, reason: null };
}

async function fetchOne(target: FetchTarget, state: FetchState): Promise<FetchRecord> {
  const id = sanitizeId(target.venue, target.label, target.url);
  const parsed = new URL(target.url);
  const host = parsed.hostname.toLowerCase();

  await throttle(host, state);
  const fetchedAtUtc = new Date().toISOString();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(target.url, {
      method: "GET",
      redirect: target.resolveOnly ? "manual" : "follow",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain,application/json,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    const status = res.status;
    const contentType = res.headers.get("content-type");
    const locationHeader = res.headers.get("location");

    if (target.resolveOnly) {
      // Drain/cancel body without saving
      try {
        await res.body?.cancel();
      } catch {
        // ignore
      }
      return {
        id,
        venue: target.venue,
        label: target.label,
        url: target.url,
        finalUrl: locationHeader ?? res.url,
        locationHeader,
        fetchedAtUtc,
        status,
        contentType,
        bytes: 0,
        title: null,
        blocked: false,
        blockedReason: null,
        filePath: null,
        error: null,
      };
    }

    const buf = Buffer.from(await res.arrayBuffer());
    const ext = extFromContentType(contentType, res.url);
    const filePath = path.join(PAGES_DIR, `${id}${ext}`);
    fs.writeFileSync(filePath, buf);

    const isBinary = ext === ".pdf";
    const textSample = isBinary ? "" : buf.toString("utf8");
    const title = isBinary ? null : extractTitle(textSample);
    const block = detectBlock(status, textSample, res.url);

    // Save sidecar meta so every page carries URL and fetch time right next to it
    const metaPath = path.join(PAGES_DIR, `${id}.meta.json`);
    const record: FetchRecord = {
      id,
      venue: target.venue,
      label: target.label,
      url: target.url,
      finalUrl: res.url,
      locationHeader,
      fetchedAtUtc,
      status,
      contentType,
      bytes: buf.length,
      title,
      blocked: block.blocked,
      blockedReason: block.reason,
      filePath,
      error: null,
    };
    fs.writeFileSync(metaPath, JSON.stringify(record, null, 2));
    return record;
  } catch (err) {
    clearTimeout(timer);
    return {
      id,
      venue: target.venue,
      label: target.label,
      url: target.url,
      finalUrl: null,
      locationHeader: null,
      fetchedAtUtc,
      status: null,
      contentType: null,
      bytes: 0,
      title: null,
      blocked: true,
      blockedReason: `network/fetch error: ${(err as Error).message}`,
      filePath: null,
      error: (err as Error).message,
    };
  }
}

async function main(): Promise<void> {
  ensureDirs();
  const args = process.argv.slice(2);
  const batchFile = args[0];
  if (!batchFile || !fs.existsSync(batchFile)) {
    console.error("Usage: npx tsx scripts/promos-gemini/fetch.ts <targets.json>");
    process.exit(1);
  }
  const targets = JSON.parse(fs.readFileSync(batchFile, "utf8")) as FetchTarget[];
  const state = loadState();
  console.log(`Starting batch of ${targets.length} URLs (prior totalRequests=${state.totalRequests}/${MAX_TOTAL_REQUESTS})`);

  for (const t of targets) {
    if (state.totalRequests >= MAX_TOTAL_REQUESTS) {
      console.error(`STOPPING: reached hard cap of ${MAX_TOTAL_REQUESTS} requests.`);
      break;
    }
    const rec = await fetchOne(t, state);
    fs.appendFileSync(LOG_PATH, JSON.stringify(rec) + "\n");
    const flag = rec.blocked ? `BLOCKED(${rec.blockedReason})` : `OK(${rec.status}, ${rec.bytes}B)`;
    console.log(`[${state.totalRequests}/${MAX_TOTAL_REQUESTS}] ${rec.venue} :: ${rec.label} -> ${flag} ${rec.finalUrl ?? ""}`);
  }
  console.log(`Batch complete. Total requests used: ${state.totalRequests}/${MAX_TOTAL_REQUESTS}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
