// Real 1440px desktop render of the built SlipTrace preview, using a
// headless Chromium (playwright-core + the VM's cached Chromium).
// Usage: node scripts/verify-desktop.mjs [preview-path] [shot-dir]
// Checks, at 1440x900: page opens at top with NO report loaded (empty
// state visible, dial "—", no totals), nothing is wider than the
// viewport, the ticker shows live prices or the honest blocked message,
// and tapping "Load demo sample" loads the bundled report (grade C,
// 10 swaps) with a working 5-tab bar. Screenshots go to the shot dir
// (default /tmp/sliptrace-desktop, never committed).
// Exits non-zero on failure; exits 2 if no Chromium can be launched.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const preview = process.argv[2] || resolve(root, "dist/sliptrace-preview.html");
const shotDir = process.argv[3] || "/tmp/sliptrace-desktop";
mkdirSync(shotDir, { recursive: true });

const candidates = [
  `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  "/opt/meta-chromium/chrome",
];
let browser = null;
let lastError = null;
for (const exe of candidates) {
  try {
    browser = await chromium.launch({
      executablePath: exe,
      args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    });
    console.log(`launched: ${exe}`);
    break;
  } catch (e) {
    lastError = e;
  }
}
if (!browser) {
  console.error(`FAIL: no Chromium could be launched: ${String(lastError).slice(0, 300)}`);
  process.exit(2);
}
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`file://${preview}`, { waitUntil: "load" });
await page.waitForTimeout(2500);

let code = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}: ${name}${extra ? " — " + extra : ""}`);
  if (!ok) code = 1;
};

const empty = await page.evaluate(() => {
  const vw = window.innerWidth;
  const over = [];
  document.querySelectorAll("body *").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > vw + 1 || r.left < -1) && !el.closest(".table-wrap") && el.tagName !== "TABLE") {
      over.push(`${el.tagName}#${el.id || ""}`);
    }
  });
  const q = (s) => document.querySelector(s);
  return {
    innerWidth: vw,
    docScrollWidth: document.documentElement.scrollWidth,
    scrollY: window.scrollY,
    overflowOutsideTables: over.slice(0, 10),
    reportCardHidden: q("#report-card")?.hidden ?? null,
    reportEmptyHidden: q("#report-empty")?.hidden ?? null,
    dialGrade: q("#dial-grade")?.textContent ?? null,
    hasTotals: /5,592\.30/.test(document.body.innerText),
    tickerStatus: q("#ticker-status")?.textContent ?? null,
    tickerPrices: [...document.querySelectorAll(".ticker-price")].map((el) => el.textContent),
    heroVisible: q(".hero")?.getBoundingClientRect().top === 0 || q(".hero") !== null,
    steps: [...document.querySelectorAll(".steps li")].length,
    loaderGone: !q("#loader"),
  };
});
console.log(JSON.stringify(empty, null, 2));
check("page opens at top", empty.scrollY === 0, `scrollY=${empty.scrollY}`);
check("page not wider than viewport", empty.docScrollWidth === empty.innerWidth, `docScrollWidth=${empty.docScrollWidth}`);
check("no elements wider than viewport outside tables", empty.overflowOutsideTables.length === 0, empty.overflowOutsideTables.join(", "));
check("report card hidden on load", empty.reportCardHidden === true);
check("empty state visible on load", empty.reportEmptyHidden === false);
check("dial shows no grade on load", empty.dialGrade === "—");
check("no totals on load", empty.hasTotals === false);
check("3 steps shown", empty.steps === 3);
check("loading screen gone", empty.loaderGone);
const tickerLive = empty.tickerStatus?.startsWith("Live · updated") && /UTC$/.test(empty.tickerStatus || "");
const tickerBlocked = empty.tickerStatus === "Market prices need the live demo link — open the public link";
check("ticker is live or honestly blocked", tickerLive || tickerBlocked, empty.tickerStatus);
if (tickerBlocked) check("blocked ticker shows no prices", empty.tickerPrices.every((p) => p === "—"), JSON.stringify(empty.tickerPrices));
if (tickerLive) check("live ticker prices all four coins", empty.tickerPrices.every((p) => p !== "—"), JSON.stringify(empty.tickerPrices));
await page.screenshot({ path: `${shotDir}/desktop-1440-top.png` });

// Load the demo sample and verify the report + tabs.
await page.locator("#load-sample").click();
await page.waitForTimeout(1200);
const loaded = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  return {
    reportCardHidden: q("#report-card")?.hidden ?? null,
    reportEmptyHidden: q("#report-empty")?.hidden ?? null,
    dialGrade: q("#dial-grade")?.textContent ?? null,
    metaText: q("#report-meta")?.textContent ?? null,
    statsText: q("#report-stats")?.innerText ?? null,
    tabBarVisible: q("#report-tabs")?.offsetParent !== null,
    tabs: [...document.querySelectorAll("#report-tabs [role='tab']")].map((el) => el.textContent.trim()),
    summaryVisible: q("#tab-summary")?.hidden === false,
    statsColumns: q("#report-stats")
      ? getComputedStyle(q("#report-stats")).gridTemplateColumns.split(" ").length
      : null,
  };
});
console.log(JSON.stringify(loaded, null, 2));
check("report card visible after demo load", loaded.reportCardHidden === false);
check("empty state hidden after demo load", loaded.reportEmptyHidden === true);
check("grade C after demo load", loaded.dialGrade === "C");
check("bundled sample totals unchanged", /10 swaps/.test(loaded.metaText || ""));
check("stats show $5,592.30 volume", /5,592\.30/.test(loaded.statsText || ""));
check("tab bar visible with all 5 tabs", loaded.tabBarVisible && loaded.tabs.join("|") === "Summary|Fills|Pools|Compare & share|How it works", JSON.stringify(loaded.tabs));
check("Summary panel visible by default", loaded.summaryVisible === true);
check("stats grid is multi-column on desktop", (loaded.statsColumns ?? 0) >= 4, `columns=${loaded.statsColumns}`);

// Switch tabs and verify each panel shows.
for (const [label, panel] of [
  ["Fills", "#tab-fills"],
  ["Pools", "#tab-pools"],
  ["Compare & share", "#tab-compare"],
]) {
  await page.locator("#report-tabs [role='tab']", { hasText: label }).first().click();
  await page.waitForTimeout(200);
  const visible = await page.evaluate((p) => document.querySelector(p)?.hidden === false, panel);
  check(`tab "${label}" shows its panel`, visible);
}
await page.locator("#report-tabs [role='tab']", { hasText: "How it works" }).first().click();
await page.waitForTimeout(400);
check("How-it-works tab opens the methodology section", await page.evaluate(() => document.querySelector("#how-panel details").open));

await page.screenshot({ path: `${shotDir}/desktop-1440-full.png`, fullPage: true });
await browser.close();
if (code === 0) console.log("PASS: 1440px desktop render — empty default, no overflow, ticker live-or-blocked, demo loads grade C, 5 tabs switch");
process.exit(code);
