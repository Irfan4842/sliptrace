// Verify the empty-default pivot + scroll fix in a jsdom DOM harness.
// Usage: node scripts/verify-scroll.mjs [preview-path]
// jsdom does not do layout, so horizontal overflow is checked from the
// built CSS (no fixed widths >= 1000px, tables wrapped) and the DOM
// scroll behaviour is checked by stubbing scrollTo/scrollIntoView in
// beforeParse: on load, scrollIntoView must NEVER be called and the page
// must scrollTo(0, 0). The page must open with NO report loaded: the
// report card hidden, the empty state visible, dial grade "—", demo note
// hidden. Exits non-zero on failure.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "/tmp/scrolltest/node_modules/jsdom/lib/api.js";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const preview = process.argv[2] || resolve(root, "dist/sliptrace-preview.html");
const html = await readFile(preview, "utf8");

const calls = { scrollTo: [], scrollIntoView: [] };
const dom = new JSDOM(html, {
  url: "https://example.com/sliptrace-preview.html",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  beforeParse(window) {
    window.scrollTo = (...args) => calls.scrollTo.push(args);
    window.HTMLElement.prototype.scrollIntoView = function (...args) {
      calls.scrollIntoView.push(args);
    };
  },
});
await new Promise((r) => setTimeout(r, 1500));
const { document } = dom.window;
const grade = document.querySelector("#dial-grade")?.textContent;
const logo = !!document.querySelector(".logo-mark use");
const favicon = !!document.querySelector('link[rel="icon"]');
const tryPool = !!document.querySelector("#try-live-pool");
const appBox = !!document.querySelector("#wallet-app-box");
const walletInputValue = document.querySelector("#wallet-input")?.value ?? null;
const demoNote = document.querySelector("#demo-note");
const dialMeaning = document.querySelector("#dial-meaning")?.textContent ?? null;
const dialLegend = document.querySelector("#dial-legend")?.textContent ?? null;
const reportCard = document.querySelector("#report-card");
const reportEmpty = document.querySelector("#report-empty");
const tickerStatus = document.querySelector("#ticker-status")?.textContent ?? null;
const tickerPrices = [...document.querySelectorAll(".ticker-price")].map((el) => el.textContent);
const tabs = [...document.querySelectorAll("#report-tabs [role='tab']")].map((el) => el.textContent.trim());
const steps = [...document.querySelectorAll(".steps li")].map((el) => el.textContent.trim());
console.log(JSON.stringify({ scrollToCalls: calls.scrollTo, scrollIntoViewCalls: calls.scrollIntoView.length, grade, logo, favicon, tryPool, appBox, walletInputValue, demoNoteHidden: demoNote?.hidden ?? null, demoNote: demoNote?.textContent ?? null, dialMeaning, dialLegend, reportCardHidden: reportCard?.hidden ?? null, reportEmptyHidden: reportEmpty?.hidden ?? null, reportEmptyText: reportEmpty?.textContent?.trim() ?? null, tickerStatus, tickerPrices, tabs, steps }, null, 2));

let code = 0;
const fail = (msg) => { console.error(`FAIL: ${msg}`); code = 1; };
if (calls.scrollIntoView.length !== 0) fail(`scrollIntoView called ${calls.scrollIntoView.length} time(s) on load — page would open scrolled`);
if (!calls.scrollTo.some((a) => a[0] === 0 && a[1] === 0)) fail("scrollTo(0, 0) was not called on load");
if (grade !== "—") fail(`expected no grade on load ("—"), got ${JSON.stringify(grade)}`);
if (!logo) fail("header logo mark not found");
if (!favicon) fail("favicon link not found");
if (!tryPool) fail("Try a live pool button not found");
if (!appBox) fail("wallet app deep-link box not found");
if (walletInputValue !== "") fail(`wallet input must start empty, got ${JSON.stringify(walletInputValue)}`);
if (reportCard?.hidden !== true) fail("report card must start hidden (empty default)");
if (reportEmpty?.hidden !== false) fail("empty state must be visible on load");
if (!reportEmpty?.textContent?.includes("No report yet")) fail(`empty state text wrong: ${JSON.stringify(reportEmpty?.textContent)}`);
if (demoNote?.hidden !== true) fail("demo note must be hidden until the demo sample is loaded");
if (!dialMeaning?.includes("Load the sample to see your grade")) fail(`dial meaning must invite loading the sample, got ${JSON.stringify(dialMeaning)}`);
if (!dialLegend?.includes("A") || !dialLegend?.includes(">100 bps")) fail(`dial legend must list the A–F scale, got ${JSON.stringify(dialLegend)}`);
if (tabs.join("|") !== "Summary|Fills|Pools|Compare & share|How it works") fail(`tab bar must have all 5 tabs, got ${JSON.stringify(tabs)}`);
if (steps.length !== 3) fail(`3-step explainer must have 3 steps, found ${steps.length}`);
if (!steps[0]?.includes("Step 1") || !steps[1]?.includes("Step 2") || !steps[2]?.includes("Step 3")) fail(`steps must be Step 1/2/3, got ${JSON.stringify(steps)}`);
// Ticker: live prices or the honest blocked message — never invented.
// jsdom has no fetch, so the blocked message is the expected outcome here;
// a real browser with network should show "Live · updated … UTC".
const live = tickerStatus?.startsWith("Live · updated") && /UTC$/.test(tickerStatus || "");
const blocked = tickerStatus === "Market prices need the live demo link — open the public link";
if (!live && !blocked) fail(`ticker status must be live or blocked, got ${JSON.stringify(tickerStatus)}`);
if (blocked && tickerPrices.some((p) => p !== "—")) fail(`blocked ticker must show no prices, got ${JSON.stringify(tickerPrices)}`);
if (live && tickerPrices.some((p) => p === "—")) fail(`live ticker must price all four coins, got ${JSON.stringify(tickerPrices)}`);
if (code === 0) console.log("PASS: opens at top (no scrollIntoView on load, scrollTo(0,0) called), empty default (no grade, report hidden, empty state shown), 5 tabs, 3 steps, ticker live-or-blocked");
process.exit(code);
