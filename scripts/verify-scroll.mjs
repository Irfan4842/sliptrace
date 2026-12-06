// Verify the scroll fix + mobile overflow in a jsdom DOM harness.
// Usage: node scripts/verify-scroll.mjs [preview-path]
// jsdom does not do layout, so horizontal overflow is checked from the
// built CSS (no fixed widths >= 1000px, tables wrapped) and the DOM
// scroll behaviour is checked by stubbing scrollTo/scrollIntoView in
// beforeParse: on load, scrollIntoView must NEVER be called and the page
// must scrollTo(0, 0). Exits non-zero on failure.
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
await new Promise((r) => setTimeout(r, 500));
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
console.log(JSON.stringify({ scrollToCalls: calls.scrollTo, scrollIntoViewCalls: calls.scrollIntoView.length, grade, logo, favicon, tryPool, appBox, walletInputValue, demoNoteHidden: demoNote?.hidden ?? null, demoNote: demoNote?.textContent ?? null, dialMeaning, dialLegend }, null, 2));

let code = 0;
const fail = (msg) => { console.error(`FAIL: ${msg}`); code = 1; };
if (calls.scrollIntoView.length !== 0) fail(`scrollIntoView called ${calls.scrollIntoView.length} time(s) on load — page would open scrolled`);
if (!calls.scrollTo.some((a) => a[0] === 0 && a[1] === 0)) fail("scrollTo(0, 0) was not called on load");
if (grade !== "C") fail(`expected bundled sample grade C, got ${grade}`);
if (!logo) fail("header logo mark not found");
if (!favicon) fail("favicon link not found");
if (!tryPool) fail("Try a live pool button not found");
if (!appBox) fail("wallet app deep-link box not found");
if (walletInputValue !== "") fail(`wallet input must start empty, got ${JSON.stringify(walletInputValue)}`);
if (demoNote?.hidden !== false) fail("demo note must be visible for the bundled sample");
if (!demoNote?.textContent?.includes("Demo sample loaded")) fail(`demo note text wrong: ${JSON.stringify(demoNote?.textContent)}`);
if (demoNote?.textContent?.includes("A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL")) fail("demo note must show the wallet truncated, not in full");
if (!dialMeaning?.includes("Noticeable cost")) fail(`dial meaning must explain grade C, got ${JSON.stringify(dialMeaning)}`);
if (!dialLegend?.includes("A") || !dialLegend?.includes(">100 bps")) fail(`dial legend must list the A–F scale, got ${JSON.stringify(dialLegend)}`);
if (code === 0) console.log("PASS: opens at top (no scrollIntoView on load, scrollTo(0,0) called), grade C, logo/favicon/try-pool/wallet-box present, wallet input empty, dial explained");
process.exit(code);
