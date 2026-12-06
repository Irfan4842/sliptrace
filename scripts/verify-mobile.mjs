// Real 390px mobile render of the built SlipTrace preview, using a
// headless Chromium (playwright-core + the VM's cached Chromium).
// Usage: node scripts/verify-mobile.mjs [preview-path] [shot-dir]
// Checks, at 390x844: page opens at top, nothing outside a horizontal
// scroll container is wider than the viewport, the wallet input starts
// empty, the demo note names the truncated sample wallet, and the grade
// dial explains itself (title + meaning + A–F legend). Screenshots go to
// the shot dir (default /tmp/sliptrace-mobile, never committed).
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
await page.waitForTimeout(1200);
const m = await page.evaluate(() => {
  const vw = window.innerWidth;
  const over = [];
  document.querySelectorAll("body *").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > vw + 1 || r.left < -1) && !el.closest(".table-wrap") && el.tagName !== "TABLE") {
      over.push(`${el.tagName}#${el.id || ""}.${(el.className.baseVal !== undefined ? el.className.baseVal : el.className || "").toString().slice(0, 30)}`);
    }
  });
  const q = (s) => document.querySelector(s);
  const meta = q("#report-meta");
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
    demoNote: q("#demo-note")?.textContent ?? null,
    dialGrade: q("#dial-grade")?.textContent ?? null,
    dialMeaning: q("#dial-meaning")?.textContent ?? null,
    dialLegend: q("#dial-legend")?.textContent ?? null,
    metaScrollWidth: meta?.scrollWidth ?? null,
    metaClientWidth: meta?.clientWidth ?? null,
    metaText: meta?.textContent ?? null,
    loaderGone: !q("#loader"),
    // Compact Summary: the open group must fit in roughly one screen
    // (verdict + 2-column stats grid, nothing else inside it).
    summaryHeight: q("#report-card details.group[open]")?.getBoundingClientRect().height ?? null,
    summaryText: q("#report-card details.group[open]")?.textContent ?? null,
    statsColumns: q("#report-stats")
      ? getComputedStyle(q("#report-stats")).gridTemplateColumns.split(" ").length
      : null,
  };
});
console.log(JSON.stringify(m, null, 2));
await page.screenshot({ path: `${shotDir}/mobile-390-top.png` });
await page.screenshot({ path: `${shotDir}/mobile-390-full.png`, fullPage: true });
await browser.close();

let code = 0;
const fail = (msg) => { console.error(`FAIL: ${msg}`); code = 1; };
if (m.scrollY !== 0) fail(`page opened scrolled (scrollY=${m.scrollY})`);
if (m.docScrollWidth !== m.innerWidth) fail(`page is wider than the viewport (docScrollWidth=${m.docScrollWidth}, innerWidth=${m.innerWidth})`);
if (m.overflowOutsideTables.length) fail(`elements wider than viewport outside tables: ${m.overflowOutsideTables.join(", ")}`);
if (m.walletInputValue !== "") fail(`wallet input must start empty, got ${JSON.stringify(m.walletInputValue)}`);
if (m.liveAddressValue !== "") fail(`live address input must start empty, got ${JSON.stringify(m.liveAddressValue)}`);
if (m.serverWalletValue !== "") fail(`server wallet input must start empty, got ${JSON.stringify(m.serverWalletValue)}`);
if (m.demoNoteHidden !== false) fail("demo note must be visible for the bundled sample");
if (!m.demoNote?.includes("Demo sample loaded")) fail(`demo note text wrong: ${JSON.stringify(m.demoNote)}`);
if (m.demoNote?.includes("A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL")) fail("demo note must show the wallet truncated, not in full");
if (m.dialGrade !== "C") fail(`expected grade C, got ${m.dialGrade}`);
if (!m.dialMeaning?.includes("Noticeable cost")) fail(`dial meaning must explain grade C, got ${JSON.stringify(m.dialMeaning)}`);
if (!m.dialLegend?.includes("A") || !m.dialLegend?.includes(">100 bps")) fail(`dial legend must list the A–F scale, got ${JSON.stringify(m.dialLegend)}`);
if (m.metaScrollWidth > m.metaClientWidth) fail(`report meta text still overflows its box (${m.metaScrollWidth} > ${m.metaClientWidth})`);
if (!m.loaderGone) fail("loading screen never went away");
if (m.summaryHeight === null || m.summaryHeight > 900) fail(`Summary group must fit in roughly one screen, height=${m.summaryHeight}`);
if (m.statsColumns !== 2) fail(`stats grid must be 2 columns on mobile, got ${m.statsColumns}`);
if (/cap-slider|size-cards/.test(m.summaryText || "")) fail("Summary group must not contain the cap simulator or size section");
if (/\d{4}-\d{2}-\d{2}T/.test(m.metaText || "")) fail(`report meta must not show raw ISO timestamps: ${JSON.stringify(m.metaText)}`);
if (code === 0) console.log("PASS: 390px mobile render — opens at top, no overflow, empty wallet input, dial explained, compact Summary");
process.exit(code);
