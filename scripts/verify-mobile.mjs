// Real 390px mobile render of the built SlipTrace preview, using a
// headless Chromium (playwright-core + the VM's cached Chromium).
// Usage: node scripts/verify-mobile.mjs [preview-path] [shot-dir]
// Checks, at 390x844: page opens at top with NO report loaded (empty
// state visible, dial "—", no totals), nothing outside a horizontal
// scroll container is wider than the viewport, the wallet input starts
// empty, the dial explains itself (title + meaning + A–F legend), the
// ticker shows live prices or the honest blocked message, and tapping
// "Load demo sample" loads the bundled report (grade C, 10 swaps) with
// a working 5-tab bar. Screenshots go to the shot dir (default
// /tmp/sliptrace-mobile, never committed).
// Exits non-zero on failure; exits 2 if no Chromium can be launched.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const preview = process.argv[2] || resolve(root, "dist/sliptrace-preview.html");
const shotDir = process.argv[3] || "/tmp/sliptrace-mobile";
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
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(`file://${preview}`, { waitUntil: "load" });
await page.waitForTimeout(2500);

let code = 0;
const fail = (msg) => { console.error(`FAIL: ${msg}`); code = 1; };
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
      over.push(`${el.tagName}#${el.id || ""}.${(el.className.baseVal !== undefined ? el.className.baseVal : el.className || "").toString().slice(0, 30)}`);
    }
  });
  const q = (s) => document.querySelector(s);
  const bodyText = document.body.innerText;
  return {
    innerWidth: vw,
    docScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    scrollY: window.scrollY,
    overflowOutsideTables: over.slice(0, 10),
    walletInputValue: q("#wallet-input")?.value ?? null,
    liveAddressValue: q("#live-address")?.value ?? null,
    serverWalletValue: q("#server-wallet-input")?.value ?? null,
    demoNoteHidden: q("#demo-note")?.hidden ?? null,
    reportCardHidden: q("#report-card")?.hidden ?? null,
    reportEmptyHidden: q("#report-empty")?.hidden ?? null,
    reportEmptyText: q("#report-empty")?.textContent?.trim() ?? null,
    dialGrade: q("#dial-grade")?.textContent ?? null,
    dialMeaning: q("#dial-meaning")?.textContent ?? null,
    dialLegend: q("#dial-legend")?.textContent ?? null,
    tickerStatus: q("#ticker-status")?.textContent ?? null,
    tickerPrices: [...document.querySelectorAll(".ticker-price")].map((el) => el.textContent),
    steps: [...document.querySelectorAll(".steps li")].map((el) => el.textContent.trim()),
    loaderGone: !q("#loader"),
    hasTotals: /5,592\.30/.test(bodyText),
    hasGradeLetter: /[ABCDF] — /.test(bodyText),
    statsColumns: q("#report-stats")
      ? getComputedStyle(q("#report-stats")).gridTemplateColumns.split(" ").length
      : null,
  };
});
console.log(JSON.stringify(empty, null, 2));
check("page opens at top", empty.scrollY === 0, `scrollY=${empty.scrollY}`);
check("page not wider than viewport", empty.docScrollWidth === empty.innerWidth, `docScrollWidth=${empty.docScrollWidth}`);
check("no elements wider than viewport outside tables", empty.overflowOutsideTables.length === 0, empty.overflowOutsideTables.join(", "));
check("wallet input starts empty", empty.walletInputValue === "");
check("live address input starts empty", empty.liveAddressValue === "");
check("server wallet input starts empty", empty.serverWalletValue === "");
check("report card hidden on load", empty.reportCardHidden === true);
check("empty state visible on load", empty.reportEmptyHidden === false, empty.reportEmptyText);
check("no totals on load", empty.hasTotals === false);
check("dial shows no grade on load", empty.dialGrade === "—", `grade=${empty.dialGrade}`);
check("dial meaning invites loading the sample", empty.dialMeaning?.includes("Load the sample to see your grade"));
check("dial legend lists the A–F scale", empty.dialLegend?.includes("A") && empty.dialLegend?.includes(">100 bps"));
check("demo note hidden until demo loads", empty.demoNoteHidden === true);
check("3 steps shown", empty.steps.length === 3, JSON.stringify(empty.steps));
check("loading screen gone", empty.loaderGone);
// Ticker: live prices or the honest blocked message — never invented.
const tickerLive = empty.tickerStatus?.startsWith("Live · updated") && /UTC$/.test(empty.tickerStatus || "");
const tickerBlocked = empty.tickerStatus === "Market prices need the live demo link — open the public link";
check("ticker is live or honestly blocked", tickerLive || tickerBlocked, empty.tickerStatus);
if (tickerBlocked) check("blocked ticker shows no prices", empty.tickerPrices.every((p) => p === "—"), JSON.stringify(empty.tickerPrices));
if (tickerLive) check("live ticker prices all four coins", empty.tickerPrices.every((p) => p !== "—"), JSON.stringify(empty.tickerPrices));
await page.screenshot({ path: `${shotDir}/mobile-390-top.png` });

// Load the demo sample and verify the report + tabs.
await page.locator("#load-sample").click();
await page.waitForTimeout(1200);
const loaded = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  return {
    reportCardHidden: q("#report-card")?.hidden ?? null,
    reportEmptyHidden: q("#report-empty")?.hidden ?? null,
    dialGrade: q("#dial-grade")?.textContent ?? null,
    dialMeaning: q("#dial-meaning")?.textContent ?? null,
    metaText: q("#report-meta")?.textContent ?? null,
    demoNoteHidden: q("#demo-note")?.hidden ?? null,
    demoNote: q("#demo-note")?.textContent ?? null,
    tabBarVisible: q("#report-tabs")?.offsetParent !== null,
    tabs: [...document.querySelectorAll("#report-tabs [role='tab']")].map((el) => el.textContent.trim()),
    summaryVisible: q("#tab-summary")?.hidden === false,
    statsText: q("#report-stats")?.innerText ?? null,
    statsColumns: q("#report-stats")
      ? getComputedStyle(q("#report-stats")).gridTemplateColumns.split(" ").length
      : null,
    metaScrollWidth: q("#report-meta")?.scrollWidth ?? null,
    metaClientWidth: q("#report-meta")?.clientWidth ?? null,
  };
});
console.log(JSON.stringify(loaded, null, 2));
check("report card visible after demo load", loaded.reportCardHidden === false);
check("empty state hidden after demo load", loaded.reportEmptyHidden === true);
check("grade C after demo load", loaded.dialGrade === "C", loaded.dialGrade);
check("dial meaning explains grade C", loaded.dialMeaning?.includes("Noticeable cost"), loaded.dialMeaning);
check("bundled sample totals unchanged", /10 swaps/.test(loaded.metaText || ""), loaded.metaText?.slice(0, 120));
check("stats show $5,592.30 volume", /5,592\.30/.test(loaded.statsText || ""), loaded.statsText?.slice(0, 120));
check("demo note visible after load, wallet truncated", loaded.demoNoteHidden === false && loaded.demoNote?.includes("Demo sample loaded") && !loaded.demoNote?.includes("A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL"));
check("tab bar visible with all 5 tabs", loaded.tabBarVisible && loaded.tabs.join("|") === "Summary|Fills|Pools|Compare & share|How it works", JSON.stringify(loaded.tabs));
check("Summary panel visible by default", loaded.summaryVisible === true);
check("stats grid is 2 columns on mobile", loaded.statsColumns === 2, `columns=${loaded.statsColumns}`);
check("report meta does not overflow", loaded.metaScrollWidth <= loaded.metaClientWidth, `${loaded.metaScrollWidth} > ${loaded.metaClientWidth}`);
check("no raw ISO timestamps in meta", !/\d{4}-\d{2}-\d{2}T/.test(loaded.metaText || ""));

// Switch tabs and verify each panel shows.
for (const [label, panel, ids] of [
  ["Fills", "#tab-fills", ["#dist-list", "#best-table", "#trades-table"]],
  ["Pools", "#tab-pools", ["#dex-list", "#pool-watch-list", "#pool-health-list", "#best-hour-list"]],
  ["Compare & share", "#tab-compare", ["#compare-file", "#receipt-rows", "#export-json"]],
]) {
  await page.locator("#report-tabs [role='tab']", { hasText: label }).first().click();
  await page.waitForTimeout(200);
  const visible = await page.evaluate((p) => document.querySelector(p)?.hidden === false, panel);
  check(`tab "${label}" shows its panel`, visible);
  for (const id of ids) {
    check(`  ${id} present in ${label} panel`, (await page.locator(id).count()) === 1);
  }
}
// How tab opens the methodology section.
await page.locator("#report-tabs [role='tab']", { hasText: "How it works" }).first().click();
await page.waitForTimeout(400);
const howOpen = await page.evaluate(() => document.querySelector("#how-panel details").open);
check("How-it-works tab opens the methodology section", howOpen);

await page.screenshot({ path: `${shotDir}/mobile-390-full.png`, fullPage: true });
await browser.close();
if (code === 0) console.log("PASS: 390px mobile render — empty default, no overflow, dial explained, ticker live-or-blocked, demo loads grade C, 5 tabs switch");
process.exit(code);
